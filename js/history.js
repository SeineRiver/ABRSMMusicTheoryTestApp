import { state } from './state.js';

const TIMER_SECONDS = 20;
const MIN_TIMER_SECONDS = 15;
const MAX_TIMER_SECONDS = 60;
const PREFERENCES_STORAGE_KEY = 'abrsm-music-theory-quiz-preferences-v1';
const PRACTICE_HISTORY_STORAGE_KEY = 'abrsm-music-theory-quiz-history-v1';
const MAX_LOCAL_SESSIONS = 100;
const MAX_LOCAL_ATTEMPTS = 5000;
const MAX_SYNC_SESSIONS = 100;
const MAX_SYNC_ATTEMPTS = 100;
const QUESTION_COUNT_OPTIONS = Object.freeze([5, 10, 15]);
const DEFAULT_QUESTION_COUNT = 15;
const authState = { idToken: null, userId: null, email: null, name: null, lastSync: null, syncIssue: null, googleReady: false, hasPersistentSession: false };
const authUi = { renderAuthState() {}, setAuthMessage() {} };

function configureAuthUI(callbacks = {}) {
  if (typeof callbacks.renderAuthState === 'function') authUi.renderAuthState = callbacks.renderAuthState;
  if (typeof callbacks.setAuthMessage === 'function') authUi.setAuthMessage = callbacks.setAuthMessage;
}

function loadPreferences() {
  try {
    const value = JSON.parse(window.localStorage.getItem(PREFERENCES_STORAGE_KEY) || '{}');
    const validCategories = ['terms', 'intervals', 'pitches', 'tonic-triads', 'time-signatures', 'key-signatures', 'music-in-context'];
    const category = validCategories.includes(value.category) ? value.category : 'terms';
    const grade = Number.isInteger(value.grade) && value.grade >= 1 && value.grade <= 5 ? value.grade : 3;
    const theme = ['system', 'light', 'dark'].includes(value.theme) ? value.theme : 'system';
    const storedQuestionCount = Number(value.questionCount ?? value.questionCounts?.[category] ?? value.questionCounts?.terms);
    const questionCount = QUESTION_COUNT_OPTIONS.includes(storedQuestionCount) ? storedQuestionCount : DEFAULT_QUESTION_COUNT;
    const storedTimerSeconds = Number(value.timePerQuestion);
    const timePerQuestion = Number.isFinite(storedTimerSeconds)
      ? Math.min(MAX_TIMER_SECONDS, Math.max(MIN_TIMER_SECONDS, Math.round(storedTimerSeconds)))
      : TIMER_SECONDS;
    return { category, grade, timerEnabled: Boolean(value.timerEnabled), timePerQuestion, practiceMode: Boolean(value.practiceMode), theme, questionCount };
  } catch (error) {
    return { category: 'terms', grade: 3, timerEnabled: false, timePerQuestion: TIMER_SECONDS, practiceMode: false, theme: 'system', questionCount: DEFAULT_QUESTION_COUNT };
  }
}

function savePreferences() {
  try {
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({
      category: state.category,
      grade: state.grade,
      timerEnabled: state.timerEnabled,
      timePerQuestion: state.timePerQuestion,
      practiceMode: state.practiceMode,
      theme: ['system', 'light', 'dark'].includes(state.theme) ? state.theme : 'system',
      questionCount: state.questionCount,
    }));
  } catch (error) {
    // The quiz continues normally when browser storage is unavailable.
  }
}

function createLocalId(prefix) {
  const uuid = window.crypto?.randomUUID?.();
  return `${prefix}-${uuid || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`}`;
}

function loadPracticeHistory() {
  try {
    const value = JSON.parse(window.localStorage.getItem(PRACTICE_HISTORY_STORAGE_KEY) || '{}');
    return {
      version: 1,
      ownerId: typeof value.ownerId === 'string' ? value.ownerId : null,
      sessions: Array.isArray(value.sessions) ? value.sessions : [],
      attempts: Array.isArray(value.attempts) ? value.attempts : [],
    };
  } catch (error) {
    return { version: 1, ownerId: null, sessions: [], attempts: [] };
  }
}

const practiceHistory = loadPracticeHistory();
let historySyncTimer = null;

function historyEndpoint(suffix) {
  const endpoint = window.ABRSM_HISTORY_API_URL;
  if (!endpoint) return null;
  try {
    const url = new URL(endpoint, window.location.href);
    if (!/\/api\/v1\/history\/sync\/?$/i.test(url.pathname)) return null;
    url.pathname = url.pathname.replace(/\/history\/sync\/?$/i, suffix);
    return url.toString();
  } catch (error) {
    return null;
  }
}

function decodeJwtPayloadForDisplay(token) {
  try {
    const segment = token.split('.')[1];
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(segment.length / 4) * 4, '=');
    return JSON.parse(window.atob(normalized));
  } catch (error) {
    return null;
  }
}

function savePracticeHistory() {
  try {
    practiceHistory.version = 1;
    const keepPending = Boolean(practiceHistory.ownerId || currentHistoryToken() || window.ABRSM_HISTORY_USER_ID);
    practiceHistory.attempts.sort((a, b) => recordTimestamp(b, ['attemptedAt']) - recordTimestamp(a, ['attemptedAt']));
    practiceHistory.attempts = practiceHistory.attempts.filter((record, index) =>
      index < MAX_LOCAL_ATTEMPTS || (keepPending && !record.synced));
    const pendingParents = new Set(keepPending
      ? practiceHistory.attempts.filter((record) => !record.synced).map((record) => record.sessionId) : []);
    practiceHistory.sessions.sort((a, b) => recordTimestamp(b, ['startedAt']) - recordTimestamp(a, ['startedAt']));
    practiceHistory.sessions = practiceHistory.sessions.filter((record, index) =>
      index < MAX_LOCAL_SESSIONS || pendingParents.has(record.id) ||
      (keepPending && record.syncedRevision !== sessionRevision(record) && record.attemptCount > 0));
    window.localStorage.setItem(PRACTICE_HISTORY_STORAGE_KEY, JSON.stringify(practiceHistory));
    authState.storageIssue = false;
  } catch (error) {
    authState.storageIssue = true;
  }
  window.dispatchEvent?.(new Event('abrsm-history-changed'));
}

let historySyncQueue = Promise.resolve();
function syncPracticeHistory(endpoint = window.ABRSM_HISTORY_API_URL, userId = authState.userId || window.ABRSM_HISTORY_USER_ID) {
  // Keep an older upload from finishing after a newer session summary.
  const token = currentHistoryToken();
  const ownerId = practiceHistory.ownerId;
  const devUserAtEnqueue = window.ABRSM_HISTORY_USER_ID;
  const sameAccount = () => token === currentHistoryToken() && ownerId === practiceHistory.ownerId
    && (token || devUserAtEnqueue === window.ABRSM_HISTORY_USER_ID)
    && (token || !authState.userId || userId === authState.userId);
  const pending = historySyncQueue.then(async () => {
    if (!sameAccount()) return { synced: false, reason: 'account-changed' };
    const result = await uploadPracticeHistory(endpoint, userId, token, sameAccount);
    if (sameAccount() && (token || userId)) {
      authState.syncIssue = result.synced ? null : result.status === 401 ? 'sign-in' : 'retry';
      window.dispatchEvent?.(new Event('abrsm-history-changed'));
    }
    return result;
  });
  historySyncQueue = pending.catch(() => {});
  return pending;
}

function currentHistoryToken() {
  return authState.idToken || window.ABRSM_HISTORY_AUTH_TOKEN;
}

function sessionRevision(session) {
  return JSON.stringify([session.updatedAt, session.status, session.attemptCount, session.correctCount, session.score, session.quizState || null]);
}

async function uploadPracticeHistory(endpoint, userId, token, sameAccount) {
  if (!endpoint || typeof window.fetch !== 'function') return { synced: false, reason: 'not-configured' };
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  else if (window.ABRSM_HISTORY_USER_ID) headers['X-User-Id'] = window.ABRSM_HISTORY_USER_ID;
  else if (!userId) return { synced: false, reason: 'not-authenticated' };

  const sessions = practiceHistory.sessions.filter((record) => record.syncedRevision !== sessionRevision(record))
    .map(({ syncedRevision, ...record }) => record);
  const attempts = practiceHistory.attempts.filter((record) => !record.synced)
    .map(({ synced, ...record }) => record);
  let syncedSessions = 0;
  let syncedAttempts = 0;
  let rejectedRecords = false;
  try {
    const sessionBatches = Math.ceil(sessions.length / MAX_SYNC_SESSIONS);
    const attemptBatches = Math.ceil(attempts.length / MAX_SYNC_ATTEMPTS);
    const batchCount = Math.max(sessionBatches - 1, 0) + Math.max(attemptBatches, sessionBatches ? 1 : 0);
    for (let index = 0; index < batchCount; index += 1) {
      if (!sameAccount()) return { synced: false, reason: 'account-changed' };
      const sessionOffset = index * MAX_SYNC_SESSIONS;
      const sessionBatch = sessions.slice(sessionOffset, sessionOffset + MAX_SYNC_SESSIONS);
      const attemptOffset = (index - Math.max(sessionBatches - 1, 0)) * MAX_SYNC_ATTEMPTS;
      const attemptBatch = attemptOffset < 0 ? [] : attempts.slice(attemptOffset, attemptOffset + MAX_SYNC_ATTEMPTS);
      const response = await window.fetch(endpoint, {
        method: 'POST', headers, credentials: 'include',
        body: JSON.stringify({ version: 1, sessions: sessionBatch, attempts: attemptBatch }),
      });
      if (!response.ok) return { synced: false, status: response.status };
      const result = await response.json();
      if (!sameAccount()) return { synced: false, reason: 'account-changed' };
      const rejectedSessions = new Set(result.rejectedSessionIds || []);
      const sessionRevisions = new Map(sessionBatch.filter((record) => !rejectedSessions.has(record.id))
        .map((record) => [record.id, sessionRevision(record)]));
      const rejectedAttempts = new Set(result.rejectedAttemptIds || []);
      const attemptIds = new Set(attemptBatch.filter((record) => !rejectedAttempts.has(record.id)).map((record) => record.id));
      practiceHistory.sessions.forEach((record) => {
        if (sessionRevisions.get(record.id) === sessionRevision(record)) record.syncedRevision = sessionRevision(record);
      });
      practiceHistory.attempts.forEach((record) => {
        if (attemptIds.has(record.id)) record.synced = true;
      });
      syncedSessions += Number(result.syncedSessions) || 0;
      syncedAttempts += Number(result.syncedAttempts) || 0;
      savePracticeHistory();
      rejectedRecords ||= rejectedSessions.size > 0 || rejectedAttempts.size > 0;
    }
    if (rejectedRecords) return { synced: false, reason: 'records-rejected' };
    authState.lastSync = new Date().toISOString();
    return { synced: true, syncedSessions, syncedAttempts };
  } catch {
    return { synced: false, reason: 'network-error' };
  }
}

function schedulePracticeHistorySync() {
  if (!window.ABRSM_HISTORY_API_URL || (!authState.userId && !authState.idToken && !window.ABRSM_HISTORY_AUTH_TOKEN && !window.ABRSM_HISTORY_USER_ID)) return;
  if (historySyncTimer !== null) window.clearTimeout(historySyncTimer);
  historySyncTimer = window.setTimeout(() => {
    historySyncTimer = null;
    syncPracticeHistory().catch(() => {});
  }, 250);
}

function flushPracticeHistorySync() {
  if (historySyncTimer !== null) window.clearTimeout(historySyncTimer);
  historySyncTimer = null;
  return syncPracticeHistory();
}

async function fetchRemotePracticeHistory() {
  const endpoint = historyEndpoint('/history');
  const token = authState.idToken || window.ABRSM_HISTORY_AUTH_TOKEN;
  const devUserId = window.ABRSM_HISTORY_USER_ID;
  const signedInUserId = authState.userId;
  if (!endpoint || (!token && !devUserId && !signedInUserId)) return { ok: false, reason: 'not-configured' };
  try {
    const headers = token ? { Authorization: `Bearer ${token}` } : devUserId ? { 'X-User-Id': devUserId } : {};
    const sessions = [];
    const attempts = [];
    let next;
    do {
      if (token !== currentHistoryToken() || devUserId !== window.ABRSM_HISTORY_USER_ID || signedInUserId !== authState.userId) {
        return { ok: false, reason: 'account-changed' };
      }
      const url = new URL(endpoint);
      if (next) {
        url.searchParams.set('sessionsBefore', next.sessions || '-');
        url.searchParams.set('attemptsBefore', next.attempts || '-');
      }
      const response = await window.fetch(url.toString(), { headers, credentials: 'include' });
      if (!response.ok) return { ok: false, status: response.status };
      const page = await response.json();
      if (Array.isArray(page.sessions)) sessions.push(...page.sessions);
      if (Array.isArray(page.attempts)) attempts.push(...page.attempts);
      next = {
        sessions: sessions.length < MAX_LOCAL_SESSIONS && page.next?.sessions,
        attempts: attempts.length < MAX_LOCAL_ATTEMPTS && page.next?.attempts,
      };
    } while (next.sessions || next.attempts);
    return { ok: true, sessions, attempts };
  } catch (error) {
    return { ok: false, reason: 'network-error' };
  }
}

function recordTimestamp(record, fields) {
  for (const field of fields) {
    const value = record?.[field];
    if (value) {
      const timestamp = Date.parse(value);
      if (!Number.isNaN(timestamp)) return timestamp;
    }
  }
  return 0;
}

function mergeHistoryRecords(localRecords, remoteRecords, timestampFields, preferLocal) {
  const merged = new Map(remoteRecords.map((record) => [record.id, record]));
  localRecords.forEach((record) => {
    const existing = merged.get(record.id);
    if (!existing || preferLocal(record, existing)) {
      merged.set(record.id, record);
    }
  });
  return [...merged.values()].sort((a, b) => recordTimestamp(b, timestampFields) - recordTimestamp(a, timestampFields));
}

async function mergeLocalHistoryForUser(userId) {
  const previousOwner = practiceHistory.ownerId;
  if (previousOwner && previousOwner !== userId) {
    // Never merge one signed-in user's cached records into another account.
    practiceHistory.sessions = [];
    practiceHistory.attempts = [];
    state.sessionId = null;
    authState.lastSync = null;
  }
  practiceHistory.ownerId = userId;
  const token = currentHistoryToken();
  savePracticeHistory();
  const remote = await fetchRemotePracticeHistory();
  if (token !== currentHistoryToken() || (authState.userId || window.ABRSM_HISTORY_USER_ID) !== userId) {
    return { remote: { ok: false, reason: 'account-changed' }, synced: { synced: false, reason: 'account-changed' } };
  }
  if (remote.ok) {
    const sessionDates = ['updatedAt', 'completedAt', 'startedAt'];
    const newerSession = (local, saved) =>
      (local.attemptCount || 0) >= (saved.attemptCount || 0)
      && (saved.status !== 'completed' || local.status === 'completed')
      && recordTimestamp(local, sessionDates) > recordTimestamp(saved, sessionDates);
    const savedSessions = remote.sessions.map((record) => ({ ...record, syncedRevision: sessionRevision(record) }));
    const savedAttempts = remote.attempts.map((record) => ({ ...record, synced: true }));
    practiceHistory.sessions = mergeHistoryRecords(practiceHistory.sessions, savedSessions, sessionDates, newerSession);
    practiceHistory.attempts = mergeHistoryRecords(practiceHistory.attempts, savedAttempts, ['attemptedAt'], () => false);
  }
  practiceHistory.ownerId = userId;
  savePracticeHistory();
  const synced = remote.status === 401
    ? { synced: false, status: 401, reason: 'not-authenticated' }
    : await syncPracticeHistory();
  if (!remote.ok && (remote.status === 401 || synced.synced)) {
    authState.syncIssue = remote.status === 401 ? 'sign-in' : 'retry';
    window.dispatchEvent?.(new Event('abrsm-history-changed'));
  }
  return { remote, synced };
}

let refreshInFlight = null;
function refreshPracticeHistory() {
  const userId = authState.userId || window.ABRSM_HISTORY_USER_ID;
  const token = currentHistoryToken();
  if (!userId) return Promise.resolve({ remote: { ok: false }, synced: { synced: false, reason: 'not-authenticated' } });
  if (refreshInFlight?.userId === userId && refreshInFlight.token === token) return refreshInFlight.promise;
  const pending = { userId, token, promise: null };
  pending.promise = mergeLocalHistoryForUser(userId).finally(() => {
    if (refreshInFlight === pending) refreshInFlight = null;
  });
  refreshInFlight = pending;
  return pending.promise;
}

let historySyncInitialized = false;
let authSessionRestorePromise = null;

async function restorePersistentAuthSession() {
  const endpoint = historyEndpoint('/auth/session');
  if (!endpoint || typeof window.fetch !== 'function') return false;
  try {
    const response = await window.fetch(endpoint, { credentials: 'include' });
    if (!response.ok) return false;
    const result = await response.json();
    if (!result.signedIn || !result.user?.userId || authState.idToken) return false;
    authState.userId = result.user.userId;
    authState.email = typeof result.user.email === 'string' ? result.user.email : null;
    authState.name = typeof result.user.name === 'string' ? result.user.name : null;
    authState.hasPersistentSession = true;
    authUi.renderAuthState();
    authUi.setAuthMessage('Restoring your history…');
    const synced = await refreshPracticeHistory();
    if (authState.userId !== result.user.userId) return false;
    authUi.setAuthMessage(synced.synced.synced
      ? ''
      : 'Signed in. History sync will retry when a connection is available.');
    return true;
  } catch {
    return false;
  }
}

function initializeHistorySync() {
  if (historySyncInitialized) return authSessionRestorePromise || Promise.resolve(false);
  historySyncInitialized = true;
  authSessionRestorePromise = restorePersistentAuthSession();
  const retry = () => { void refreshPracticeHistory(); };
  window.addEventListener('online', retry);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') retry();
  });
  return authSessionRestorePromise;
}

function serializeHistoryValue(value) {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function questionSnapshotForHistory(question) {
  const snapshot = {};
  ['questionId', 'skillId', 'category', 'questionForm', 'answerType', 'grade', 'question', 'image', 'audioClips', 'listeningEvents', 'followScore', 'notation', 'timeSignaturePrompt', 'timeSignature', 'triadMode', 'triadFunction', 'triad', 'keyName', 'chordFunctions', 'restCount', 'accidentalNotes', 'barlineGaps', 'solutionNotation', 'options', 'optionNotations', 'interval', 'optionExplanations', 'optionShifts', 'sourceClef', 'targetClef', 'transpositionShift', 'transpositionDirection', 'practiceMisconceptionId', 'explanation'].forEach((key) => {
    if (question[key] !== undefined) snapshot[key] = question[key];
  });
  return snapshot;
}

function upsertPracticeSession(session) {
  session.updatedAt = new Date().toISOString();
  const existingIndex = practiceHistory.sessions.findIndex((candidate) => candidate.id === session.id);
  if (existingIndex >= 0) practiceHistory.sessions[existingIndex] = { ...practiceHistory.sessions[existingIndex], ...session };
  else practiceHistory.sessions.unshift(session);
  savePracticeHistory();
}

function nextSessionRevision(session) {
  return new Date(Math.max(Date.now(), recordTimestamp(session, ['updatedAt']) + 1)).toISOString();
}

function startPracticeSession(questionCount, options = {}) {
  const startedAt = new Date().toISOString();
  state.sessionId = createLocalId('session');
  state.sessionStartedAt = startedAt;
  state.sessionCompleted = false;
  upsertPracticeSession({
    id: state.sessionId,
    status: 'in-progress',
    category: options.category || state.category,
    practiceType: options.practiceType || 'test',
    focusSkills: options.focusSkills || [],
    maximumGrade: Math.max(state.grade, ...state.test.map((question) => Number(question.grade) || state.grade)),
    requestedQuestionCount: questionCount,
    questionCount: state.test.length,
    questionFormCounts: state.test.reduce((counts, question) => {
      const category = question.category || state.category;
      const form = question.questionForm || question.answerType || 'other';
      if (!counts[category]) counts[category] = {};
      counts[category][form] = (counts[category][form] || 0) + 1;
      return counts;
    }, {}),
    questionSkillCounts: state.test.reduce((counts, question) => {
      const skillId = question.skillId;
      if (skillId) counts[skillId] = (counts[skillId] || 0) + 1;
      return counts;
    }, {}),
    timedMode: state.timerEnabled,
    startedAt,
    completedAt: null,
    score: 0,
    attemptCount: 0,
    correctCount: 0,
    wrongCount: 0,
    quizState: null,
  });
  schedulePracticeHistorySync();
}

function saveActiveQuizState(sessionId, quizState) {
  const session = practiceHistory.sessions.find((candidate) => candidate.id === sessionId);
  if (!session || session.status !== 'in-progress' || state.sessionId !== sessionId) return false;
  const encoded = JSON.stringify(quizState);
  if (encoded.length > 500000) return false;
  session.quizState = quizState;
  session.updatedAt = nextSessionRevision(session);
  savePracticeHistory();
  schedulePracticeHistorySync();
  return true;
}

function resumablePracticeSession() {
  return practiceHistory.sessions
    .filter((session) => session.status === 'in-progress'
      && session.quizState?.version === 1
      && Array.isArray(session.quizState.test)
      && session.quizState.test.length > 0)
    .sort((left, right) => recordTimestamp(right, ['updatedAt', 'startedAt']) - recordTimestamp(left, ['updatedAt', 'startedAt']))[0] || null;
}

function completePracticeSession(status = 'completed') {
  if (!state.sessionId || state.sessionCompleted && status === 'completed') return;
  const attempts = practiceHistory.attempts.filter((attempt) => attempt.sessionId === state.sessionId);
  const session = practiceHistory.sessions.find((candidate) => candidate.id === state.sessionId);
  if (!session) return;
  session.status = status;
  session.quizState = null;
  session.completedAt = new Date().toISOString();
  session.score = state.score;
  session.updatedAt = nextSessionRevision(session);
  session.attemptCount = attempts.length;
  session.correctCount = attempts.filter((attempt) => attempt.wasCorrect).length;
  session.wrongCount = attempts.filter((attempt) => !attempt.wasCorrect).length;
  state.sessionCompleted = status === 'completed';
  savePracticeHistory();
  schedulePracticeHistorySync();
}

function recordPracticeAttempt(item, wasCorrect, timedOut) {
  if (!state.sessionId) return;
  const attemptedAt = new Date().toISOString();
  practiceHistory.attempts.unshift({
    id: createLocalId('attempt'),
    sessionId: state.sessionId,
    questionId: item.questionId,
    skillId: item.skillId,
    category: item.category,
    questionForm: item.questionForm,
    grade: item.grade,
    wasCorrect,
    timedOut: Boolean(timedOut),
    selectedAnswer: serializeHistoryValue(item.userAnswer),
    correctAnswer: serializeHistoryValue(item.correct),
    responseTimeMs: state.questionStartedAt ? Math.max(0, Date.now() - state.questionStartedAt) : null,
    attemptedAt,
    questionSnapshot: questionSnapshotForHistory(item),
  });
  const session = practiceHistory.sessions.find((candidate) => candidate.id === state.sessionId);
  if (session) {
    session.attemptCount = (session.attemptCount || 0) + 1;
    session.correctCount = (session.correctCount || 0) + (wasCorrect ? 1 : 0);
    session.wrongCount = (session.wrongCount || 0) + (wasCorrect ? 0 : 1);
    session.score = state.score;
    session.updatedAt = nextSessionRevision(session);
  }
  savePracticeHistory();
  schedulePracticeHistorySync();
}

window.ABRSM_PRACTICE_HISTORY = {
  get: () => JSON.parse(JSON.stringify(practiceHistory)),
  sync: (endpoint, userId) => syncPracticeHistory(endpoint, userId),
  clear: () => {
    practiceHistory.ownerId = null;
    practiceHistory.sessions = [];
    practiceHistory.attempts = [];
    savePracticeHistory();
  },
};

function waitForGoogleIdentity(timeoutMs = 10000) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const check = () => {
      if (window.google?.accounts?.id) {
        resolve(true);
        return;
      }
      if (Date.now() - startedAt >= timeoutMs) {
        resolve(false);
        return;
      }
      window.setTimeout(check, 100);
    };
    check();
  });
}

async function configuredGoogleClientId() {
  if (window.ABRSM_GOOGLE_CLIENT_ID) return window.ABRSM_GOOGLE_CLIENT_ID;
  const endpoint = historyEndpoint('/auth/config');
  if (!endpoint) return null;
  try {
    const response = await window.fetch(endpoint);
    if (!response.ok) return null;
    const value = await response.json();
    return typeof value.googleClientId === 'string' && value.googleClientId ? value.googleClientId : null;
  } catch (error) {
    return null;
  }
}

async function handleGoogleCredential(response) {
  const token = response?.credential;
  const claims = token ? decodeJwtPayloadForDisplay(token) : null;
  if (!token || !claims?.sub) {
    authUi.setAuthMessage('Google sign-in did not return a valid identity.', 'error');
    return;
  }
  const sessionEndpoint = historyEndpoint('/auth/session');
  let persistentUser = null;
  if (sessionEndpoint) {
    try {
      const sessionResponse = await window.fetch(sessionEndpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: token }),
      });
      if (sessionResponse.ok) {
        const sessionResult = await sessionResponse.json();
        if (sessionResult.signedIn && sessionResult.user?.userId) persistentUser = sessionResult.user;
      }
    } catch {
      // The current Google credential can still sync this visit if the session
      // endpoint is unavailable; a persistent session will be created next sign-in.
    }
  }
  authState.idToken = token;
  authState.userId = persistentUser?.userId || `google:${claims.sub}`;
  authState.email = persistentUser?.email ?? (typeof claims.email === 'string' ? claims.email : null);
  authState.name = persistentUser?.name ?? (typeof claims.name === 'string' ? claims.name : null);
  authState.hasPersistentSession = Boolean(persistentUser);
  window.ABRSM_HISTORY_AUTH_TOKEN = token;
  authUi.renderAuthState();
  authUi.setAuthMessage('Merging local history…');
  const result = await refreshPracticeHistory();
  if (authState.idToken !== token) return;
  if (result.synced.synced) {
    authUi.setAuthMessage('');
  } else if (result.remote.ok) {
    authUi.setAuthMessage('Signed in; history is saved locally until sync is available.');
  } else {
    authUi.setAuthMessage('Signed in; local history will sync when the API is configured.');
  }
}

function signOutGoogle() {
  if (window.google?.accounts?.id?.disableAutoSelect) window.google.accounts.id.disableAutoSelect();
  const sessionEndpoint = historyEndpoint('/auth/session');
  if (authState.hasPersistentSession && sessionEndpoint && typeof window.fetch === 'function') {
    void window.fetch(sessionEndpoint, { method: 'DELETE', credentials: 'include' }).catch(() => {});
  }
  authState.idToken = null;
  authState.userId = null;
  authState.email = null;
  authState.name = null;
  authState.hasPersistentSession = false;
  authState.lastSync = null;
  authState.syncIssue = null;
  state.sessionId = null;
  delete window.ABRSM_HISTORY_AUTH_TOKEN;
  // The remote account remains intact; clear the browser cache to prevent a
  // later account from inheriting another user's local records.
  practiceHistory.ownerId = null;
  practiceHistory.sessions = [];
  practiceHistory.attempts = [];
  savePracticeHistory();
  authUi.renderAuthState();
  authUi.setAuthMessage('Signed out. New practice stays local until you sign in again.');
}

async function initializeGoogleSignIn() {
  const signIn = document.getElementById('google-signin');
  if (!signIn) return;
  const clientId = await configuredGoogleClientId();
  if (!clientId) {
    authState.googleReady = false;
    signIn.classList.add('hidden');
    authUi.renderAuthState();
    if (window.ABRSM_HISTORY_API_URL) authUi.setAuthMessage('Set GOOGLE_CLIENT_ID in the Worker to enable Google Sign-In.');
    return;
  }
  if (!await waitForGoogleIdentity()) {
    authState.googleReady = false;
    signIn.classList.add('hidden');
    authUi.setAuthMessage('Google Sign-In could not be loaded.');
    return;
  }
  window.google.accounts.id.initialize({
    client_id: clientId,
    callback: (response) => { void handleGoogleCredential(response); },
    // Request a fresh credential for a returning Google session after reload.
    // The ID token itself is intentionally not persisted in browser storage.
    auto_select: true,
    itp_support: true,
    cancel_on_tap_outside: true,
    use_fedcm_for_prompt: true,
  });
  signIn.innerHTML = '';
  window.google.accounts.id.renderButton(signIn, { theme: 'outline', size: 'medium', text: 'signin_with', shape: 'rectangular' });
  authState.googleReady = true;
  authUi.renderAuthState();
  // Prefer the first-party session. One Tap remains a recovery path if its
  // session cookie has expired or is unavailable on this browser.
  void authSessionRestorePromise?.then((restored) => {
    if (!restored && !authState.userId) window.google.accounts.id.prompt();
  });
}

window.ABRSM_AUTH = {
  signOut: signOutGoogle,
  getState: () => ({ signedIn: Boolean(authState.userId), email: authState.email, lastSync: authState.lastSync }),
};

export {
  DEFAULT_QUESTION_COUNT,
  QUESTION_COUNT_OPTIONS,
  TIMER_SECONDS,
  authState,
  completePracticeSession,
  configureAuthUI,
  flushPracticeHistorySync,
  initializeGoogleSignIn,
  initializeHistorySync,
  loadPreferences,
  practiceHistory,
  recordPracticeAttempt,
  recordTimestamp,
  refreshPracticeHistory,
  resumablePracticeSession,
  saveActiveQuizState,
  savePreferences,
  signOutGoogle,
  startPracticeSession,
  syncPracticeHistory,
};
