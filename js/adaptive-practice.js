import { stableQuestionSnapshot } from './question-bank.js';

const RECENCY_WEIGHTS = [25, 15, 10, 9.5, 8.5, 7.5, 7, 6.5, 6, 5];

function timestamp(value) {
  const date = new Date(value || 0).getTime();
  return Number.isFinite(date) ? date : 0;
}

function questionSnapshot(attempt) {
  const value = attempt?.questionSnapshot;
  if (value && typeof value === 'object') return value;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch (error) { return {}; }
  }
  return {};
}

function skillLabel(skillId, attempt) {
  const question = questionSnapshot(attempt).question;
  if (question) return question;
  return String(skillId || 'skill').split('.').slice(1).join(' ')
    .replaceAll('-', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function rankSkillPerformance(history, { attemptsPerSkill = 10 } = {}) {
  const attemptsBySession = new Map();
  (history?.attempts || []).forEach((attempt) => {
    if (!attempt.skillId) return;
    if (!attemptsBySession.has(attempt.sessionId)) attemptsBySession.set(attempt.sessionId, []);
    attemptsBySession.get(attempt.sessionId).push(attempt);
  });
  const bySkill = new Map();
  const sessions = (history?.sessions || []).slice()
    .sort((left, right) => timestamp(right.startedAt) - timestamp(left.startedAt));

  sessions.forEach((session) => {
    const sessionAttempts = attemptsBySession.get(session.id) || [];
    const recordedCounts = session.questionSkillCounts && typeof session.questionSkillCounts === 'object'
      ? session.questionSkillCounts
      : {};
    const skillIds = new Set([
      ...Object.keys(recordedCounts),
      ...sessionAttempts.map((attempt) => attempt.skillId).filter(Boolean),
    ]);
    skillIds.forEach((skillId) => {
      const attempts = sessionAttempts.filter((attempt) => attempt.skillId === skillId);
      const total = Math.max(attempts.length, Number(recordedCounts[skillId]) || 0);
      if (!total) return;
      const correct = attempts.filter((attempt) => attempt.wasCorrect).length;
      const latestAttempt = attempts.slice().sort((left, right) => timestamp(right.attemptedAt) - timestamp(left.attemptedAt))[0];
      const record = { sessionId: session.id, total, answered: attempts.length, correct, score: correct / total, latestAt: timestamp(session.startedAt), latestAttempt };
      if (!bySkill.has(skillId)) bySkill.set(skillId, []);
      bySkill.get(skillId).push(record);
    });
  });

  return [...bySkill.entries()].map(([skillId, records]) => {
    const recent = records.sort((left, right) => right.latestAt - left.latestAt).slice(0, attemptsPerSkill);
    const weights = RECENCY_WEIGHTS.slice(0, recent.length);
    const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
    const score = weightTotal
      ? recent.reduce((sum, record, index) => sum + record.score * weights[index], 0) / weightTotal
      : 0;
    const latestAttempt = recent.find((record) => record.latestAttempt)?.latestAttempt || null;
    const lastScore = recent[0]?.score ?? score;
    const recentWrongCount = recent.reduce((sum, record) => sum + record.total - record.correct, 0);
    const recentTotal = recent.reduce((sum, record) => sum + record.total, 0);
    return {
      skillId,
      label: skillLabel(skillId, latestAttempt),
      category: latestAttempt?.category || skillId.split('.')[0] || 'other',
      grade: Number(latestAttempt?.grade) || 1,
      score,
      lastScore,
      priority: (1 - score) + ((1 - lastScore) * 0.25),
      correct: recent.reduce((sum, record) => sum + record.correct, 0),
      total: recentTotal,
      answered: recent.reduce((sum, record) => sum + record.answered, 0),
      recentWrongCount,
      sessionCount: recent.length,
      latestAt: recent[0]?.latestAt || 0,
    };
  }).sort((left, right) => right.priority - left.priority || right.latestAt - left.latestAt || left.label.localeCompare(right.label));
}

function recentMistakeAttempts(history, maxSessionsPerCategory = 10) {
  const attempts = (history?.attempts || []).slice()
    .sort((left, right) => timestamp(right.attemptedAt) - timestamp(left.attemptedAt));
  const sessionsByCategory = new Map();
  attempts.forEach((attempt) => {
    const category = attempt.category || 'terms';
    const sessionId = attempt.sessionId || attempt.id;
    if (!sessionsByCategory.has(category)) sessionsByCategory.set(category, new Map());
    const sessions = sessionsByCategory.get(category);
    if (!sessions.has(sessionId)) sessions.set(sessionId, timestamp(attempt.attemptedAt));
  });
  const recentSessionKeys = new Set();
  sessionsByCategory.forEach((sessions, category) => {
    [...sessions.entries()].sort((left, right) => right[1] - left[1])
      .slice(0, maxSessionsPerCategory)
      .forEach(([sessionId]) => recentSessionKeys.add(`${category}::${sessionId}`));
  });
  const latestByQuestion = new Map();
  attempts.forEach((attempt) => {
    const category = attempt.category || 'terms';
    const sessionId = attempt.sessionId || attempt.id;
    if (!recentSessionKeys.has(`${category}::${sessionId}`)) return;
    const snapshot = questionSnapshot(attempt);
    const questionId = snapshot.question
      ? stableQuestionSnapshot({ ...snapshot, category, questionForm: snapshot.questionForm || attempt.questionForm })
      : attempt.questionId || attempt.id;
    if (!latestByQuestion.has(questionId)) latestByQuestion.set(questionId, attempt);
  });
  return [...latestByQuestion.values()].filter((attempt) => !attempt.wasCorrect);
}

function buildAdaptiveQuestionSet({ rankedSkills, freshQuestions, missedQuestions, attemptedQuestionIds = new Set(), questionCount = 15 }) {
  const priorityBySkill = new Map(rankedSkills.map((skill, index) => [skill.skillId, index]));
  const targetSkills = new Set(priorityBySkill.keys());
  const misses = [];
  const seenIds = new Set();
  missedQuestions.slice().sort((left, right) => {
    const leftRank = priorityBySkill.get(left.skillId) ?? Number.MAX_SAFE_INTEGER;
    const rightRank = priorityBySkill.get(right.skillId) ?? Number.MAX_SAFE_INTEGER;
    return leftRank - rightRank || timestamp(right.attemptedAt) - timestamp(left.attemptedAt);
  }).forEach((question) => {
    if (!targetSkills.has(question.skillId)) return;
    const id = question.questionId || question.id;
    if (!id || seenIds.has(id)) return;
    seenIds.add(id);
    misses.push({ ...question, userAnswer: null });
  });

  const reviewTarget = Math.min(misses.length, Math.round(questionCount * 0.3));
  const selected = misses.slice(0, reviewTarget);
  const selectedIds = new Set(selected.map((question) => question.questionId || question.id));
  const candidatesBySkill = new Map();
  const candidateIds = new Set();
  freshQuestions.forEach((question) => {
    const id = question.questionId || question.id;
    if (!targetSkills.has(question.skillId) || !id || attemptedQuestionIds.has(id) || selectedIds.has(id) || candidateIds.has(id)) return;
    candidateIds.add(id);
    if (!candidatesBySkill.has(question.skillId)) candidatesBySkill.set(question.skillId, []);
    candidatesBySkill.get(question.skillId).push(question);
  });

  const freshTarget = Math.max(0, questionCount - reviewTarget);
  let freshCount = 0;
  while (freshCount < freshTarget) {
    let addedInRound = false;
    rankedSkills.forEach((skill) => {
      if (freshCount >= freshTarget) return;
      const candidates = candidatesBySkill.get(skill.skillId);
      let candidate = candidates?.shift();
      while (candidate && selectedIds.has(candidate.questionId || candidate.id)) candidate = candidates.shift();
      if (!candidate) return;
      const id = candidate.questionId || candidate.id;
      selectedIds.add(id);
      selected.push(candidate);
      freshCount += 1;
      addedInRound = true;
    });
    if (!addedInRound) break;
  }

  for (const question of misses) {
    if (selected.length >= questionCount) break;
    const id = question.questionId || question.id;
    if (selectedIds.has(id)) continue;
    selectedIds.add(id);
    selected.push(question);
  }
  if (selected.length < questionCount) {
    for (const skill of rankedSkills) {
      for (const question of candidatesBySkill.get(skill.skillId) || []) {
        if (selected.length >= questionCount) break;
        const id = question.questionId || question.id;
        if (!id || selectedIds.has(id) || attemptedQuestionIds.has(id)) continue;
        selectedIds.add(id);
        selected.push(question);
      }
    }
  }

  for (let index = selected.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [selected[index], selected[swapIndex]] = [selected[swapIndex], selected[index]];
  }
  return selected.slice(0, questionCount);
}

export { rankSkillPerformance, recentMistakeAttempts, buildAdaptiveQuestionSet };
