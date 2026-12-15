import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const stored = new Map();
const timers = new Map();
let timerId = 0;
globalThis.window = Object.assign(new EventTarget(), {
  localStorage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
  crypto: globalThis.crypto,
  location: { href: 'http://localhost/index.html' },
  setTimeout: (callback) => { timers.set(++timerId, callback); return timerId; },
  clearTimeout: (id) => timers.delete(id),
});
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const history = await import('../js/history.js');
const { state } = await import('../js/state.js');
const { testStats, testQuestionsHref, questionFormPerformance } = await import('../js/practice-stats.js');
const { questionFromHistoryAttempt, isReplayableQuestion, formatHistoryAnswer, buildWrongAnswerExplanation } = await import('../js/question-review.js');

const session = (id, extra = {}) => ({ id, category: 'terms', status: 'completed', startedAt: '2026-11-13T08:00:00Z', questionCount: 2, attemptCount: 2, correctCount: 1, wrongCount: 1, ...extra });
const attempt = (id, sessionId, extra = {}) => ({ id, sessionId, questionId: `q-${id}`, skillId: 'terms.test', category: 'terms', wasCorrect: false, attemptedAt: '2026-11-13T08:01:00Z', questionSnapshot: { question: 'Saved question?', category: 'terms', grade: 2 }, selectedAnswer: 'wrong', correctAnswer: 'right', ...extra });
const response = (value) => ({ ok: true, json: async () => value });
const key = 'abrsm-music-theory-quiz-history-v1';

test('test dates use compact local 24-hour time', async () => {
  const { formatTestDate } = await import('../js/practice-stats.js');
  assert.equal(formatTestDate(new Date(2026, 11, 9, 22, 4)), '26-12-09, 22:04');
  assert.equal(formatTestDate(new Date(2026, 0, 2, 0, 5)), '26-01-02, 00:05');
  assert.equal(formatTestDate(null), 'Date unavailable');
  assert.equal(formatTestDate('invalid'), 'Date unavailable');
});

beforeEach(() => {
  stored.clear(); timers.clear();
  Object.assign(history.practiceHistory, { ownerId: null, sessions: [], attempts: [] });
  Object.assign(history.authState, { idToken: null, userId: null, lastSync: null });
  Object.assign(state, { sessionId: null, sessionCompleted: false, score: 0, category: 'terms', grade: 2, test: [{}, {}] });
  delete window.ABRSM_HISTORY_AUTH_TOKEN;
  delete window.ABRSM_HISTORY_USER_ID;
  delete window.ABRSM_HISTORY_API_URL;
  window.fetch = async () => { throw new Error('Unexpected network request'); };
});

test('stats include completed and partial tests, dates, correct scores, and session-specific mistakes', () => {
  const data = {
    sessions: [session('old'), session('new', { startedAt: '2026-11-13T09:00:00Z', status: 'abandoned', attemptCount: 1, questionCount: 5 }), session('empty', { attemptCount: 0 })],
    attempts: [attempt('a', 'old'), attempt('b', 'old', { wasCorrect: true }), attempt('c', 'new')],
  };
  const stats = testStats(data);
  assert.deepEqual(stats.map(s => s.id), ['new', 'old']);
  assert.equal(stats[0].answered, 1);
  assert.equal(stats[0].total, 5);
  assert.equal(stats[1].correct, 1);
  assert.deepEqual(stats[1].mistakes.map(a => a.id), ['a']);
  assert.equal(new URL(testQuestionsHref('a/b?x=1'), 'http://localhost').searchParams.get('session'), 'a/b?x=1');
});

test('retained summary scores remain available when older question details have been pruned', () => {
  const [row] = testStats({ sessions: [session('s', { correctCount: 4, wrongCount: 1, attemptCount: 5, questionCount: 5 })], attempts: [] });
  assert.equal(row.correct, 4); assert.equal(row.wrong, 1); assert.equal(row.mistakes.length, 0);
});

test('answers and exact generated notation are stored locally and survive a module reload', async () => {
  state.test = [
    { category: 'pitches', questionForm: 'note-naming', skillId: 'pitches.note-name' },
    { category: 'pitches', questionForm: 'note-naming', skillId: 'pitches.note-name' },
  ];
  history.startPracticeSession(2);
  const notation = { abc: 'X:1\nL:1/4\nK:C\nC4|', alt: 'Original score' };
  history.recordPracticeAttempt({ questionId: 'generated-1', skillId: 'pitch.test', category: 'pitches', question: 'Name this note.', notation, optionExplanations: { D: 'D is on the wrong staff position.' }, correct: 'C', userAnswer: 'D' }, false, true);
  state.score = 1;
  history.recordPracticeAttempt({ questionId: 'generated-2', skillId: 'pitch.test', category: 'pitches', question: 'Name this note.', correct: 'E', userAnswer: 'E' }, true, false);
  history.completePracticeSession();
  const persisted = JSON.parse(stored.get(key));
  assert.equal(persisted.sessions[0].score, 1);
  assert.equal(persisted.sessions[0].wrongCount, 1);
  assert.deepEqual(persisted.sessions[0].questionFormCounts, { pitches: { 'note-naming': 2 } });
  assert.deepEqual(persisted.sessions[0].questionSkillCounts, { 'pitches.note-name': 2 });
  const reloaded = await import(`../js/history.js?reload=${Date.now()}`);
  assert.equal(reloaded.practiceHistory.attempts.length, 2);
  const wrong = reloaded.practiceHistory.attempts.find(a => !a.wasCorrect);
  assert.deepEqual(questionFromHistoryAttempt(wrong).notation, notation);
  assert.equal(questionFromHistoryAttempt(wrong).optionExplanations.D, 'D is on the wrong staff position.');
  assert.equal(wrong.timedOut, true);
});

test('question-type stats count unanswered questions in new sessions', () => {
  const data = {
    sessions: [session('forms', {
      category: 'time-signatures', questionCount: 3, attemptCount: 2,
      questionFormCounts: { 'time-signatures': { 'rhythm-grouping': 2, 'time-signature-identification': 1 } },
    })],
    attempts: [
      attempt('group-right', 'forms', { category: 'time-signatures', questionForm: 'rhythm-grouping', wasCorrect: true }),
      attempt('group-open', 'forms', { category: 'time-signatures', questionForm: 'rhythm-grouping', wasCorrect: false }),
    ],
  };
  const groups = questionFormPerformance(data);
  const rhythm = groups.find((group) => group.form === 'rhythm-grouping');
  const unanswered = groups.find((group) => group.form === 'time-signature-identification');
  assert.deepEqual([rhythm.correct, rhythm.total, rhythm.answered, rhythm.score, rhythm.includesUnanswered], [1, 2, 2, 0.5, true]);
  assert.deepEqual([unanswered.correct, unanswered.total, unanswered.answered, unanswered.score], [0, 1, 0, 0]);
});

test('legacy question-type stats count answered questions only', () => {
  const data = {
    sessions: [session('legacy', { questionCount: 10, attemptCount: 1 })],
    attempts: [attempt('legacy-a', 'legacy', { questionForm: 'note-naming', wasCorrect: true })],
  };
  const [group] = questionFormPerformance(data);
  assert.deepEqual([group.correct, group.total, group.includesUnanswered], [1, 1, false]);
});

test('mixed-category adaptive sessions contribute correct totals to each original category', async () => {
  const { categoryPerformance } = await import('../js/practice-stats.js');
  const data = {
    sessions: [session('adaptive', {
      category: 'adaptive-practice', practiceType: 'adaptive', questionCount: 4, attemptCount: 3,
      questionFormCounts: { intervals: { 'interval-identification': 2 }, pitches: { 'note-naming': 2 } },
    })],
    attempts: [
      attempt('i1', 'adaptive', { category: 'intervals', wasCorrect: true }),
      attempt('i2', 'adaptive', { category: 'intervals', wasCorrect: false }),
      attempt('p1', 'adaptive', { category: 'pitches', wasCorrect: true }),
    ],
  };
  const categories = categoryPerformance(testStats(data), data).sort((a, b) => a.category.localeCompare(b.category));
  assert.deepEqual(categories.map(({ category, correct, total }) => [category, correct, total]), [
    ['intervals', 1, 2], ['pitches', 1, 2],
  ]);
});

test('wrong-answer feedback explains applied-question mistakes and timeouts', () => {
  const clef = {
    questionForm: 'clef-transposition', correct: 'C', targetClef: 'bass',
    transpositionDirection: 'one octave lower', optionShifts: { A: 0, B: 1, C: -1, D: -2 },
    options: ['A', 'B', 'C', 'D'],
  };
  assert.match(buildWrongAnswerExplanation(clef, 'A'), /same octave/);
  assert.match(buildWrongAnswerExplanation({ questionForm: 'rhythm-grouping', options: ['2+3'], correct: '2+3', explanation: '' }, '3+2'), /beams or accents/);
  assert.match(buildWrongAnswerExplanation({ questionForm: 'note-naming', correct: 'C4' }, null), /No answer was submitted/);
});

test('wrong-option feedback uses the selected distractor reason and diagnoses interactive builder mistakes', () => {
  assert.equal(buildWrongAnswerExplanation({
    options: ['A', 'B'], correct: 'A', optionExplanations: { B: 'B puts the melody in the wrong octave.' },
  }, 'B'), 'B puts the melody in the wrong octave.');
  assert.match(buildWrongAnswerExplanation({
    answerType: 'key-signature', correct: 'sharp:F,C',
  }, 'sharp:C,F'), /position 1 is F♯; you entered C♯/);
  assert.match(buildWrongAnswerExplanation({
    answerType: 'tonic-triad', correct: JSON.stringify({ signature: 'none', notes: ['C', 'E', 'G'] }),
  }, JSON.stringify({ signature: 'none', notes: ['C', 'F', 'G'] })), /triad is missing E/);
  assert.match(buildWrongAnswerExplanation({
    answerType: 'rest-identification', correct: JSON.stringify([{ units: 8, dotted: false }]),
  }, JSON.stringify([{ units: 4, dotted: false }])), /first rest is quaver rest; it should be crotchet rest/);
});

test('review formats saved builder answers from JSON snapshots', () => {
  const saved = attempt('a', 's', { questionSnapshot: JSON.stringify({ question: 'Choose the key signature.', category: 'key-signatures', answerType: 'key-signature' }), correctAnswer: 'sharp:F,C' });
  const item = questionFromHistoryAttempt(saved);
  assert.equal(item.question, 'Choose the key signature.');
  assert.equal(formatHistoryAnswer(item, item.correct), 'F♯, C♯');
  const restItem = questionFromHistoryAttempt(attempt('rest', 's', { questionSnapshot: { question: 'Missing rests', answerType: 'rest-identification' }, correctAnswer: JSON.stringify([{ units: 16, dotted: false }]) }));
  assert.equal(restItem.restCount, 1);
  assert.equal(formatHistoryAnswer(restItem, restItem.correct), 'Rest 1: minim rest');
});

test('replayed builders use the same answer representation as fresh submissions', () => {
  for (const [answerType, answer] of [
    ['tonic-triad', { signature: 'none', notes: ['C', 'E', 'G'] }],
    ['rest-identification', [{ units: 16, dotted: false }]],
    ['chord-function-labeling', ['V', 'I', 'IV']],
  ]) {
    const saved = questionFromHistoryAttempt({
      correctAnswer: JSON.stringify(answer),
      questionSnapshot: { question: 'Replay', answerType },
    });
    assert.equal(saved.correct, JSON.stringify(answer));
  }
});

test('older clef-transposition attempts regenerate their original answer scores', () => {
  const saved = questionFromHistoryAttempt({
    correctAnswer: 'B',
    questionSnapshot: {
      question: 'Transpose the melody one octave lower', answerType: 'notation-choice',
      options: ['A', 'B'], optionShifts: { A: 0, B: -1 }, targetClef: 'bass',
      notation: { abc: 'X:1\nM:none\nL:1/4\nK:C\nV:1 clef=treble\n^C4 d4 _E4 F4' },
    },
  });
  assert.ok(isReplayableQuestion(saved));
  assert.match(saved.optionNotations.B.abc, /\^C,4 D4 _E,4 F,4$/);
  assert.equal(isReplayableQuestion({ ...saved, optionNotations: null }), false);
});

test('offline work stays local and retries successfully when connectivity returns', async () => {
  window.ABRSM_HISTORY_API_URL = 'https://example.test/api/v1/history/sync';
  Object.assign(history.authState, { idToken: 'test-token', userId: 'google:test' });
  history.startPracticeSession(2);
  history.recordPracticeAttempt({ questionId: 'q', skillId: 'skill', category: 'terms', question: 'Question', correct: 'A', userAnswer: 'B' }, false, false);
  assert.ok(timers.size > 0);
  window.fetch = async () => { throw new Error('Offline'); };
  assert.equal((await history.syncPracticeHistory()).reason, 'network-error');
  assert.equal(JSON.parse(stored.get(key)).attempts.length, 1);
  let uploaded;
  window.fetch = async (url, options = {}) => {
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    if (options.method !== 'POST') return response({ sessions: [], attempts: [] });
    uploaded = JSON.parse(options.body);
    return response({ syncedSessions: uploaded.sessions.length, syncedAttempts: uploaded.attempts.length });
  };
  history.initializeHistorySync();
  window.dispatchEvent(new Event('online'));
  const result = await history.refreshPracticeHistory();
  assert.equal(result.synced.synced, true);
  assert.equal(uploaded.attempts.length, 1);
  assert.equal(uploaded.sessions[0].wrongCount, 1);
});

test('sync batches pending attempts and leaves acknowledged history out of subsequent writes', async () => {
  window.ABRSM_HISTORY_API_URL = 'https://example.test/api/v1/history/sync';
  history.authState.idToken = 'test-token';
  history.practiceHistory.sessions = [session('s')];
  history.practiceHistory.attempts = Array.from({ length: 4500 }, (_, i) => attempt(`${i}`, 's'));
  const batches = [];
  window.fetch = async (url, options) => { const body = JSON.parse(options.body); batches.push(body); return response({ syncedSessions: body.sessions.length, syncedAttempts: body.attempts.length }); };
  const result = await history.syncPracticeHistory();
  assert.equal(result.syncedAttempts, 4500);
  assert.deepEqual(batches.map(b => b.attempts.length), Array(45).fill(100));
  assert.equal(batches.reduce((sum, b) => sum + b.sessions.length, 0), 1);
  assert.equal((await history.syncPracticeHistory()).syncedAttempts, 0);
  assert.equal(batches.length, 45);
});

test('history downloads pages and avoids uploading acknowledged remote rows', async () => {
  window.ABRSM_HISTORY_API_URL = 'https://example.test/api/v1/history/sync';
  Object.assign(history.authState, { idToken: 'test-token', userId: 'google:test' });
  const urls = [];
  window.fetch = async (url, options) => {
    assert.equal(options.method, undefined);
    urls.push(new URL(url));
    return urls.length === 1
      ? response({ sessions: [session('s')], attempts: [attempt('a', 's')], next: { attempts: 'cursor' } })
      : response({ sessions: [], attempts: [attempt('b', 's')], next: {} });
  };
  const result = await history.refreshPracticeHistory();
  assert.equal(result.synced.synced, true);
  assert.equal(urls.length, 2);
  assert.equal(urls[1].searchParams.get('sessionsBefore'), '-');
  assert.equal(urls[1].searchParams.get('attemptsBefore'), 'cursor');
  assert.equal(history.practiceHistory.attempts.length, 2);
});

test('remote merging preserves answers recorded while the history request is in flight', async () => {
  window.ABRSM_HISTORY_API_URL = 'https://example.test/api/v1/history/sync';
  Object.assign(history.authState, { idToken: 'test-token', userId: 'google:test' });
  history.startPracticeSession(2);
  let resolvePull;
  window.fetch = async (url, options = {}) => options.method === 'POST' ? response({}) : new Promise(resolve => { resolvePull = resolve; });
  const pending = history.refreshPracticeHistory();
  history.recordPracticeAttempt({ questionId: 'q', skillId: 'skill', category: 'terms', question: 'New answer', correct: 'A', userAnswer: 'B' }, false, false);
  resolvePull(response({ sessions: [session('remote')], attempts: [attempt('remote-attempt', 'remote')] }));
  await pending;
  assert.equal(history.practiceHistory.attempts.length, 2);
  assert.ok(history.practiceHistory.attempts.some(a => a.questionSnapshot.question === 'New answer'));
});

test('switching accounts never merges the previous account’s cached tests', async () => {
  window.ABRSM_HISTORY_API_URL = 'https://example.test/api/v1/history/sync';
  Object.assign(history.practiceHistory, { ownerId: 'google:first', sessions: [session('first')], attempts: [attempt('first-a', 'first')] });
  Object.assign(history.authState, { idToken: 'second-token', userId: 'google:second' });
  window.fetch = async (url, options = {}) => response(options.method === 'POST' ? {} : { sessions: [session('second')], attempts: [attempt('second-a', 'second')] });
  await history.refreshPracticeHistory();
  assert.deepEqual(history.practiceHistory.sessions.map(s => s.id), ['second']);
  assert.equal(history.practiceHistory.ownerId, 'google:second');
});

test('newer local sessions are retained when a full remote cache is merged', async () => {
  window.ABRSM_HISTORY_API_URL = 'https://example.test/api/v1/history/sync';
  Object.assign(history.authState, { idToken: 'test-token', userId: 'google:test' });
  history.practiceHistory.sessions = [session('local-newest', { startedAt: '2027-01-01T00:00:00Z' })];
  window.fetch = async (url, options = {}) => response(options.method === 'POST' ? {} : {
    sessions: Array.from({ length: 100 }, (_, i) => session(`remote-${i}`)), attempts: [],
  });
  await history.refreshPracticeHistory();
  assert.equal(history.practiceHistory.sessions.length, 100);
  assert.equal(history.practiceHistory.sessions[0].id, 'local-newest');
});

test('queued uploads cannot overwrite newer scores with an older upload', async () => {
  window.ABRSM_HISTORY_API_URL = 'https://example.test/api/v1/history/sync';
  history.authState.idToken = 'test-token';
  history.practiceHistory.sessions = [session('s', { correctCount: 0 })];
  let finishFirst;
  const uploads = [];
  window.fetch = async (url, options) => {
    uploads.push(JSON.parse(options.body));
    if (uploads.length === 1) return new Promise(resolve => { finishFirst = resolve; });
    return response({});
  };
  const first = history.syncPracticeHistory();
  await Promise.resolve();
  const second = history.syncPracticeHistory();
  history.practiceHistory.sessions[0].correctCount = 2;
  assert.equal(uploads.length, 1);
  finishFirst(response({}));
  await Promise.all([first, second]);
  assert.equal(uploads[0].sessions[0].correctCount, 0);
  assert.equal(uploads[1].sessions[0].correctCount, 2);
});

test('signing out during a remote fetch cannot restore the previous account’s history', async () => {
  window.ABRSM_HISTORY_API_URL = 'https://example.test/api/v1/history/sync';
  Object.assign(history.authState, { idToken: 'test-token', userId: 'google:test' });
  let finishPull;
  window.fetch = () => new Promise(resolve => { finishPull = resolve; });
  const pending = history.refreshPracticeHistory();
  history.signOutGoogle();
  finishPull(response({ sessions: [session('private-test')], attempts: [attempt('private-a', 'private-test')] }));
  const result = await pending;
  assert.equal(result.synced.reason, 'account-changed');
  assert.equal(history.practiceHistory.sessions.length, 0);
  assert.equal(history.practiceHistory.ownerId, null);
});
