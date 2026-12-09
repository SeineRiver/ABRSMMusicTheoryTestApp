import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/src/index.js';

const endpoint = 'http://localhost/api/v1/history';
const migrations = new URL('../worker/migrations/', import.meta.url);
const startedAt = '2026-12-01T08:00:00.000Z';
const completedAt = '2026-12-01T08:02:00.000Z';

function historyDatabase(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  for (const name of readdirSync(migrations).filter((file) => file.endsWith('.sql')).sort()) {
    db.exec(readFileSync(new URL(name, migrations), 'utf8'));
  }
  const prepare = (sql) => ({
    bind: (...params) => ({
      all: async () => ({ results: db.prepare(sql).all(...params) }),
      run: () => db.prepare(sql).run(...params),
    }),
  });
  const abrsm = {
    prepare,
    async batch(statements) {
      db.exec('BEGIN');
      try {
        statements.forEach((statement) => statement.run());
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
  const env = { abrsm, ENVIRONMENT: 'development', ALLOW_DEV_USER_HEADER: 'true' };
  const call = async (owner, { data, query = '' } = {}) => {
    const response = await worker.fetch(new Request(endpoint + (data ? '/sync' : query), {
      method: data ? 'POST' : 'GET',
      headers: { 'X-User-Id': owner, 'Content-Type': 'application/json' },
      body: data ? JSON.stringify(data) : undefined,
    }), env);
    assert.equal(response.status, 200);
    return response.json();
  };
  return { db, call };
}

const session = (extra = {}) => ({
  id: 'session-a', status: 'completed', category: 'terms', maximumGrade: 3,
  requestedQuestionCount: 1, questionCount: 1, timedMode: false,
  startedAt, completedAt, updatedAt: completedAt, score: 1, attemptCount: 1,
  correctCount: 1, wrongCount: 0, ...extra,
});

const attempt = (id, sessionId = 'session-a') => ({
  id, sessionId, questionId: 'q', skillId: 'terms.q', category: 'terms', grade: 3,
  wasCorrect: true, timedOut: false, correctAnswer: 'A', selectedAnswer: 'A',
  attemptedAt: completedAt, questionSnapshot: { question: 'A sample question' },
});

test('history sync preserves ownership and newer session summaries', async (t) => {
  const { db, call } = historyDatabase(t);
  await call('learner-a', { data: { sessions: [session()], attempts: [attempt('a')] } });
  await call('learner-a', { data: { sessions: [session({
    status: 'in-progress', updatedAt: startedAt, completedAt: null, attemptCount: 0, correctCount: 0, score: 0,
  })] } });
  const other = await call('learner-b', { data: { sessions: [session()], attempts: [attempt('b')] } });
  assert.deepEqual(other.rejectedSessionIds, ['session-a']);
  assert.deepEqual(other.rejectedAttemptIds, ['b']);
  assert.deepEqual((await call('learner-b')).sessions, []);
  const own = await call('learner-a');
  assert.equal(own.sessions[0].score, 1);
  assert.equal(own.sessions[0].updatedAt, completedAt);
  assert.deepEqual(own.attempts.map(({ id }) => id), ['a']);
  assert.throws(() => db.exec("UPDATE practice_sessions SET user_id = 'learner-b' WHERE id = 'session-a'"), /owner cannot change/);
  assert.throws(() => db.exec("UPDATE practice_attempts SET session_id = 'unknown' WHERE id = 'a'"), /ownership cannot change/);
});

test('history pages continue correctly across records sharing a timestamp', async (t) => {
  const { call } = historyDatabase(t);
  const attempts = Array.from({ length: 101 }, (_, i) => attempt(`attempt-${String(i).padStart(3, '0')}`));
  await call('learner-a', { data: { sessions: [session()], attempts } });
  const first = await call('learner-a');
  assert.equal(first.attempts.length, 100);
  const params = new URLSearchParams({ sessionsBefore: '-', attemptsBefore: first.next.attempts });
  const second = await call('learner-a', { query: `?${params}` });
  assert.deepEqual(second.sessions, []);
  assert.deepEqual(second.attempts.map(({ id }) => id), ['attempt-000']);
  assert.equal(second.next.attempts, null);
});
