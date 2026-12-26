const MAX_SESSIONS_PER_SYNC = 100;
const MAX_ATTEMPTS_PER_SYNC = 2000;
const HISTORY_PAGE_SIZE = 100;
const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const AUTH_SESSION_COOKIE = 'mtq_session';
const AUTH_SESSION_SECONDS = 60 * 60 * 24 * 30;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function corsHeaders(request, env) {
  const requestedOrigin = request.headers.get('Origin');
  const allowedOrigins = (env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const headers = {
    'Access-Control-Allow-Headers': 'authorization, content-type, x-user-id',
    'Access-Control-Allow-Methods': 'DELETE, GET, POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Access-Control-Allow-Credentials': 'true',
    Vary: 'Origin',
  };
  if (requestedOrigin && allowedOrigins.includes(requestedOrigin)) {
    headers['Access-Control-Allow-Origin'] = requestedOrigin;
  }
  return headers;
}

function json(data, status = 200, request, env, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(request, env),
      ...extraHeaders,
    },
  });
}

function requireString(value, field, maxLength = 200) {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) {
    throw new HttpError(400, `${field} must be a non-empty string of at most ${maxLength} characters`);
  }
  return value;
}

function optionalString(value, field, maxLength = 200) {
  if (value === null || value === undefined) return null;
  return requireString(value, field, maxLength);
}

function integer(value, field, { min = 0, max = 100000 } = {}) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new HttpError(400, `${field} must be an integer between ${min} and ${max}`);
  }
  return value;
}

function booleanInteger(value, field) {
  if (value === true || value === 1) return 1;
  if (value === false || value === 0 || value === null || value === undefined) return 0;
  throw new HttpError(400, `${field} must be a boolean`);
}

function isoTimestamp(value, field, required = true) {
  if (value === null || value === undefined || value === '') {
    if (!required) return null;
    throw new HttpError(400, `${field} is required`);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new HttpError(400, `${field} must be an ISO timestamp`);
  return parsed.toISOString();
}

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(normalized);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decodeJsonSegment(value, field) {
  try {
    return JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
  } catch (error) {
    throw new HttpError(401, `Invalid Google token ${field}`);
  }
}

async function verifyGoogleIdToken(token, env) {
  if (!env.GOOGLE_CLIENT_ID) throw new HttpError(503, 'Google authentication is not configured');
  const parts = token.split('.');
  if (parts.length !== 3) throw new HttpError(401, 'Invalid Google ID token');
  const header = decodeJsonSegment(parts[0], 'header');
  const payload = decodeJsonSegment(parts[1], 'payload');
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new HttpError(401, 'Unsupported Google ID token');

  let keySet;
  try {
    const response = await fetch(GOOGLE_JWKS_URL, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Google JWKS returned ${response.status}`);
    keySet = await response.json();
  } catch (error) {
    throw new HttpError(503, 'Unable to verify Google identity right now');
  }
  const jwk = Array.isArray(keySet.keys) ? keySet.keys.find((key) => key.kid === header.kid) : null;
  if (!jwk) throw new HttpError(401, 'Unknown Google signing key');

  let publicKey;
  try {
    publicKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
  } catch (error) {
    throw new HttpError(503, 'Unable to load Google signing key');
  }
  const validSignature = await crypto.subtle.verify(
    { name: 'RSASSA-PKCS1-v1_5' },
    publicKey,
    decodeBase64Url(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!validSignature) throw new HttpError(401, 'Invalid Google ID token signature');

  const issuerValid = payload.iss === 'https://accounts.google.com' || payload.iss === 'accounts.google.com';
  const audienceValid = Array.isArray(payload.aud)
    ? payload.aud.includes(env.GOOGLE_CLIENT_ID)
    : payload.aud === env.GOOGLE_CLIENT_ID;
  const now = Math.floor(Date.now() / 1000);
  if (!issuerValid || !audienceValid || !Number.isFinite(payload.exp) || payload.exp < now - 30 || (payload.iat && payload.iat > now + 300)) {
    throw new HttpError(401, 'Google ID token claims are invalid');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0) throw new HttpError(401, 'Google ID token has no subject');
  if (payload.email_verified !== true) throw new HttpError(401, 'Google email is not verified');
  return {
    userId: `google:${payload.sub}`,
    email: typeof payload.email === 'string' ? payload.email : null,
    name: typeof payload.name === 'string' ? payload.name : null,
  };
}

function authCookieValue(request) {
  const cookieHeader = request.headers.get('Cookie') || '';
  const cookie = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${AUTH_SESSION_COOKIE}=`));
  if (!cookie) return null;
  try { return decodeURIComponent(cookie.slice(AUTH_SESSION_COOKIE.length + 1)); } catch { return null; }
}

async function hashAuthSessionToken(token) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function createAuthSessionToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function authSessionCookie(token, maxAge = AUTH_SESSION_SECONDS) {
  return `${AUTH_SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

async function getAuthSession(request, env) {
  const token = authCookieValue(request);
  if (!token || !env.abrsm) return null;
  const tokenHash = await hashAuthSessionToken(token);
  const now = new Date().toISOString();
  const session = await env.abrsm.prepare(
    'SELECT user_id AS userId, email, name, expires_at AS expiresAt FROM auth_sessions WHERE token_hash = ? AND expires_at > ? LIMIT 1',
  ).bind(tokenHash, now).first();
  return session || null;
}

async function createAuthSession(request, env) {
  let body;
  try { body = await request.json(); } catch { throw new HttpError(400, 'Request body must be valid JSON'); }
  const credential = requireString(body?.credential, 'credential', 10000);
  const identity = await verifyGoogleIdToken(credential, env);
  const previousToken = authCookieValue(request);
  if (previousToken) {
    const previousHash = await hashAuthSessionToken(previousToken);
    await env.abrsm.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(previousHash).run();
  }
  const token = createAuthSessionToken();
  const tokenHash = await hashAuthSessionToken(token);
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + AUTH_SESSION_SECONDS * 1000).toISOString();
  await env.abrsm.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').bind(createdAt).run();
  await env.abrsm.prepare(
    `INSERT INTO auth_sessions (token_hash, user_id, email, name, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).bind(tokenHash, identity.userId, identity.email, identity.name, createdAt, expiresAt).run();
  return { token, user: { ...identity, expiresAt } };
}

async function requestUserId(request, env) {
  // This development-only header makes curl and Wrangler local testing easy.
  // It is never accepted outside the local Wrangler environment.
  const allowDevHeader = env.ENVIRONMENT === 'development' && env.ALLOW_DEV_USER_HEADER === 'true';
  if (allowDevHeader) {
    const userId = request.headers.get('X-User-Id');
    if (userId) return requireString(userId, 'X-User-Id', 160);
  }

  const session = await getAuthSession(request, env);
  if (session) return session.userId;

  const authorization = request.headers.get('Authorization') || '';
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) throw new HttpError(401, 'Authentication is required');
  return (await verifyGoogleIdToken(tokenMatch[1], env)).userId;
}

function parseQuestionSnapshot(value) {
  let snapshot;
  try {
    snapshot = typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    throw new HttpError(400, 'questionSnapshot must contain valid JSON');
  }
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new HttpError(400, 'questionSnapshot must contain an object');
  }
  const encoded = JSON.stringify(snapshot);
  if (encoded.length > 500000) throw new HttpError(413, 'questionSnapshot is too large');
  return encoded;
}

function normalizeQuestionFormCounts(value, questionCount) {
  if (value === null || value === undefined) return {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new HttpError(400, 'session.questionFormCounts must be an object');
  }
  const entries = Object.entries(value);
  if (entries.length > 32) throw new HttpError(400, 'session.questionFormCounts contains too many categories or question types');
  const counts = {};
  let total = 0;
  const addForm = (category, form, count) => {
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(form)) throw new HttpError(400, 'session.questionFormCounts has an invalid question type');
    const normalized = integer(count, `session.questionFormCounts.${form}`, { min: 1, max: 100 });
    if (category) {
      if (!counts[category]) counts[category] = {};
      counts[category][form] = normalized;
    } else counts[form] = normalized;
    total += normalized;
  };
  const nested = entries.some(([, count]) => count && typeof count === 'object' && !Array.isArray(count));
  if (nested) {
    entries.forEach(([category, forms]) => {
      if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(category) || !forms || typeof forms !== 'object' || Array.isArray(forms)) {
        throw new HttpError(400, 'session.questionFormCounts has an invalid category breakdown');
      }
      Object.entries(forms).forEach(([form, count]) => addForm(category, form, count));
    });
  } else {
    entries.forEach(([form, count]) => addForm(null, form, count));
  }
  if (total > questionCount) throw new HttpError(400, 'session.questionFormCounts exceeds the session question count');
  return counts;
}

function normalizeQuestionSkillCounts(value, questionCount) {
  if (value === null || value === undefined) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'session.questionSkillCounts must be an object');
  const entries = Object.entries(value);
  if (entries.length > 100) throw new HttpError(400, 'session.questionSkillCounts contains too many skills');
  const counts = {};
  let total = 0;
  entries.forEach(([skillId, count]) => {
    if (!/^[a-z0-9][a-z0-9.-]{0,239}$/.test(skillId)) throw new HttpError(400, 'session.questionSkillCounts has an invalid skill ID');
    const normalized = integer(count, `session.questionSkillCounts.${skillId}`, { min: 1, max: 100 });
    counts[skillId] = normalized;
    total += normalized;
  });
  if (total > questionCount) throw new HttpError(400, 'session.questionSkillCounts exceeds the session question count');
  return counts;
}

function normalizePracticeType(value) {
  const practiceType = value ?? 'test';
  if (!['test', 'mistakes', 'adaptive', 'misconception'].includes(practiceType)) throw new HttpError(400, 'Invalid session.practiceType');
  return practiceType;
}

function normalizeFocusSkills(value) {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value) || value.length > 32) throw new HttpError(400, 'session.focusSkills must be an array of at most 32 skill IDs');
  return [...new Set(value.map((skillId) => {
    if (typeof skillId !== 'string' || !/^[a-z0-9][a-z0-9.-]{0,239}$/.test(skillId)) throw new HttpError(400, 'session.focusSkills has an invalid skill ID');
    return skillId;
  }))];
}

function normalizeQuizState(value) {
  if (value === null || value === undefined) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1
    || !Array.isArray(value.test) || value.test.length < 1 || value.test.length > 100) {
    throw new HttpError(400, 'session.quizState is invalid');
  }
  const encoded = JSON.stringify(value);
  if (encoded.length > 500000) throw new HttpError(413, 'session.quizState is too large');
  return encoded;
}

function normalizeSession(input, userId, now) {
  const status = requireString(input.status, 'session.status', 30);
  if (!['in-progress', 'completed', 'abandoned'].includes(status)) throw new HttpError(400, 'Invalid session.status');
  const questionCount = integer(input.questionCount, 'session.questionCount', { min: 0, max: 100 });
  return {
    id: requireString(input.id, 'session.id', 160),
    userId,
    status,
    category: requireString(input.category, 'session.category', 80),
    maximumGrade: integer(input.maximumGrade, 'session.maximumGrade', { min: 1, max: 5 }),
    requestedQuestionCount: integer(input.requestedQuestionCount, 'session.requestedQuestionCount', { min: 1, max: 100 }),
    questionCount,
    questionFormCounts: normalizeQuestionFormCounts(input.questionFormCounts, questionCount),
    questionSkillCounts: normalizeQuestionSkillCounts(input.questionSkillCounts, questionCount),
    practiceType: normalizePracticeType(input.practiceType),
    focusSkills: normalizeFocusSkills(input.focusSkills),
    timedMode: booleanInteger(input.timedMode, 'session.timedMode'),
    startedAt: isoTimestamp(input.startedAt, 'session.startedAt'),
    completedAt: isoTimestamp(input.completedAt, 'session.completedAt', false),
    score: integer(input.score ?? 0, 'session.score', { min: 0, max: 100 }),
    attemptCount: integer(input.attemptCount ?? 0, 'session.attemptCount', { min: 0, max: 100 }),
    correctCount: integer(input.correctCount ?? 0, 'session.correctCount', { min: 0, max: 100 }),
    wrongCount: integer(input.wrongCount ?? 0, 'session.wrongCount', { min: 0, max: 100 }),
    quizStateJson: normalizeQuizState(input.quizState),
    createdAt: now,
    updatedAt: isoTimestamp(input.updatedAt ?? input.completedAt ?? input.startedAt, 'session.updatedAt'),
  };
}

function normalizeAttempt(input, userId) {
  return {
    id: requireString(input.id, 'attempt.id', 160),
    userId,
    sessionId: requireString(input.sessionId, 'attempt.sessionId', 160),
    questionId: requireString(input.questionId, 'attempt.questionId', 240),
    skillId: requireString(input.skillId, 'attempt.skillId', 240),
    category: requireString(input.category, 'attempt.category', 80),
    questionForm: optionalString(input.questionForm, 'attempt.questionForm', 100),
    grade: input.grade === null || input.grade === undefined ? null : integer(input.grade, 'attempt.grade', { min: 1, max: 5 }),
    wasCorrect: booleanInteger(input.wasCorrect, 'attempt.wasCorrect'),
    timedOut: booleanInteger(input.timedOut, 'attempt.timedOut'),
    selectedAnswer: input.selectedAnswer === null || input.selectedAnswer === undefined ? null : requireString(String(input.selectedAnswer), 'attempt.selectedAnswer', 10000),
    correctAnswer: input.correctAnswer === null || input.correctAnswer === undefined ? null : requireString(String(input.correctAnswer), 'attempt.correctAnswer', 10000),
    responseTimeMs: input.responseTimeMs === null || input.responseTimeMs === undefined ? null : integer(input.responseTimeMs, 'attempt.responseTimeMs', { min: 0, max: 86400000 }),
    attemptedAt: isoTimestamp(input.attemptedAt, 'attempt.attemptedAt'),
    questionSnapshotJson: parseQuestionSnapshot(input.questionSnapshot),
  };
}

async function syncHistory(request, env, userId) {
  let payload;
  try {
    payload = await request.json();
  } catch (error) {
    throw new HttpError(400, 'Request body must be valid JSON');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new HttpError(400, 'Invalid history payload');
  const sessions = Array.isArray(payload.sessions) ? payload.sessions : [];
  const attempts = Array.isArray(payload.attempts) ? payload.attempts : [];
  if (sessions.length > MAX_SESSIONS_PER_SYNC || attempts.length > MAX_ATTEMPTS_PER_SYNC) {
    throw new HttpError(413, 'Too many records for one sync');
  }
  const now = new Date().toISOString();
  const normalizedSessions = sessions.map((session) => normalizeSession(session, userId, now));
  const normalizedAttempts = attempts.map((attempt) => normalizeAttempt(attempt, userId));

  const statements = [env.abrsm.prepare(
    `INSERT INTO users (id, created_at, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(id) DO NOTHING`,
  ).bind(userId, now, now)];

  normalizedSessions.forEach((session) => {
    statements.push(env.abrsm.prepare(
      `INSERT INTO practice_sessions
        (id, user_id, status, category, maximum_grade, requested_question_count, question_count,
         question_form_counts_json, question_skill_counts_json, practice_type, focus_skills_json,
         timed_mode, started_at, completed_at, score, attempt_count, correct_count, wrong_count, created_at, updated_at, revision_at, quiz_state_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         status = excluded.status,
         category = excluded.category,
         maximum_grade = excluded.maximum_grade,
         requested_question_count = excluded.requested_question_count,
         question_count = excluded.question_count,
         question_form_counts_json = excluded.question_form_counts_json,
         question_skill_counts_json = excluded.question_skill_counts_json,
         practice_type = excluded.practice_type,
         focus_skills_json = excluded.focus_skills_json,
         timed_mode = excluded.timed_mode,
         started_at = excluded.started_at,
         completed_at = excluded.completed_at,
         score = excluded.score,
         attempt_count = excluded.attempt_count,
         correct_count = excluded.correct_count,
         wrong_count = excluded.wrong_count,
         updated_at = excluded.updated_at,
         revision_at = excluded.revision_at,
         quiz_state_json = excluded.quiz_state_json
       WHERE practice_sessions.user_id = excluded.user_id
         AND excluded.attempt_count >= practice_sessions.attempt_count
         AND (practice_sessions.status <> 'completed' OR excluded.status = 'completed')
         AND excluded.revision_at > COALESCE(practice_sessions.revision_at, practice_sessions.completed_at, practice_sessions.started_at)`,
    ).bind(session.id, session.userId, session.status, session.category, session.maximumGrade, session.requestedQuestionCount, session.questionCount, JSON.stringify(session.questionFormCounts), JSON.stringify(session.questionSkillCounts), session.practiceType, JSON.stringify(session.focusSkills), session.timedMode, session.startedAt, session.completedAt, session.score, session.attemptCount, session.correctCount, session.wrongCount, session.createdAt, now, session.updatedAt, session.quizStateJson));
  });

  normalizedAttempts.forEach((attempt) => {
    statements.push(env.abrsm.prepare(
      `INSERT INTO practice_attempts
        (id, user_id, session_id, question_id, skill_id, category, question_form, grade,
         was_correct, timed_out, selected_answer, correct_answer, response_time_ms,
         attempted_at, question_snapshot_json)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM practice_sessions WHERE id = ? AND user_id = ?)
       ON CONFLICT(id) DO NOTHING`,
    ).bind(attempt.id, attempt.userId, attempt.sessionId, attempt.questionId, attempt.skillId, attempt.category, attempt.questionForm, attempt.grade, attempt.wasCorrect, attempt.timedOut, attempt.selectedAnswer, attempt.correctAnswer, attempt.responseTimeMs, attempt.attemptedAt, attempt.questionSnapshotJson, attempt.sessionId, userId));
  });

  for (let index = 0; index < statements.length; index += 100) {
    await env.abrsm.batch(statements.slice(index, index + 100));
  }
  const [savedSessions, savedAttempts] = await Promise.all([
    rejectedHistoryIds(env.abrsm, 'practice_sessions', normalizedSessions, userId),
    rejectedHistoryIds(env.abrsm, 'practice_attempts', normalizedAttempts, userId),
  ]);
  return {
    syncedSessions: normalizedSessions.length - savedSessions.length,
    syncedAttempts: normalizedAttempts.length - savedAttempts.length,
    rejectedSessionIds: savedSessions,
    rejectedAttemptIds: savedAttempts,
  };
}

async function rejectedHistoryIds(db, table, records, userId) {
  if (!records.length) return [];
  const ids = records.map(({ id }) => id);
  const saved = await db.prepare(
    `SELECT history.id FROM json_each(?) AS requested
     JOIN ${table} AS history ON history.id = requested.value
     WHERE history.user_id = ?`,
  ).bind(JSON.stringify(ids), userId).all();
  const savedIds = new Set(saved.results.map(({ id }) => id));
  return ids.filter((id) => !savedIds.has(id));
}

function pageCursor(value) {
  if (value === '-') return null;
  if (!value) return ['9999-12-31T23:59:59.999Z', ''];
  try {
    const [date, id] = JSON.parse(value);
    return [isoTimestamp(date, 'cursor date'), requireString(id, 'cursor id', 160)];
  } catch {
    throw new HttpError(400, 'Invalid history cursor');
  }
}

function historyPage(results, dateField) {
  const rows = (results?.results || []).slice(0, HISTORY_PAGE_SIZE);
  const last = rows.at(-1);
  return {
    rows,
    next: results?.results?.length > HISTORY_PAGE_SIZE ? JSON.stringify([last[dateField], last.id]) : null,
  };
}

async function getHistory(env, userId, params) {
  const sessionsCursor = pageCursor(params.get('sessionsBefore'));
  const attemptsCursor = pageCursor(params.get('attemptsBefore'));
  const [sessionsResult, attemptsResult] = await Promise.all([
    sessionsCursor && env.abrsm.prepare(
      `SELECT id, status, category, maximum_grade AS maximumGrade, requested_question_count AS requestedQuestionCount,
              question_count AS questionCount, question_form_counts_json AS questionFormCountsJson,
              question_skill_counts_json AS questionSkillCountsJson, practice_type AS practiceType,
              focus_skills_json AS focusSkillsJson,
              timed_mode AS timedMode, started_at AS startedAt,
              completed_at AS completedAt, score, attempt_count AS attemptCount, correct_count AS correctCount,
              wrong_count AS wrongCount, created_at AS createdAt,
              quiz_state_json AS quizStateJson,
              COALESCE(revision_at, completed_at, started_at) AS updatedAt
       FROM practice_sessions WHERE user_id = ? AND (started_at, id) < (?, ?)
       ORDER BY started_at DESC, id DESC LIMIT ?`,
    ).bind(userId, ...sessionsCursor, HISTORY_PAGE_SIZE + 1).all(),
    attemptsCursor && env.abrsm.prepare(
      `SELECT id, session_id AS sessionId, question_id AS questionId, skill_id AS skillId,
              category, question_form AS questionForm, grade, was_correct AS wasCorrect,
              timed_out AS timedOut, selected_answer AS selectedAnswer, correct_answer AS correctAnswer,
              response_time_ms AS responseTimeMs, attempted_at AS attemptedAt, question_snapshot_json AS questionSnapshot
       FROM practice_attempts WHERE user_id = ? AND (attempted_at, id) < (?, ?)
       ORDER BY attempted_at DESC, id DESC LIMIT ?`,
    ).bind(userId, ...attemptsCursor, HISTORY_PAGE_SIZE + 1).all(),
  ]);
  const sessions = historyPage(sessionsResult, 'startedAt');
  const attempts = historyPage(attemptsResult, 'attemptedAt');
  return {
    next: { sessions: sessions.next, attempts: attempts.next },
    sessions: sessions.rows.map((session) => {
      let questionFormCounts = {};
      try { questionFormCounts = JSON.parse(session.questionFormCountsJson || '{}'); } catch (error) { questionFormCounts = {}; }
      let questionSkillCounts = {};
      let focusSkills = [];
      let quizState = null;
      try { questionSkillCounts = JSON.parse(session.questionSkillCountsJson || '{}'); } catch (error) { questionSkillCounts = {}; }
      try { focusSkills = JSON.parse(session.focusSkillsJson || '[]'); } catch (error) { focusSkills = []; }
      try { quizState = JSON.parse(session.quizStateJson || 'null'); } catch (error) { quizState = null; }
      const { questionFormCountsJson, questionSkillCountsJson, focusSkillsJson, quizStateJson, ...rest } = session;
      return { ...rest, questionFormCounts, questionSkillCounts, focusSkills, quizState, practiceType: session.practiceType || 'test' };
    }),
    attempts: attempts.rows.map((attempt) => ({
      ...attempt,
      wasCorrect: Boolean(attempt.wasCorrect),
      timedOut: Boolean(attempt.timedOut),
      questionSnapshot: JSON.parse(attempt.questionSnapshot),
    })),
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    try {
      if (request.method === 'GET' && url.pathname === '/api/v1/health') {
        return json({ ok: true, service: 'music-theory-quiz-api' }, 200, request, env);
      }
      if (request.method === 'GET' && url.pathname === '/api/v1/auth/config') {
        return json({ ok: true, googleClientId: env.GOOGLE_CLIENT_ID || null }, 200, request, env);
      }
      if (url.pathname === '/api/v1/auth/session') {
        if (request.method === 'GET') {
          const session = await getAuthSession(request, env);
          return json({ ok: true, signedIn: Boolean(session), user: session || null }, 200, request, env);
        }
        if (request.method === 'POST') {
          const session = await createAuthSession(request, env);
          return json({ ok: true, signedIn: true, user: session.user }, 200, request, env, {
            'Set-Cookie': authSessionCookie(session.token),
          });
        }
        if (request.method === 'DELETE') {
          const token = authCookieValue(request);
          if (token) {
            const tokenHash = await hashAuthSessionToken(token);
            await env.abrsm.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(tokenHash).run();
          }
          return json({ ok: true, signedIn: false }, 200, request, env, {
            'Set-Cookie': authSessionCookie('', 0),
          });
        }
        return json({ error: 'Method not allowed' }, 405, request, env);
      }
      if (!url.pathname.startsWith('/api/v1/history')) return json({ error: 'Not found' }, 404, request, env);
      const userId = await requestUserId(request, env);
      if (request.method === 'POST' && url.pathname === '/api/v1/history/sync') {
        return json({ ok: true, ...(await syncHistory(request, env, userId)) }, 200, request, env);
      }
      if (request.method === 'GET' && url.pathname === '/api/v1/history') {
        return json({ ok: true, ...(await getHistory(env, userId, url.searchParams)) }, 200, request, env);
      }
      return json({ error: 'Not found' }, 404, request, env);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) console.error({ event: 'history_request_failed', method: request.method, path: url.pathname, errorType: error?.name });
      return json({ error: status === 500 ? 'Internal server error' : error.message }, status, request, env);
    }
  },
};
