import test from 'node:test';
import assert from 'node:assert/strict';
import { rankSkillPerformance, recentMistakeAttempts, buildAdaptiveQuestionSet } from '../js/adaptive-practice.js';

const attempt = (id, sessionId, skillId, category, wasCorrect, attemptedAt, extra = {}) => ({
  id, sessionId, questionId: `q-${id}`, skillId, category, wasCorrect, attemptedAt,
  questionSnapshot: { question: `${skillId} question`, category },
  ...extra,
});

test('skill ranking applies recent weighted scores and counts unanswered generated questions as wrong', () => {
  const history = {
    sessions: [
      { id: 'new', startedAt: '2026-12-02T00:00:00Z', questionSkillCounts: { 'intervals.minor-3rd': 2 } },
      { id: 'old', startedAt: '2026-11-02T00:00:00Z', questionSkillCounts: { 'intervals.minor-3rd': 1 } },
    ],
    attempts: [
      attempt('new-1', 'new', 'intervals.minor-3rd', 'intervals', true, '2026-12-02T00:01:00Z'),
      attempt('old-1', 'old', 'intervals.minor-3rd', 'intervals', false, '2026-11-02T00:01:00Z'),
    ],
  };
  const [skill] = rankSkillPerformance(history);
  assert.equal(skill.total, 3);
  assert.equal(skill.correct, 1);
  assert.equal(skill.score, 0.3125);
  assert.equal(skill.recentWrongCount, 2);
  assert.equal(skill.label, 'intervals.minor-3rd question');
});

test('recent practice mistakes keep only the latest outcome for questions in the last ten sessions', () => {
  const attempts = [];
  const sessions = [];
  for (let index = 0; index < 11; index += 1) {
    const id = `s${index}`;
    sessions.push({ id, startedAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString() });
    attempts.push(attempt(`a${index}`, id, 'terms.crescendo', 'terms', false, new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
      { questionSnapshot: { question: `Question ${index}`, category: 'terms' } }));
  }
  attempts.push(attempt('fixed', 's10', 'terms.crescendo', 'terms', true, '2026-01-12T00:00:00Z', { questionId: 'old-version-id', questionSnapshot: { question: 'Question 10', category: 'terms' } }));
  const misses = recentMistakeAttempts({ sessions, attempts });
  assert.equal(misses.length, 9);
  assert.equal(misses.some((entry) => entry.sessionId === 's0'), false);
  assert.equal(misses.some((entry) => entry.questionId === 'q-a10'), false);
});

test('adaptive set balances recent misses with unseen questions from weak skills', () => {
  const rankedSkills = [{ skillId: 'pitches.note-name', label: 'Name a note' }];
  const missedQuestions = Array.from({ length: 4 }, (_, index) => ({ questionId: `miss-${index}`, skillId: 'pitches.note-name', attemptedAt: `2026-12-0${index + 1}` }));
  const freshQuestions = Array.from({ length: 8 }, (_, index) => ({ questionId: `fresh-${index}`, skillId: 'pitches.note-name' }));
  const questions = buildAdaptiveQuestionSet({ rankedSkills, freshQuestions, missedQuestions, questionCount: 10 });
  assert.equal(questions.length, 10);
  assert.equal(questions.filter((question) => question.questionId.startsWith('miss-')).length, 3);
  assert.equal(new Set(questions.map((question) => question.questionId)).size, 10);
  assert.ok(questions.every((question) => question.userAnswer === null || question.questionId.startsWith('fresh-')));
});

test('adaptive set excludes attempted fresh questions and does not duplicate generated identities', () => {
  const rankedSkills = [{ skillId: 'terms.crescendo' }];
  const questions = buildAdaptiveQuestionSet({
    rankedSkills,
    missedQuestions: [],
    freshQuestions: [
      { questionId: 'old', skillId: 'terms.crescendo' },
      { questionId: 'new', skillId: 'terms.crescendo' },
      { questionId: 'new', skillId: 'terms.crescendo' },
    ],
    attemptedQuestionIds: new Set(['old']),
    questionCount: 5,
  });
  assert.deepEqual(questions.map((question) => question.questionId), ['new']);
});
