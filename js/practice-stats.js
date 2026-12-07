import { recordTimestamp } from './history.js?v=2.5.0';

const RECENCY_WEIGHTS = [25, 15, 10, 9.5, 8.5, 7.5, 7, 6.5, 6, 5];
const QUESTION_FORM_LABELS = {
  'term-definition': 'Term definitions',
  'notation-sign': 'Notation signs',
  'named-interval': 'Build a named interval',
  'interval-identification': 'Identify an interval',
  'compound-interval-identification': 'Identify a compound interval',
  'note-naming': 'Name a note',
  'enharmonic-equivalence': 'Enharmonic equivalents',
  'instrument-transposition': 'Instrument transposition',
  'clef-transposition': 'Clef transposition',
  'triad-builder': 'Build a triad',
  'triad-inversion': 'Identify triad inversion',
  'cadence-identification': 'Identify a cadence',
  'cadence-chord-choice': 'Choose a cadence chord',
  'time-signature-identification': 'Identify a time signature',
  'time-signature-classification': 'Classify a time signature',
  'rhythm-value': 'Note and rest values',
  'rhythm-grouping': 'Rhythm grouping',
  'irregular-division': 'Irregular divisions',
  'missing-rest': 'Complete missing rests',
  'key-signature-builder': 'Build a key signature',
  'scale-identification': 'Identify a scale',
  'scale-degree': 'Scale degrees',
  'chromatic-scale': 'Chromatic scales',
};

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

function questionFormLabel(form) {
  return QUESTION_FORM_LABELS[form] || String(form || 'Other')
    .split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}

function questionFormPerformance(history, sessions = testStats(history)) {
  const groups = new Map();
  sessions.forEach((session) => {
    const attempts = sessionAttempts(history, session.id);
    const counts = session.questionFormCounts && typeof session.questionFormCounts === 'object'
      ? session.questionFormCounts
      : null;
    const attemptsByForm = new Map();
    attempts.forEach((attempt) => {
      const form = attempt.questionForm || 'other';
      if (!attemptsByForm.has(form)) attemptsByForm.set(form, []);
      attemptsByForm.get(form).push(attempt);
    });
    const forms = new Set([...Object.keys(counts || {}), ...attemptsByForm.keys()]);
    forms.forEach((form) => {
      const formAttempts = attemptsByForm.get(form) || [];
      const answered = formAttempts.length;
      const hasFormCount = Boolean(counts && Object.prototype.hasOwnProperty.call(counts, form));
      const total = Math.max(answered, hasFormCount ? Number(counts[form]) || 0 : 0);
      if (!total) return;
      const key = `${session.category || 'other'}::${form}`;
      let group = groups.get(key);
      if (!group) {
        group = { category: session.category || 'other', form, label: questionFormLabel(form), correct: 0, total: 0, answered: 0, testCount: 0, includesUnanswered: true };
        groups.set(key, group);
      }
      group.correct += formAttempts.filter((attempt) => attempt.wasCorrect).length;
      group.total += total;
      group.answered += answered;
      group.testCount += 1;
      group.includesUnanswered &&= hasFormCount;
    });
  });
  return [...groups.values()]
    .map((group) => ({ ...group, score: group.total ? group.correct / group.total : null }))
    .sort((left, right) => left.category.localeCompare(right.category) || left.label.localeCompare(right.label));
}

function testQuestionsHref(sessionId) {
  return `question-bank.html?${new URLSearchParams({ session: sessionId })}`;
}

function formatTestDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export { sessionAttempts, testStats, categoryPerformance, questionFormLabel, questionFormPerformance, testQuestionsHref, formatTestDate };
