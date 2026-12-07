import { recordTimestamp } from './history.js';

const RECENCY_WEIGHTS = [25, 15, 10, 9.5, 8.5, 7.5, 7, 6.5, 6, 5];

function sessionAttempts(history, sessionId) {
  return history.attempts.filter((attempt) => attempt.sessionId === sessionId)
    .sort((a, b) => recordTimestamp(a, ['attemptedAt']) - recordTimestamp(b, ['attemptedAt']));
}

function testStats(history) {
  return history.sessions.map((session) => {
    const attempts = sessionAttempts(history, session.id);
    const answered = Math.max(Number(session.attemptCount) || 0, attempts.length);
    const completeDetails = attempts.length === answered;
    const correct = completeDetails ? attempts.filter((attempt) => attempt.wasCorrect).length
      : Number(session.correctCount ?? session.score) || 0;
    const recordedWrong = completeDetails ? attempts.filter((attempt) => !attempt.wasCorrect).length
      : Number(session.wrongCount) || 0;
    const total = Math.max(Number(session.questionCount) || 0, answered);
    const wrong = Math.max(recordedWrong, total - correct);
    return {
      ...session,
      answered,
      correct,
      wrong,
      recordedWrong,
      unanswered: Math.max(0, total - answered),
      total,
      mistakes: attempts.filter((attempt) => !attempt.wasCorrect),
    };
  }).filter((session) => session.answered > 0)
    .sort((a, b) => recordTimestamp(b, ['startedAt']) - recordTimestamp(a, ['startedAt']));
}

function categoryPerformance(sessions) {
  const groups = new Map();
  sessions.forEach((session) => {
    if (!session.answered) return;
    let group = groups.get(session.category);
    if (!group) {
      group = { category: session.category, correct: 0, total: 0, tests: [] };
      groups.set(session.category, group);
    }
    group.correct += session.correct;
    group.total += session.total;
    group.tests.push(session);
  });

  return [...groups.values()].map((group) => {
    const recentTests = group.tests
      .slice()
      .sort((a, b) => recordTimestamp(b, ['startedAt']) - recordTimestamp(a, ['startedAt']))
      .slice(0, RECENCY_WEIGHTS.length);
    const weights = RECENCY_WEIGHTS.slice(0, recentTests.length);
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
    const weightedScore = totalWeight
      ? recentTests.reduce((sum, session, index) => sum + ((session.correct / session.total) * weights[index]), 0) / totalWeight
      : null;
    return { ...group, testCount: group.tests.length, recentTestCount: recentTests.length, weightedScore };
  });
}

function testQuestionsHref(sessionId) {
  return `question-bank.html?${new URLSearchParams({ session: sessionId })}`;
}

function formatTestDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export { sessionAttempts, testStats, categoryPerformance, testQuestionsHref, formatTestDate };
