import { recordTimestamp } from './history.js?v=2.8.17';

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
  'chord-function-labeling': 'Label chord functions (I, IV, V)',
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
  'melody-key-identification': 'Identify a melody’s key',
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

function categoryPerformance(sessions, history = { attempts: [] }) {
  const groups = new Map();
  sessions.forEach((session) => {
    if (!session.answered) return;
    const formCounts = session.questionFormCounts && typeof session.questionFormCounts === 'object'
      ? session.questionFormCounts
      : {};
    const isCategoryBreakdown = Object.values(formCounts).some((value) => value && typeof value === 'object' && !Array.isArray(value));
    const totalsByCategory = isCategoryBreakdown
      ? Object.fromEntries(Object.entries(formCounts).map(([category, forms]) => [category,
        Object.values(forms).reduce((sum, count) => sum + (Number(count) || 0), 0)]))
      : { [session.category || 'other']: session.total };
    const attempts = sessionAttempts(history, session.id);
    Object.entries(totalsByCategory).forEach(([category, total]) => {
      if (!total) return;
      const categoryAttempts = attempts.filter((attempt) => (attempt.category || session.category || 'other') === category);
      const correct = !isCategoryBreakdown && category === session.category && categoryAttempts.length !== session.answered
        ? session.correct
        : categoryAttempts.filter((attempt) => attempt.wasCorrect).length;
      let group = groups.get(category);
      if (!group) {
        group = { category, correct: 0, total: 0, tests: [] };
        groups.set(category, group);
      }
      group.correct += correct;
      group.total += total;
      group.tests.push({ ...session, correct, total });
    });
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
      const key = `${attempt.category || session.category || 'other'}::${form}`;
      if (!attemptsByForm.has(key)) attemptsByForm.set(key, []);
      attemptsByForm.get(key).push(attempt);
    });
    const isCategoryBreakdown = Object.values(counts || {}).some((value) => value && typeof value === 'object' && !Array.isArray(value));
    const countedForms = isCategoryBreakdown
      ? Object.entries(counts).flatMap(([category, forms]) => Object.entries(forms).map(([form, total]) => ({ category, form, total: Number(total) || 0 })))
      : Object.entries(counts || {}).map(([form, total]) => ({ category: session.category || 'other', form, total: Number(total) || 0 }));
    const forms = new Map(countedForms.map((entry) => [`${entry.category}::${entry.form}`, entry]));
    attemptsByForm.forEach((_, key) => { if (!forms.has(key)) forms.set(key, { category: key.split('::')[0], form: key.slice(key.indexOf('::') + 2), total: 0 }); });
    forms.forEach(({ category, form, total: countTotal }, key) => {
      const formAttempts = attemptsByForm.get(key) || [];
      const answered = formAttempts.length;
      const hasFormCount = Boolean(counts && (isCategoryBreakdown
        ? counts[category] && Object.prototype.hasOwnProperty.call(counts[category], form)
        : Object.prototype.hasOwnProperty.call(counts, form)));
      const total = Math.max(answered, countTotal || 0);
      if (!total) return;
      const groupKey = `${category}::${form}`;
      let group = groups.get(groupKey);
      if (!group) {
        group = { category, form, label: questionFormLabel(form), correct: 0, total: 0, answered: 0, testCount: 0, includesUnanswered: true };
        groups.set(groupKey, group);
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
  if (value === null || value === undefined || value === '') return 'Date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  const pad = (part) => String(part).padStart(2, '0');
  return `${pad(date.getFullYear() % 100)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export { sessionAttempts, testStats, categoryPerformance, questionFormLabel, questionFormPerformance, testQuestionsHref, formatTestDate };
