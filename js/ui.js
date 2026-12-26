import { appendPerformanceControls, stopPerformancePlayback } from './performance-playback.js';
import { appendListeningControls, stopListeningPlayback } from './listening-playback.js';
import { barlineFeedback } from './barline-feedback.js';
import { rhythmEvents, rhythmAccents, createRhythmPlayer } from './rhythm-playback.js';
import { testStats, categoryPerformance, questionFormPerformance, testQuestionsHref, formatTestDate } from './practice-stats.js?v=2.8.21';
import { rankSkillPerformance, recentMistakeAttempts, buildAdaptiveQuestionSet } from './adaptive-practice.js?v=2.8.21';
import { misconceptionPatterns, questionMatchesMisconception } from './misconceptions.js?v=2.8.21';
import {
  categoryLabel, formatHistoryAnswer, buildWrongAnswerExplanation, questionFromHistoryAttempt,
  isReplayableQuestion, appendHistoryAttempt, appendHistoryVisual, appendHistoryParagraph, appendReviewedAnswer,
} from './question-review.js?v=2.8.21';
import { APP_VERSION } from './config.js?v=2.8.21';
import { state } from './state.js';
import { stableQuestionSnapshot } from './question-bank.js';
import {
  CURRICULUM,
  REST_DURATIONS,
  createIntervalsTest,
  createKeySignaturesTest,
  createMusicInContextTest,
  createPitchesTest,
  createTermsTest,
  createTimeSignaturesTest,
  createTonicTriadsTest,
  formatKeySignatureAnswer,
  formatPitchName,
  keySignatureValue,
  isCorrectTriadAnswer,
  serializeTriadSelection,
} from './quiz-engine.js?v=2.8.21';
import {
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
} from './history.js?v=2.8.21';
import {
  NOTE_LETTERS,
  makeIntervalOptionNotation,
  noteToAbc,
  renderNotation,
  renderTimeSignaturePrompt,
  restIconMarkup,
  timeSignatureMarkMarkup,
} from './notation.js';

const categoryGenerators = {
  terms: createTermsTest,
  intervals: createIntervalsTest,
  pitches: createPitchesTest,
  'tonic-triads': createTonicTriadsTest,
  'time-signatures': createTimeSignaturesTest,
  'key-signatures': createKeySignaturesTest,
  'music-in-context': createMusicInContextTest,
};

const $ = (id) => document.getElementById(id);
const rhythmPlayer = createRhythmPlayer();
let clearRhythmPlayback = () => {};
let updateRhythmPlayback = () => {};
let stopRhythmPlayback = () => {};

function setAuthMessage(message, type = '') {
  const element = $('auth-message');
  if (!element) return;
  element.textContent = message;
  element.className = `auth-message${type ? ` ${type}` : ''}`;
}

function renderAuthState() {
  const status = $('auth-status');
  const signIn = $('google-signin');
  const signOut = $('sign-out-button');
  if (!status || !signIn || !signOut) return;
  if (authState.userId) {
    status.textContent = `Signed in${authState.email ? ` as ${authState.email}` : ''}`;
    signIn.classList.add('hidden');
    signOut.classList.remove('hidden');
  } else {
    status.textContent = window.ABRSM_HISTORY_API_URL ? 'Sign in to sync your history' : 'Local history only';
    signIn.classList.toggle('hidden', !authState.googleReady);
    signOut.classList.add('hidden');
  }
  renderHeaderSyncStatus();
}

function renderHeaderSyncStatus() {
  const status = $('header-sync-status');
  if (!status) return;
  const menuButton = $('user-menu-button');
  let label = 'Local';
  let detail = 'History is saved on this device only.';
  let tone = '';
  if (authState.storageIssue) {
    label = 'Save issue';
    detail = 'This browser could not save your history on this device.';
    tone = 'is-attention';
  } else if (authState.syncIssue === 'sign-in') {
    label = 'Sign in';
    detail = 'Sign in again to sync your history.';
    tone = 'is-attention';
  } else if (authState.syncIssue) {
    label = 'Sync pending';
    detail = 'History sync is pending and will retry when a connection is available.';
    tone = 'is-pending';
  } else if (authState.userId && authState.lastSync) {
    label = 'Synced';
    detail = `History synced ${formatTestDate(authState.lastSync)}.`;
    tone = 'is-synced';
  } else if (authState.userId) {
    label = 'Sync on';
    detail = 'Signed in. Account sync runs when connected.';
    tone = 'is-synced';
  } else if (window.ABRSM_HISTORY_API_URL) {
    label = 'Local';
    detail = 'History is saved on this device. Sign in to sync across devices.';
  }
  status.querySelector('.header-sync-label').textContent = label;
  status.className = `header-sync-status${tone ? ` ${tone}` : ''}`;
  status.title = detail;
  status.setAttribute('aria-label', detail);
  if (menuButton) {
    menuButton.classList.remove('sync-is-synced', 'sync-is-pending', 'sync-is-attention');
    if (tone) menuButton.classList.add(`sync-${tone}`);
    menuButton.setAttribute('aria-label', `User menu. Sync status: ${label}.`);
    menuButton.title = detail;
  }
}

function applyTheme(theme) {
  const selected = ['light', 'dark'].includes(theme) ? theme : 'system';
  const resolved = selected === 'system'
    ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : selected;
  document.documentElement.dataset.theme = resolved;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = resolved === 'dark' ? '#0e1722' : '#172b4d';
}

function renderHistorySaveStatus() {
  const status = $('history-save-status');
  if (!status) return;
  let message = '';
  if (authState.storageIssue) {
    message = 'This browser could not save your history on this device.';
  } else if (authState.syncIssue === 'sign-in') {
    message = 'Sign in again to sync your history.';
  } else if (authState.syncIssue) {
    message = 'History sync is pending. The quiz will retry when you reconnect.';
  }
  status.textContent = message;
  status.classList.toggle('hidden', !message);
  renderHeaderSyncStatus();
}

function setActiveCategory(category) {
  document.querySelectorAll('.category-button').forEach((button) => {
    const active = button.dataset.category === category;
    const available = CURRICULUM.categoryMinimumGrades[button.dataset.category] <= state.grade;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    button.disabled = !available;
  });
}

function setActiveGrade(grade) {
  state.grade = grade;
  document.querySelectorAll('.grade-dot').forEach((button) => {
    const active = Number(button.dataset.grade) === grade;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  if (CURRICULUM.categoryMinimumGrades[state.category] > grade) state.category = 'terms';
  setActiveCategory(state.category);
  savePreferences();
}

function persistActiveQuizSnapshot() {
  if (!state.sessionId || state.sessionCompleted || !state.test.length) return;
  const timerRemainingMs = state.timerDeadline !== null
    ? Math.max(0, state.timerDeadline - Date.now())
    : state.timerRemainingMs;
  saveActiveQuizState(state.sessionId, {
    version: 1,
    test: state.test,
    current: state.current,
    score: state.score,
    selected: state.selected,
    answerDraft: state.answerDraft,
    locked: state.locked,
    category: state.category,
    grade: state.grade,
    questionCount: state.questionCount,
    timerEnabled: state.timerEnabled,
    timePerQuestion: state.timePerQuestion,
    timerRemainingMs,
    practiceMode: state.practiceMode,
    practiceType: state.practiceType,
    practiceFocusSkills: state.practiceFocusSkills,
    practiceTargetMisconception: state.practiceTargetMisconception,
    practiceTargetMisconceptionId: state.practiceTargetMisconceptionId,
    savedAt: new Date().toISOString(),
  });
}

function saveAnswerDraft(item, type, value) {
  state.answerDraft = { questionId: item.questionId, type, value };
  persistActiveQuizSnapshot();
}

function answerDraftFor(item, type) {
  const draft = state.answerDraft;
  return draft?.questionId === item.questionId && draft.type === type ? draft.value : null;
}

function restoreActiveQuiz(session) {
  const snapshot = session?.quizState;
  if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.test) || !snapshot.test.length) return false;
  if (!Number.isInteger(snapshot.current) || snapshot.current < 0 || snapshot.current >= snapshot.test.length) return false;
  const validCategories = new Set(Object.keys(categoryGenerators));
  if (!validCategories.has(snapshot.category || session.category)) return false;
  state.test = snapshot.test;
  state.current = snapshot.current;
  state.score = Number(snapshot.score) || 0;
  state.selected = snapshot.selected ?? null;
  state.answerDraft = snapshot.answerDraft ?? null;
  state.locked = Boolean(snapshot.locked);
  state.category = snapshot.category || session.category || 'terms';
  state.grade = Math.min(5, Math.max(1, Number(snapshot.grade) || state.grade));
  state.questionCount = Math.min(100, Math.max(1, Number(snapshot.questionCount) || snapshot.test.length));
  state.timerEnabled = Boolean(snapshot.timerEnabled);
  state.timePerQuestion = Math.min(60, Math.max(15, Number(snapshot.timePerQuestion) || TIMER_SECONDS));
  state.timerRemainingMs = Number.isFinite(snapshot.timerRemainingMs)
    ? Math.max(0, snapshot.timerRemainingMs)
    : null;
  state.practiceMode = Boolean(snapshot.practiceMode);
  state.practiceType = snapshot.practiceType || session.practiceType || 'test';
  state.practiceFocusSkills = Array.isArray(snapshot.practiceFocusSkills) ? snapshot.practiceFocusSkills : [];
  state.practiceTargetMisconception = snapshot.practiceTargetMisconception || null;
  state.practiceTargetMisconceptionId = snapshot.practiceTargetMisconceptionId || null;
  state.sessionId = session.id;
  state.sessionStartedAt = session.startedAt;
  state.sessionCompleted = false;
  state.questionStartedAt = Date.now();
  setActiveCategory(state.category);
  syncSettingsControls();
  writeScreenRoute('test', { replace: true });
  showScreen('test');
  renderQuestion({ resume: true });
  if (snapshot.locked) {
    const item = state.test[state.current];
    const correct = item.answerType === 'tonic-triad'
      ? isCorrectTriadAnswer(item.userAnswer, item.correct)
      : item.userAnswer === item.correct;
    if (state.practiceMode) showPracticeExplanation(item, correct, Boolean(item.timedOut));
    else advanceQuestion();
  }
  return true;
}

let settingsChanged = false;
let settingsReturnScreen = 'test';

function syncSettingsControls() {
  const questionCount = $('test-length');
  const timer = $('timer-enabled');
  const timerDuration = $('timer-duration');
  const timerDurationSetting = $('timer-duration-setting');
  const timerDurationValue = $('timer-duration-value');
  const practiceMode = $('practice-mode-toggle');
  const appearance = $('appearance-theme');
  const menuThemeToggle = $('menu-theme-toggle');
  if (questionCount) questionCount.value = String(state.questionCount);
  if (timer) timer.checked = state.timerEnabled;
  timerDurationSetting?.classList.toggle('hidden', !state.timerEnabled);
  if (timerDuration) timerDuration.value = String(state.timePerQuestion);
  if (timerDurationValue) timerDurationValue.textContent = `${state.timePerQuestion} seconds`;
  if (appearance) appearance.value = ['system', 'light', 'dark'].includes(state.theme) ? state.theme : 'system';
  if (menuThemeToggle) menuThemeToggle.setAttribute('aria-checked', String(document.documentElement.dataset.theme === 'dark'));
  if (practiceMode) {
    practiceMode.setAttribute('aria-checked', String(state.practiceMode));
    practiceMode.classList.toggle('active', state.practiceMode);
    practiceMode.querySelector('.setting-switch-state').textContent = state.practiceMode ? 'On' : 'Off';
  }
}

const SCREEN_NAMES = ['test', 'result', 'settings', 'mistakes', 'needs-practice', 'stats'];
const ROUTABLE_SCREENS = new Set(['test', 'settings', 'mistakes', 'needs-practice', 'stats']);

function screenFromLocation() {
  const requested = new URLSearchParams(window.location.search).get('view');
  return ROUTABLE_SCREENS.has(requested) ? requested : 'test';
}

function writeScreenRoute(screen, { replace = false, depth = null } = {}) {
  if (!ROUTABLE_SCREENS.has(screen)) return;
  const url = new URL(window.location.href);
  if (screen === 'test') url.searchParams.delete('view');
  else url.searchParams.set('view', screen);
  const previousDepth = Number(window.history.state?.musicQuizDepth) || 0;
  const nextDepth = depth === null ? (replace ? previousDepth : previousDepth + 1) : depth;
  const nextState = {
    ...(window.history.state && typeof window.history.state === 'object' ? window.history.state : {}),
    musicQuizView: screen,
    musicQuizDepth: nextDepth,
  };
  window.history[replace ? 'replaceState' : 'pushState'](nextState, '', `${url.pathname}${url.search}${url.hash}`);
}

function returnToScreen(screen) {
  const depth = Number(window.history.state?.musicQuizDepth) || 0;
  if (window.history.state?.musicQuizView === visibleScreen() && depth > 0) {
    window.history.back();
    return;
  }
  writeScreenRoute(screen, { replace: true, depth: 0 });
  showScreen(screen);
  if (['mistakes', 'needs-practice', 'stats'].includes(screen)) renderActiveHistoryView();
  if (screen === 'settings') syncSettingsControls();
  if (screen === 'test' && !state.locked) startQuestionTimer(true);
}

function visibleScreen() {
  return SCREEN_NAMES.find((name) => $(`${name}-screen`)?.classList.contains('hidden') === false) || 'test';
}

function showScreen(name) {
  stopPerformancePlayback();
  stopListeningPlayback();
  if (name !== 'test') clearRhythmPlayback();
  SCREEN_NAMES.forEach((screen) => $(`${screen}-screen`)?.classList.toggle('hidden', screen !== name));
  document.body.classList.toggle('quiz-view', name === 'test');
  $('settings-button')?.setAttribute('aria-expanded', String(name === 'settings'));
  const heading = name === 'test' ? $('question-text') : $(`${name}-title`);
  heading?.focus({ preventScroll: true });
}

function openSettings({ pushRoute = true } = {}) {
  if (!$('settings-screen')) return;
  settingsReturnScreen = visibleScreen();
  settingsChanged = false;
  stopQuestionTimer(true);
  persistActiveQuizSnapshot();
  syncSettingsControls();
  showScreen('settings');
  if (pushRoute) writeScreenRoute('settings');
}

function closeSettings() {
  if (settingsChanged) {
    createTest(state.questionCount, state.category);
    settingsChanged = false;
    return;
  }
  returnToScreen(settingsReturnScreen);
}

function stopQuestionTimer(preserveRemaining = false) {
  if (preserveRemaining && state.timerDeadline !== null) {
    state.timerRemainingMs = Math.max(0, state.timerDeadline - Date.now());
  } else if (!preserveRemaining) {
    state.timerRemainingMs = null;
  }
  if (state.timerId !== null) window.clearInterval(state.timerId);
  state.timerId = null;
  state.timerDeadline = null;
}

function updateQuestionTimer(remaining) {
  const timer = $('question-timer');
  timer.textContent = `${remaining}s`;
  timer.classList.toggle('urgent', remaining <= 5);
}

function startQuestionTimer(resumeRemaining = false) {
  stopQuestionTimer(resumeRemaining);
  const timer = $('question-timer');
  timer.classList.toggle('hidden', !state.timerEnabled);
  if (!state.timerEnabled) {
    state.timerRemainingMs = null;
    return;
  }
  const remainingMs = resumeRemaining && state.timerRemainingMs !== null
    ? state.timerRemainingMs
    : state.timePerQuestion * 1000;
  state.timerRemainingMs = null;
  state.timerDeadline = Date.now() + remainingMs;
  const tick = () => {
    const remaining = Math.max(0, Math.ceil((state.timerDeadline - Date.now()) / 1000));
    updateQuestionTimer(remaining);
    if (remaining === 0) {
      stopQuestionTimer();
      if (!state.locked) {
        state.selected = null;
        submitAnswer(true);
      }
    }
  };
  tick();
  state.timerId = window.setInterval(tick, 200);
}

function createTest(questionCount = state.questionCount, category = state.category) {
  if (state.sessionId && !state.sessionCompleted) completePracticeSession('abandoned');
  state.category = category;
  state.practiceType = 'test';
  state.practiceFocusSkills = [];
  state.practiceTargetMisconception = null;
  state.practiceTargetMisconceptionId = null;
  state.questionCount = questionCount;
  setActiveCategory(category);
  const generate = categoryGenerators[category] || createTermsTest;
  const recentContextIds = category === 'music-in-context'
    ? practiceHistory.attempts.filter((attempt) => attempt.category === category)
      .slice(0, 60).map((attempt) => attempt.questionId)
    : [];
  state.test = generate(questionCount, state.grade, recentContextIds);
  startPracticeSession(questionCount);
  state.current = 0;
  state.score = 0;
  state.selected = null;
  state.locked = false;
  syncSettingsControls();
  savePreferences();
  writeScreenRoute('test', { replace: true });
  showScreen('test');
  renderQuestion();
}

function renderQuestion({ resume = false } = {}) {
  stopPerformancePlayback();
  $('question-performance-controls')?.remove();
  stopListeningPlayback();
  $('question-listening-controls')?.remove();
  clearRhythmPlayback();
  stopQuestionTimer(resume);
  if (!resume) {
    state.selected = null;
    state.answerDraft = null;
    state.locked = false;
  }
  const startCurrentQuestionTimer = () => {
    if (!state.locked) startQuestionTimer(resume);
    persistActiveQuizSnapshot();
  };
  const item = state.test[state.current];
  state.questionStartedAt = Date.now();
  const position = state.current + 1;
  $('progress-label').textContent = `Question ${position} of ${state.test.length}`;
  $('score-label').textContent = `${state.score} correct`;
  $('progress-bar').style.width = `${(position / state.test.length) * 100}%`;
  const label = categoryLabel(item.category);
  const adaptiveBanner = $('adaptive-session-banner');
  const categorySelector = document.querySelector('.category-selector');
  const isFocusedPractice = state.practiceType === 'adaptive' || state.practiceType === 'misconception';
  categorySelector?.classList.toggle('hidden', isFocusedPractice);
  if (adaptiveBanner) {
    adaptiveBanner.classList.toggle('hidden', !isFocusedPractice);
    adaptiveBanner.textContent = state.practiceType === 'misconception'
      ? `Targeted practice · ${state.practiceTargetMisconception || 'Review this mistake pattern'}`
      : state.practiceType === 'adaptive'
        ? `Adaptive practice · ${state.practiceFocusSkills.map((skill) => skill.label).join(' · ')}`
      : '';
  }
  $('grade-badge').textContent = item.grade ? `Grade ${item.grade} · ${label}` : label;
  $('question-number').textContent = String(position).padStart(2, '0');
  $('question-text').textContent = item.question;
  $('question-announcement').textContent = `Question ${position} of ${state.test.length}. Grade ${item.grade || state.grade}, ${label}. ${item.question}`;
  $('answer-announcement').textContent = '';
  $('feedback').textContent = '';
  $('feedback').className = 'feedback';
  $('practice-explanation').classList.add('hidden');
  const previousSolution = $('practice-explanation').querySelector('.barline-solution');
  previousSolution?.__notationObserver?.disconnect();
  previousSolution?.remove();
  $('practice-explanation').querySelector('.barline-legend')?.remove();
  $('practice-result-title').textContent = '';
  $('practice-result-title').className = '';
  $('practice-correct-answer').textContent = '';
  $('practice-wrong-feedback').classList.add('hidden');
  $('practice-wrong-feedback-text').textContent = '';
  $('practice-explanation-text').textContent = '';
  const requiresSubmitButton = ['key-signature', 'rest-identification', 'tonic-triad', 'chord-function-labeling', 'accidental-selection', 'barline-placement'].includes(item.answerType);
  $('next-button').classList.toggle('hidden', !requiresSubmitButton);
  $('next-button').disabled = true;
  $('next-button').textContent = requiresSubmitButton ? 'Complete the answer' : '';
  const imageWrap = $('question-image-wrap');
  const notationWrap = $('question-notation-wrap');
  $('question-notation').__notationObserver?.disconnect();
  $('question-notation').__notationObserver = null;
  if (item.timeSignaturePrompt) {
    $('question-image').removeAttribute('src');
    imageWrap.classList.add('hidden');
    renderTimeSignaturePrompt($('question-notation'), item.timeSignaturePrompt);
    notationWrap.classList.remove('hidden');
  } else if (item.notation) {
    $('question-image').removeAttribute('src');
    imageWrap.classList.add('hidden');
    $('question-notation').classList.remove('question-time-signature');
    notationWrap.classList.remove('hidden');
    renderNotation($('question-notation'), item.notation, item.notation.timeSignatureNotation ? 629 : 520);
  } else if (item.image) {
    $('question-image').src = item.image;
    imageWrap.classList.remove('hidden');
    $('question-notation').classList.remove('question-time-signature');
    notationWrap.classList.add('hidden');
  } else {
    $('question-image').removeAttribute('src');
    imageWrap.classList.add('hidden');
    $('question-notation').classList.remove('question-time-signature');
    notationWrap.classList.add('hidden');
  }

  if (item.audioClips?.length) {
    const controls = appendListeningControls($('question-notation-wrap').parentElement, item.audioClips);
    if (controls) {
      controls.id = 'question-listening-controls';
      $('answers').before(controls);
    }
  }
  if (item.listeningEvents?.length) {
    const controls = appendPerformanceControls($('question-notation-wrap').parentElement, item,
      item.followScore ? $('question-notation') : null);
    if (controls) {
      controls.id = 'question-performance-controls';
      $('answers').before(controls);
    }
  }
  const answers = $('answers');
  if (['barline-placement', 'rhythm-grouping'].includes(item.questionForm) && item.notation) {
    installRhythmPlayback(item);
  }
  answers.querySelectorAll('.answer-notation').forEach((element) => element.__notationObserver?.disconnect());
  answers.innerHTML = '';
  answers.classList.remove('correct', 'incorrect');
  answers.classList.toggle('interval-answers', item.category === 'intervals');
  answers.classList.toggle('notation-choice-answers', item.answerType === 'notation-choice');
  answers.classList.toggle('pitch-answers', item.category === 'pitches');
  answers.classList.toggle('tonic-triad-answers', item.answerType === 'tonic-triad');
  answers.classList.toggle('chord-function-answers', item.answerType === 'chord-function-labeling');
  answers.classList.toggle('time-signature-answers', item.category === 'time-signatures' && !item.answerType && !['irregular-division', 'rhythm-grouping'].includes(item.questionForm));
  answers.classList.toggle('irregular-division-answers', item.questionForm === 'irregular-division');
  answers.classList.toggle('rhythm-grouping-answers', item.questionForm === 'rhythm-grouping');
  answers.classList.toggle('time-classification-answers', item.answerType === 'time-classification');
  answers.classList.toggle('key-signature-answers', item.answerType === 'key-signature');
  answers.classList.toggle('scale-identification-answers', item.answerType === 'scale-identification');
  answers.classList.toggle('rest-identification-answers', item.answerType === 'rest-identification');
  if (item.answerType === 'key-signature') {
    renderKeySignatureAnswers(item);
    startCurrentQuestionTimer();
    return;
  }
  if (['accidental-selection', 'barline-placement'].includes(item.answerType)) {
    const isBarline = item.answerType === 'barline-placement';
    renderNumberedSelection(isBarline ? item.barlineGaps : item.accidentalNotes.map(({ number }) => number), {
      label: isBarline ? 'Gap' : 'Note',
      submitLabel: isBarline ? 'Submit barlines' : 'Submit selected notes',
      limit: isBarline ? 2 : Infinity,
      score: isBarline ? item.notation : null,
    });
    startCurrentQuestionTimer();
    return;
  }
  if (item.answerType === 'rest-identification') {
    renderRestValueAnswers(item);
    startCurrentQuestionTimer();
    return;
  }
  if (item.answerType === 'tonic-triad') {
    renderTonicTriadAnswers(item);
    startCurrentQuestionTimer();
    return;
  }
  if (item.answerType === 'chord-function-labeling') {
    renderChordFunctionAnswers(item);
    startCurrentQuestionTimer();
    return;
  }
  item.options.forEach((option, index) => {
    // Keep answer rendering resilient if a generated option is an object from
    // an older question-bank entry. Never let a missing display field become
    // the literal word "undefined" in the UI.
    const rawOptionValue = typeof option === 'string'
      ? option
      : option?.name ?? option?.label ?? option?.value ?? '';
    const optionValue = String(rawOptionValue).replace(/\s+undefined\b/g, '').trim();
    const optionLabel = String(item.optionLabels?.[optionValue] || optionValue).trim();
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'answer-option';
    if (item.questionForm === 'irregular-division') button.classList.add('irregular-division-answer-option');
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', 'false');
    button.dataset.answer = optionValue;
    const letter = String.fromCharCode(65 + index);
    button.setAttribute('aria-label', `Option ${letter}: ${optionLabel}`);
    const label = document.createElement('strong');
    label.textContent = `${letter}.`;
    // Measure notation only after its button has joined the answer grid.
    answers.appendChild(button);
    if (item.answerType === 'notation-choice') {
      button.classList.add('interval-answer-option');
      button.innerHTML = `<strong class="answer-choice-label">${letter}.</strong><div class="answer-notation" role="img"></div>`;
      renderNotation(button.querySelector('.answer-notation'), item.optionNotations[option], 240);
    } else if (item.category === 'intervals' && item.answerType !== 'interval-identification') {
      button.classList.add('interval-answer-option');
      button.innerHTML = `<strong class="answer-choice-label">${letter}.</strong><div class="answer-notation" role="img"></div>`;
      renderNotation(button.querySelector('.answer-notation'), makeIntervalOptionNotation(item, option), 240);
    } else if (item.category === 'pitches') {
      button.classList.add('pitch-answer-option');
      button.append(label, document.createTextNode(` ${optionValue}`));
    } else if (item.questionForm === 'rhythm-grouping') {
      button.classList.add('rhythm-grouping-answer-option');
      label.className = 'answer-choice-label';
      const description = document.createElement('span');
      description.className = 'rhythm-grouping-label';
      description.textContent = optionValue;
      button.append(label, description);
    } else if (item.category === 'time-signatures' && !item.answerType && item.questionForm !== 'irregular-division') {
      button.classList.add('time-signature-answer-option');
      button.innerHTML = `<strong class="answer-choice-label">${letter}.</strong>${timeSignatureMarkMarkup({ label: option })}`;
    } else {
      button.append(label, document.createTextNode(` ${optionLabel}`));
    }
    button.addEventListener('click', () => chooseAnswer(button, optionValue));
  });
  startCurrentQuestionTimer();
}

function renderKeySignaturePreview(element, accidental, notes) {
  const keyModifiers = accidental && accidental !== 'none'
    ? notes.map((note) => `${accidental === 'sharp' ? '^' : '_'}${note}`).join(' ')
    : '';
  renderNotation(element, {
    abc: `X:1\nM:none\nL:1/8\nK:C${keyModifiers ? ` ${keyModifiers}` : ''}\nV:1 clef=treble\ny8`,
    alt:
    accidental === 'none'
      ? 'Empty staff: no sharps or flats'
      : accidental
        ? `Key signature preview: ${formatKeySignatureAnswer(keySignatureValue(accidental, notes))}`
        : 'Empty staff: choose sharps, flats, or no accidentals',
  }, 520);
}

function selectedKeySignatureModifiers(accidental, notes) {
  return accidental && accidental !== 'none'
    ? notes.map((note) => `${accidental === 'sharp' ? '^' : '_'}${note}`).join(' ')
    : '';
}

const TRIAD_STAFF_PITCHES = {
  treble: [
    { letter: 'C', octave: 6 }, { letter: 'B', octave: 5 }, { letter: 'A', octave: 5 }, { letter: 'G', octave: 5 },
    { letter: 'F', octave: 5 }, { letter: 'E', octave: 5 }, { letter: 'D', octave: 5 },
    { letter: 'C', octave: 5 }, { letter: 'B', octave: 4 }, { letter: 'A', octave: 4 },
    { letter: 'G', octave: 4 }, { letter: 'F', octave: 4 }, { letter: 'E', octave: 4 },
    { letter: 'D', octave: 4 }, { letter: 'C', octave: 4 }, { letter: 'B', octave: 3 }, { letter: 'A', octave: 3 },
  ],
  bass: [
    { letter: 'E', octave: 4 }, { letter: 'D', octave: 4 }, { letter: 'C', octave: 4 }, { letter: 'B', octave: 3 },
    { letter: 'A', octave: 3 }, { letter: 'G', octave: 3 }, { letter: 'F', octave: 3 },
    { letter: 'E', octave: 3 }, { letter: 'D', octave: 3 }, { letter: 'C', octave: 3 },
    { letter: 'B', octave: 2 }, { letter: 'A', octave: 2 }, { letter: 'G', octave: 2 },
    { letter: 'F', octave: 2 }, { letter: 'E', octave: 2 }, { letter: 'D', octave: 2 }, { letter: 'C', octave: 2 },
  ],
};

const TRIAD_SIGNATURE_PITCHES = {
  treble: [
    { letter: 'G', octave: 5 }, { letter: 'F', octave: 5 }, { letter: 'E', octave: 5 },
    { letter: 'D', octave: 5 }, { letter: 'C', octave: 5 }, { letter: 'B', octave: 4 },
    { letter: 'A', octave: 4 }, { letter: 'G', octave: 4 }, { letter: 'F', octave: 4 },
    { letter: 'E', octave: 4 }, { letter: 'D', octave: 4 },
  ],
  bass: [
    { letter: 'B', octave: 3 }, { letter: 'A', octave: 3 }, { letter: 'G', octave: 3 },
    { letter: 'F', octave: 3 }, { letter: 'E', octave: 3 }, { letter: 'D', octave: 3 },
    { letter: 'C', octave: 3 }, { letter: 'B', octave: 2 }, { letter: 'A', octave: 2 },
    { letter: 'G', octave: 2 }, { letter: 'F', octave: 2 },
  ],
};

function makeTriadPreviewNotation(mode, accidental, signatureNotes, selections, selectedNoteIndex, clef, onStaffClick, onStaffHover) {
  const keyModifiers = mode === 'key-signature' && accidental !== 'none'
    ? selectedKeySignatureModifiers(accidental, signatureNotes)
    : '';
  const abcNotes = selections.map((selection) => {
    const pitch = `${selection.letter}${mode === 'written-accidentals' ? selection.accidental || '' : ''}`;
    return noteToAbc(pitch, selection.octave);
  });
  const keySignaturePadding = mode === 'key-signature' ? 'y4 y4 ' : '';
  return {
    abc: `X:1\nM:none\nL:1/4\nK:C${keyModifiers ? ` ${keyModifiers}` : ''}\nV:1 clef=${clef}\n${abcNotes.length ? `${keySignaturePadding}[${abcNotes.join('')}]4` : 'y4'}`,
    alt: `${abcNotes.length ? 'Tonic triad in progress' : 'Empty'} ${clef}-clef staff. Click a line or space to add a note.`,
    scale: 1.6,
    onRendered(element) {
      const svg = element.querySelector('svg');
      const staff = svg?.querySelector('g.abcjs-staff');
      if (!svg || !staff) return;
      let bounds = staff.getBBox();
      if (!bounds.height || !bounds.width) return;
      // ABCJS sizes staff lines to the current music. That width changes as
      // notes are added, which shifts the key-signature/triad zones beneath a
      // stationary pointer. Extend the five staff-line paths to a fixed width.
      const viewBoxWidth = svg.viewBox?.baseVal?.width || Number.parseFloat(svg.getAttribute('width'));
      const stableStaffEnd = viewBoxWidth > 0 ? viewBoxWidth * 0.98 : bounds.x + bounds.width;
      [...staff.children]
        .filter((child) => child.tagName.toLowerCase() === 'path')
        .forEach((line) => {
          const values = [...line.getAttribute('d').matchAll(/-?\d+(?:\.\d+)?/g)].map(([value]) => Number(value));
          if (values.length < 8) return;
          line.setAttribute('d', `M ${values[0]} ${values[1]} L ${stableStaffEnd} ${values[3]} L ${stableStaffEnd} ${values[5]} L ${values[6]} ${values[7]} z`);
        });
      bounds = staff.getBBox();
      // Reserve space for two ledger lines plus stems above and below the
      // five-line staff. The hit targets and hover notes can then occupy those
      // pitches without being clipped by the SVG viewport.
      const viewBox = svg.viewBox?.baseVal;
      const halfLineSpace = bounds.height / 8;
      const topLedgerMargin = halfLineSpace * 5;
      const bottomLedgerMargin = halfLineSpace * 12;
      if (viewBox?.width && viewBox?.height) {
        const viewTop = bounds.y - topLedgerMargin;
        const viewBottom = bounds.y + bounds.height + bottomLedgerMargin;
        svg.setAttribute('viewBox', `${viewBox.x} ${viewTop} ${viewBox.width} ${viewBottom - viewTop}`);
      }

      const previousLayer = svg.querySelector('.triad-staff-hit-layer');
      previousLayer?.remove();
      const svgNS = 'http://www.w3.org/2000/svg';
      const layer = document.createElementNS(svgNS, 'g');
      layer.setAttribute('class', 'triad-staff-hit-layer');
      const cursorPreview = document.createElementNS(svgNS, 'g');
      cursorPreview.setAttribute('class', 'triad-cursor-preview');
      cursorPreview.setAttribute('pointer-events', 'none');
      const pitches = TRIAD_STAFF_PITCHES[clef] || TRIAD_STAFF_PITCHES.treble;
      const signaturePitches = TRIAD_SIGNATURE_PITCHES[clef] || TRIAD_SIGNATURE_PITCHES.treble;
      // The key-signature input zone starts at the staff's left edge so it
      // visibly includes the clef as well as the accidental positions.
      const keyStart = bounds.x;
      const keyEnd = bounds.x + bounds.width * 0.43;
      const noteStart = bounds.x + bounds.width * (mode === 'key-signature' ? 0.43 : 0.16);
      const staffEnd = bounds.x + bounds.width * 0.98;
      const noteheads = [...svg.querySelectorAll('.abcjs-notehead')].slice(0, selections.length).map((head) => {
        const box = head.getBoundingClientRect();
        return { element: head, x: box.left + box.width / 2, y: box.top + box.height / 2, width: box.width, height: box.height };
      });
      const showCursorPreview = (event, zone, pitch) => {
        const matrix = svg.getScreenCTM();
        const targetRect = event.currentTarget?.getBoundingClientRect?.();
        const hasPointerPosition = event.type !== 'focus' && Number.isFinite(event.clientX) && Number.isFinite(event.clientY);
        if (!matrix || !targetRect) return;
        const clientX = hasPointerPosition ? event.clientX : targetRect.left + (targetRect.width * 0.75);
        const clientY = hasPointerPosition ? event.clientY : targetRect.top + (targetRect.height / 2);
        const hoveredNoteIndex = zone === 'notes' && hasPointerPosition ? noteheads.findIndex((head) =>
          Math.abs(clientX - head.x) <= Math.max(12, head.width)
          && Math.abs(clientY - head.y) <= Math.max(10, head.height)
        ) : -1;
        if (hoveredNoteIndex >= 0) {
          cursorPreview.replaceChildren();
          onStaffHover({ zone, pitch, action: 'select', index: hoveredNoteIndex });
          return;
        }
        const existingSignatureIndex = zone === 'signature' ? signatureNotes.indexOf(pitch.letter) : -1;
        if (existingSignatureIndex < 0 && zone === 'signature' && signatureNotes.length >= 7) {
          cursorPreview.replaceChildren();
          onStaffHover({ zone, pitch, action: 'limit' });
          return;
        }
        if (zone === 'notes' && selections.length >= 7) {
          cursorPreview.replaceChildren();
          onStaffHover({ zone, pitch, action: 'limit' });
          return;
        }
        const point = svg.createSVGPoint();
        point.x = clientX;
        point.y = clientY;
        const local = point.matrixTransform(matrix.inverse());
        const isSignature = zone === 'signature';
        const sourcePitches = isSignature ? signaturePitches : pitches;
        const firstCenter = bounds.y - (isSignature ? halfLineSpace : halfLineSpace * 4);
        const row = sourcePitches.indexOf(pitch);
        const centerY = firstCenter + Math.max(0, row) * halfLineSpace;
        cursorPreview.replaceChildren();

        if (isSignature) {
          const glyph = document.createElementNS(svgNS, 'text');
          glyph.setAttribute('class', 'triad-cursor-accidental');
          glyph.setAttribute('x', String(local.x - halfLineSpace * 2));
          glyph.setAttribute('y', String(local.y));
          glyph.setAttribute('font-size', String(halfLineSpace * 2.8));
          glyph.setAttribute('text-anchor', 'middle');
          glyph.setAttribute('dominant-baseline', 'central');
          glyph.textContent = accidental === 'sharp' ? '♯' : '♭';
          cursorPreview.appendChild(glyph);
        } else {
          const note = document.createElementNS(svgNS, 'g');
          note.setAttribute('class', 'triad-cursor-note');
          const noteX = local.x - (halfLineSpace * 3);
          const staffStep = Math.round((centerY - bounds.y) / halfLineSpace);
          if ((staffStep < 0 || staffStep > 8) && staffStep % 2 === 0) {
            const ledger = document.createElementNS(svgNS, 'line');
            ledger.setAttribute('x1', String(noteX - halfLineSpace * 1.4));
            ledger.setAttribute('x2', String(noteX + halfLineSpace * 1.4));
            ledger.setAttribute('y1', String(centerY));
            ledger.setAttribute('y2', String(centerY));
            ledger.setAttribute('stroke', 'currentColor');
            ledger.setAttribute('stroke-width', String(halfLineSpace * 0.14));
            note.appendChild(ledger);
          }
          const notehead = document.createElementNS(svgNS, 'ellipse');
          notehead.setAttribute('cx', String(noteX));
          notehead.setAttribute('cy', String(centerY));
          notehead.setAttribute('rx', String(halfLineSpace * 0.84));
          notehead.setAttribute('ry', String(halfLineSpace * 0.52));
          notehead.setAttribute('transform', `rotate(-20 ${noteX} ${centerY})`);
          note.appendChild(notehead);

          const stem = document.createElementNS(svgNS, 'line');
          const aboveMiddleLine = centerY < bounds.y + halfLineSpace * 4;
          const stemX = noteX + (aboveMiddleLine ? -halfLineSpace * 0.72 : halfLineSpace * 0.72);
          const stemEndY = centerY + (aboveMiddleLine ? halfLineSpace * 7 : -halfLineSpace * 7);
          stem.setAttribute('x1', String(stemX));
          stem.setAttribute('x2', String(stemX));
          stem.setAttribute('y1', String(centerY));
          stem.setAttribute('y2', String(stemEndY));
          stem.setAttribute('stroke-width', String(halfLineSpace * 0.18));
          note.appendChild(stem);
          cursorPreview.appendChild(note);
        }
        onStaffHover({ zone, pitch, action: existingSignatureIndex >= 0 ? 'remove' : 'add' });
      };
      const handlePitch = (event, zone, pitch) => {
        event.preventDefault();
        // Each transparent staff-row target owns the pitch previewed on hover.
        // Use that same pitch on click so the displayed preview and inserted note
        // cannot drift by a staff step due to SVG coordinate rounding.
        const pointerPitch = pitch;
        if (zone === 'signature' && accidental && accidental !== 'none') {
          const selectedHead = noteheads.findIndex((head) =>
            Number.isFinite(event.clientX) && Number.isFinite(event.clientY)
              && Math.abs(event.clientX - head.x) <= Math.max(12, head.width)
              && Math.abs(event.clientY - head.y) <= Math.max(10, head.height)
          );
          if (selectedHead >= 0) {
            onStaffClick({ type: 'select-note', index: selectedHead });
            return;
          }
          onStaffClick({ type: 'signature', letter: pointerPitch.letter });
          return;
        }
        if (zone === 'notes') {
          const keyboardActivation = event.type === 'keydown' || event.detail === 0;
          const selectedHead = keyboardActivation
            ? selections.findIndex((selection) => selection.letter === pointerPitch.letter && selection.octave === pointerPitch.octave)
            : noteheads.findIndex((head) => Number.isFinite(event.clientX) && Number.isFinite(event.clientY)
              && Math.abs(event.clientX - head.x) <= Math.max(12, head.width)
              && Math.abs(event.clientY - head.y) <= Math.max(10, head.height));
          if (selectedHead >= 0) {
            onStaffClick({ type: 'select-note', index: selectedHead });
            return;
          }
          onStaffClick({ type: 'add-note', letter: pointerPitch.letter, octave: pointerPitch.octave });
        }
      };

      const addPitchTargets = (zone, x, width) => {
        const zonePitches = zone === 'signature' ? signaturePitches : pitches;
        const firstCenter = bounds.y - (zone === 'signature' ? halfLineSpace : halfLineSpace * 4);
        zonePitches.forEach((pitch, index) => {
          const centerY = firstCenter + (index * halfLineSpace);
          const target = document.createElementNS(svgNS, 'rect');
          target.setAttribute('class', 'triad-staff-hit');
          target.style.cursor = 'none';
          target.setAttribute('x', String(x));
          target.setAttribute('y', String(centerY - halfLineSpace / 2));
          target.setAttribute('width', String(width));
          target.setAttribute('height', String(halfLineSpace));
          target.setAttribute('fill', 'transparent');
          target.setAttribute('pointer-events', 'all');
          target.setAttribute('role', 'button');
          target.setAttribute('tabindex', '0');
          target.dataset.pitch = `${pitch.letter}${pitch.octave}`;
          target.dataset.zone = zone;
          const existingNoteIndex = zone === 'notes'
            ? selections.findIndex((selection) => selection.letter === pitch.letter && selection.octave === pitch.octave)
            : -1;
          const hasSignatureNote = zone === 'signature' && signatureNotes.includes(pitch.letter);
          target.setAttribute('aria-label', zone === 'signature'
            ? `${hasSignatureNote ? 'Remove' : 'Add'} ${pitch.letter}${accidental === 'sharp' ? ' sharp' : ' flat'} ${hasSignatureNote ? 'from' : 'to'} the key signature`
            : existingNoteIndex >= 0
              ? `Select note ${formatPitchName(`${pitch.letter}${selections[existingNoteIndex].accidental || ''}`)} ${existingNoteIndex + 1}`
              : `Add ${pitch.letter}${pitch.octave} to the triad`);
          const activate = (event) => handlePitch(event, zone, pitch);
          target.addEventListener('click', activate);
          target.addEventListener('pointerenter', (event) => showCursorPreview(event, zone, pitch));
          target.addEventListener('pointermove', (event) => showCursorPreview(event, zone, pitch));
          target.addEventListener('focus', (event) => showCursorPreview(event, zone, pitch));
          target.addEventListener('pointerleave', () => {
            cursorPreview.replaceChildren();
            onStaffHover(null);
          });
          target.addEventListener('blur', () => {
            cursorPreview.replaceChildren();
            onStaffHover(null);
          });
          target.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') activate(event);
          });
          layer.appendChild(target);
        });
      };

      if (mode === 'key-signature') {
        const zones = document.createElementNS(svgNS, 'g');
        zones.setAttribute('class', 'triad-staff-zones');
        zones.setAttribute('pointer-events', 'none');
        const signatureZone = document.createElementNS(svgNS, 'rect');
        signatureZone.setAttribute('class', 'triad-staff-zone triad-staff-zone-signature');
        signatureZone.setAttribute('x', String(keyStart));
        signatureZone.setAttribute('y', String(bounds.y - halfLineSpace));
        signatureZone.setAttribute('width', String(keyEnd - keyStart));
        signatureZone.setAttribute('height', String(bounds.height + halfLineSpace));
        zones.appendChild(signatureZone);
        const noteZone = document.createElementNS(svgNS, 'rect');
        noteZone.setAttribute('class', 'triad-staff-zone triad-staff-zone-notes');
        noteZone.setAttribute('x', String(noteStart));
        noteZone.setAttribute('y', String(bounds.y));
        noteZone.setAttribute('width', String(staffEnd - noteStart));
        noteZone.setAttribute('height', String(bounds.height));
        zones.appendChild(noteZone);
        [keyStart, keyEnd, staffEnd].forEach((x) => {
          const boundary = document.createElementNS(svgNS, 'line');
          boundary.setAttribute('class', 'triad-staff-zone-boundary');
          boundary.setAttribute('x1', String(x));
          boundary.setAttribute('x2', String(x));
          boundary.setAttribute('y1', String(bounds.y - halfLineSpace));
          boundary.setAttribute('y2', String(bounds.y + bounds.height));
          zones.appendChild(boundary);
        });
        layer.appendChild(zones);
        if (accidental && accidental !== 'none') addPitchTargets('signature', keyStart, keyEnd - keyStart);
      }
      addPitchTargets('notes', noteStart, staffEnd - noteStart);

      if (selectedNoteIndex !== null && noteheads[selectedNoteIndex]) noteheads[selectedNoteIndex].element.classList.add('triad-note-selected');
      layer.appendChild(cursorPreview);
      svg.appendChild(layer);
    },
  };
}

function renderMistakesView() {
  const list = $('mistakes-list');
  if (!list) return;
  list.replaceChildren();
  const mistakes = practiceHistory.attempts
    .filter((attempt) => !attempt.wasCorrect)
    .sort((left, right) => recordTimestamp(right, ['attemptedAt']) - recordTimestamp(left, ['attemptedAt']))
    .slice(0, 100);
  if (!mistakes.length) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.innerHTML = '<h3>No mistakes recorded yet.</h3><p>Complete a test and any missed questions will appear here for review.</p>';
    list.appendChild(empty);
    return;
  }
  mistakes.forEach((attempt) => appendHistoryAttempt(list, attempt));
}

function recentWrongQuestionGroups() {
  const attempts = recentMistakeAttempts(practiceHistory);
  const categories = new Map();
  attempts.forEach((attempt) => {
    const category = attempt.category || 'terms';
    if (!categories.has(category)) categories.set(category, []);
    categories.get(category).push(attempt);
  });
  return [...categories.entries()].map(([category, categoryAttempts]) => {
    const questions = categoryAttempts
      .map(questionFromHistoryAttempt)
      .filter(isReplayableQuestion);
    return { category, questions, latestAt: Math.max(...categoryAttempts.map((attempt) => recordTimestamp(attempt, ['attemptedAt']))) };
  })
    .filter((group) => group.questions.length > 0)
    .sort((left, right) => right.latestAt - left.latestAt);
}

function recurringMisconceptionPatterns() {
  return misconceptionPatterns(practiceHistory).filter((pattern) => pattern.questionCount >= 2).slice(0, 8);
}

function practiceQuestionIdentity(question) {
  if (!question || typeof question !== 'object') return '';
  const snapshot = typeof question.questionSnapshot === 'string'
    ? (() => { try { return JSON.parse(question.questionSnapshot); } catch (error) { return {}; } })()
    : question.questionSnapshot || question;
  return snapshot.question ? stableQuestionSnapshot(snapshot) : question.questionId || question.id || '';
}

function appendMisconceptionPattern(parent, pattern, style = 'secondary-button') {
  const card = document.createElement('article');
  card.className = 'misconception-row';
  const details = document.createElement('div');
  details.className = 'misconception-row-details';
  const title = document.createElement('h4');
  title.textContent = pattern.label;
  const context = document.createElement('p');
  context.textContent = pattern.mastered
    ? `Mastered · 3 fresh questions correct in a row · ${categoryLabel(pattern.category)}`
    : `${categoryLabel(pattern.category)} · ${pattern.questionCount} different questions missed · ${pattern.sessionCount} session${pattern.sessionCount === 1 ? '' : 's'}${pattern.focusedAttemptCount ? ` · Targeted practice ${pattern.focusedCorrectCount}/${pattern.focusedAttemptCount} correct` : ''}`;
  details.append(title, context);
  const action = document.createElement('button');
  action.type = 'button';
  if (pattern.mastered) {
    const status = document.createElement('span');
    status.className = 'misconception-mastered';
    status.textContent = 'Mastered';
    card.append(details, status);
  } else {
    action.className = `${style} misconception-practice-action`;
    action.dataset.misconceptionCategory = pattern.category;
    action.dataset.misconceptionForm = pattern.questionForm;
    action.dataset.misconceptionId = pattern.id;
    action.textContent = 'Practise this pattern';
    action.setAttribute('aria-label', `Practise ${pattern.label} in ${categoryLabel(pattern.category)}`);
    card.append(details, action);
  }
  parent.appendChild(card);
}

function renderNeedsPracticeView() {
  const list = $('needs-practice-list');
  if (!list) return;
  list.replaceChildren();
  const status = $('needs-practice-status');
  if (status) status.textContent = '';
  const groups = recentWrongQuestionGroups();
  const rankedSkills = rankSkillPerformance(practiceHistory);
  const weakSkills = rankedSkills.filter((skill) => skill.score < 0.999 && skill.recentWrongCount > 0).slice(0, 8);
  const allPatterns = recurringMisconceptionPatterns();
  const patterns = allPatterns.filter((pattern) => !pattern.mastered);
  const recommendedPattern = patterns[0];
  const recommendedSkill = weakSkills[0];
  const recommendedCategory = groups[0];
  if (recommendedPattern || recommendedSkill || recommendedCategory) {
    const recommendation = document.createElement('article');
    recommendation.className = 'recommended-practice-card';
    const eyebrow = document.createElement('p');
    eyebrow.className = 'eyebrow';
    eyebrow.textContent = 'RECOMMENDED NEXT';
    const heading = document.createElement('h3');
    const detail = document.createElement('p');
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'primary-button recommended-practice-action';
    if (recommendedPattern) {
      heading.textContent = recommendedPattern.label;
      detail.textContent = `In ${categoryLabel(recommendedPattern.category)}, this reasoning error appeared on ${recommendedPattern.questionCount} different ${recommendedPattern.questionCount === 1 ? 'question' : 'questions'} in ${recommendedPattern.sessionCount} recent ${recommendedPattern.sessionCount === 1 ? 'session' : 'sessions'}. You’ll get fresh questions; three correct in a row clears the pattern.`;
      action.classList.add('misconception-practice-action');
      action.dataset.misconceptionCategory = recommendedPattern.category;
      action.dataset.misconceptionForm = recommendedPattern.questionForm;
      action.dataset.misconceptionId = recommendedPattern.id;
      action.textContent = 'Practise this pattern';
    } else if (recommendedSkill) {
      heading.textContent = `Build confidence in ${recommendedSkill.label}`;
      detail.textContent = `Recent score: ${Math.round(recommendedSkill.score * 100)}% (${recommendedSkill.correct}/${recommendedSkill.total} questions across ${recommendedSkill.sessionCount} ${recommendedSkill.sessionCount === 1 ? 'test' : 'tests'}). A short adaptive set will focus on this skill and include fresh questions.`;
      action.classList.add('adaptive-practice-action');
      action.dataset.adaptivePractice = 'true';
      action.textContent = `Start practice · ${state.questionCount} questions`;
    } else {
      heading.textContent = `${categoryLabel(recommendedCategory.category)} questions to revisit`;
      detail.textContent = `You have ${recommendedCategory.questions.length} recent missed ${recommendedCategory.questions.length === 1 ? 'question' : 'questions'} in this category.`;
      action.classList.add('practice-category-action');
      action.dataset.category = recommendedCategory.category;
      action.textContent = 'Review these questions';
    }
    recommendation.append(eyebrow, heading, detail, action);
    list.appendChild(recommendation);
  } else if (!allPatterns.length) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.innerHTML = '<h3>You are on track.</h3><p>When a skill needs more practice, your next step will appear here.</p>';
    list.appendChild(empty);
  } else {
    const clear = document.createElement('div');
    clear.className = 'history-empty';
    clear.innerHTML = '<h3>You have cleared the tracked mistake patterns.</h3><p>You answered three fresh questions in a row correctly for each one. New recurring errors will appear here if they come up.</p>';
    list.appendChild(clear);
  }

  const hasMoreOptions = Boolean(patterns.length > (recommendedPattern ? 1 : 0)
    || (weakSkills.length && recommendedPattern)
    || groups.length > (recommendedCategory && !recommendedPattern && !recommendedSkill ? 1 : 0));
  if (!hasMoreOptions) return;
  const more = document.createElement('details');
  more.className = 'practice-more-options';
  const summary = document.createElement('summary');
  summary.textContent = 'More practice options';
  const options = document.createElement('div');
  options.className = 'practice-more-options-list';
  more.append(summary, options);
  list.appendChild(more);
  patterns.slice(recommendedPattern ? 1 : 0).forEach((pattern) => appendMisconceptionPattern(options, pattern));
  if (weakSkills.length && recommendedPattern) {
    const adaptive = document.createElement('article');
    adaptive.className = 'adaptive-practice-card';
    const heading = document.createElement('h3');
    heading.textContent = 'Adaptive practice by skill';
    const detail = document.createElement('p');
    detail.textContent = `Focus on up to ${weakSkills.length} skills with a mix of fresh questions and missed questions for review.`;
    const targets = document.createElement('p');
    targets.className = 'adaptive-practice-skills';
    targets.textContent = weakSkills.slice(0, 3).map((skill) => `${skill.label} · ${Math.round(skill.score * 100)}%`).join('  ·  ');
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'secondary-button adaptive-practice-action';
    action.dataset.adaptivePractice = 'true';
    action.textContent = `Start adaptive practice · ${state.questionCount} questions`;
    adaptive.append(heading, detail, targets, action);
    options.appendChild(adaptive);
  }
  groups.forEach((group, index) => {
    if (index === 0 && !recommendedPattern && !recommendedSkill) return;
    const card = document.createElement('article');
    card.className = 'practice-category-row';
    const title = document.createElement('h3');
    title.textContent = categoryLabel(group.category);
    const count = document.createElement('span');
    count.className = 'practice-category-count';
    count.textContent = `${group.questions.length} question${group.questions.length === 1 ? '' : 's'}`;
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'secondary-button practice-category-action';
    action.dataset.category = group.category;
    action.textContent = 'Practise';
    action.setAttribute('aria-label', `Practise ${group.questions.length} missed ${categoryLabel(group.category)} questions`);
    card.append(title, count, action);
    options.appendChild(card);
  });
}

function renderStatsView() {
  const list = $('stats-list');
  if (!list) return;
  list.replaceChildren();
  const summarySection = $('stats-summary-section');
  const summary = $('stats-category-summary');
  const misconceptionSection = $('stats-misconceptions-section');
  const misconceptionList = $('stats-misconceptions');
  const misconceptionStatus = $('stats-misconceptions-status');
  const historyHeading = $('stats-history-heading');
  summary?.replaceChildren();
  misconceptionList?.replaceChildren();
  if (misconceptionStatus) misconceptionStatus.textContent = '';
  const sessions = testStats(practiceHistory);
  const syncStatus = $('stats-sync-status');
  syncStatus.textContent = authState.storageIssue ? 'This browser could not save your history on this device.'
    : authState.syncIssue === 'sign-in' ? 'Sign in again to sync your history.'
    : authState.syncIssue ? 'History sync is pending.'
    : authState.lastSync ? `Last synced ${formatTestDate(authState.lastSync)}.`
    : authState.userId ? 'Saved on this device. Account sync runs when connected.'
      : 'Saved on this device. Sign in to sync across devices.';
  if (!sessions.length) {
    summarySection?.classList.add('hidden');
    misconceptionSection?.classList.add('hidden');
    historyHeading?.classList.add('hidden');
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.innerHTML = '<h3>No tests recorded yet.</h3><p>Answer questions in a test to start building your stats.</p>';
    list.appendChild(empty);
    return;
  }
  summarySection?.classList.remove('hidden');
  misconceptionSection?.classList.remove('hidden');
  historyHeading?.classList.remove('hidden');
  const patterns = recurringMisconceptionPatterns();
  if (patterns.length) patterns.forEach((pattern) => appendMisconceptionPattern(misconceptionList, pattern));
  else if (misconceptionList) {
    const empty = document.createElement('p');
    empty.className = 'misconception-empty';
    empty.textContent = 'No recurring patterns yet. A pattern appears after the same kind of mistake on at least two different questions.';
    misconceptionList.appendChild(empty);
  }
  const questionTypeGroups = questionFormPerformance(practiceHistory, sessions);
  categoryPerformance(sessions, practiceHistory).forEach((group) => {
    const card = document.createElement('article');
    card.className = 'stats-category-card';
    const title = document.createElement('h4');
    title.textContent = categoryLabel(group.category);
    const metrics = document.createElement('div');
    metrics.className = 'stats-category-metrics';

    const totalMetric = document.createElement('div');
    const totalLabel = document.createElement('span');
    totalLabel.textContent = 'Correct answers';
    const totalValue = document.createElement('strong');
    totalValue.textContent = `${group.correct} / ${group.total}`;
    totalMetric.append(totalLabel, totalValue);

    const weightedMetric = document.createElement('div');
    const weightedLabel = document.createElement('span');
    weightedLabel.textContent = 'Score';
    const weightedValue = document.createElement('strong');
    weightedValue.textContent = group.weightedScore === null ? '—' : `${Math.round(group.weightedScore * 100)}%`;
    weightedMetric.append(weightedLabel, weightedValue);
    metrics.append(totalMetric, weightedMetric);

    const typeSection = document.createElement('section');
    typeSection.className = 'stats-type-breakdown';
    typeSection.setAttribute('aria-label', `${categoryLabel(group.category)} by question type`);
    const typeHeading = document.createElement('h5');
    typeHeading.textContent = 'By question type';
    const typeList = document.createElement('div');
    typeList.className = 'stats-type-list';
    questionTypeGroups.filter((type) => type.category === group.category)
      .sort((left, right) => (left.score ?? 1) - (right.score ?? 1) || right.total - left.total)
      .forEach((type) => {
        const row = document.createElement('div');
        row.className = 'stats-type-row';
        const label = document.createElement('span');
        label.textContent = type.label;
        const value = document.createElement('strong');
        value.textContent = `${type.correct}/${type.total} · ${Math.round((type.score || 0) * 100)}%`;
        row.append(label, value);
        typeList.appendChild(row);
      });
    typeSection.append(typeHeading, typeList);
    card.append(title, metrics, typeSection);
    summary?.appendChild(card);
  });
  const tableWrap = document.createElement('div');
  tableWrap.className = 'stats-table-wrap';
  const table = document.createElement('table');
  table.className = 'stats-table';
  table.setAttribute('aria-label', 'Past test scores');
  const header = document.createElement('thead');
  const headerRow = document.createElement('tr');
  ['Category', 'Date and time', 'Progress', 'Score', 'Review'].forEach((label) => {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    headerRow.appendChild(cell);
  });
  header.appendChild(headerRow);
  const body = document.createElement('tbody');
  sessions.forEach((session) => {
    const row = document.createElement('tr');
    const categoryCell = document.createElement('th');
    categoryCell.scope = 'row';
    categoryCell.className = 'stats-table-category';
    categoryCell.textContent = categoryLabel(session.category);

    const dateCell = document.createElement('td');
    dateCell.className = 'stats-table-date';
    const date = document.createElement('time');
    date.textContent = formatTestDate(session.startedAt);
    if (recordTimestamp(session, ['startedAt'])) date.dateTime = session.startedAt;
    dateCell.appendChild(date);

    const progressCell = document.createElement('td');
    progressCell.className = 'stats-table-progress';
    const status = session.status === 'completed' ? 'Completed'
      : session.id === state.sessionId && !state.sessionCompleted ? 'In progress' : 'Incomplete';
    progressCell.textContent = `${status} · ${session.answered}/${session.total}${session.maximumGrade ? ` · Grade ${session.maximumGrade}` : ''}`;
    const details = document.createElement('span');
    details.className = 'stats-mobile-details';
    details.append(date.cloneNode(true), document.createTextNode(progressCell.textContent));
    categoryCell.appendChild(details);

    const scoreCell = document.createElement('td');
    scoreCell.className = 'stats-table-score';
    const score = document.createElement('strong');
    score.textContent = `${session.correct} / ${session.total}`;
    scoreCell.appendChild(score);

    const reviewCell = document.createElement('td');
    reviewCell.className = 'stats-table-review';
    if (session.mistakes.length > 0) {
      const link = document.createElement('a');
      link.className = 'text-link';
      link.href = testQuestionsHref(session.id);
      link.textContent = `Review ${session.mistakes.length} wrong`;
      reviewCell.appendChild(link);
    } else if (session.unanswered > 0) {
      const unanswered = document.createElement('span');
      unanswered.className = 'stats-table-progress';
      unanswered.textContent = `${session.unanswered} unanswered`;
      reviewCell.appendChild(unanswered);
    } else {
      const perfect = document.createElement('span');
      perfect.className = 'stats-no-mistakes';
      perfect.textContent = session.status === 'completed' ? 'No mistakes' : 'No mistakes yet';
      reviewCell.appendChild(perfect);
    }

    row.append(categoryCell, dateCell, progressCell, scoreCell, reviewCell);
    body.appendChild(row);
  });
  table.append(header, body);
  tableWrap.appendChild(table);
  list.appendChild(tableWrap);
}

function renderActiveHistoryView() {
  const view = visibleScreen();
  if (view === 'mistakes') renderMistakesView();
  else if (view === 'needs-practice') renderNeedsPracticeView();
  else if (view === 'stats') renderStatsView();
}

let historyReturnScreen = 'test';

function openHistoryView(view, { pushRoute = true, updateReturn = true } = {}) {
  if (!$(`${view}-screen`)) return;
  const previous = visibleScreen();
  if (updateReturn && ['test', 'result', 'settings'].includes(previous)) historyReturnScreen = previous;
  stopQuestionTimer(true);
  showScreen(view);
  if (pushRoute) writeScreenRoute(view);
  renderActiveHistoryView();
  if (authState.userId || window.ABRSM_HISTORY_USER_ID) {
    if (view === 'stats') $('stats-sync-status').textContent = 'Syncing your test history…';
    void refreshPracticeHistory().then((result) => {
      if (visibleScreen() !== view) return;
      renderActiveHistoryView();
      if (view === 'stats' && !result.synced.synced && !authState.storageIssue) {
        $('stats-sync-status').textContent = result.synced.status === 401
          ? 'Saved on this device. Sign in again to sync your account.'
          : 'Saved on this device. Sync will retry when a connection is available.';
      }
    });
  }
}

function closeHistoryView() {
  returnToScreen(historyReturnScreen);
}

function createCategoryPractice(category) {
  const group = recentWrongQuestionGroups().find((candidate) => candidate.category === category);
  const questions = group?.questions || [];
  if (!questions.length) return;
  if (state.sessionId && !state.sessionCompleted) completePracticeSession('abandoned');
  state.category = questions[0].category || state.category;
  state.test = questions;
  state.practiceType = 'mistakes';
  state.practiceFocusSkills = [];
  state.practiceTargetMisconception = null;
  state.practiceTargetMisconceptionId = null;
  setActiveCategory(state.category);
  startPracticeSession(questions.length, { practiceType: 'mistakes' });
  state.current = 0;
  state.score = 0;
  state.selected = null;
  state.locked = false;
  writeScreenRoute('test', { replace: true });
  showScreen('test');
  renderQuestion();
}

function createAdaptivePractice() {
  const rankedSkills = rankSkillPerformance(practiceHistory)
    .filter((skill) => skill.score < 0.999 && skill.recentWrongCount > 0)
    .slice(0, 8);
  if (!rankedSkills.length) return;
  const categories = new Set(rankedSkills.map((skill) => skill.category));
  const generationGrade = Math.max(state.grade, ...rankedSkills.map((skill) => skill.grade || 1));
  const generationCount = Math.max(80, state.questionCount * 16);
  const freshQuestions = [...categories].flatMap((category) => {
    const generator = categoryGenerators[category];
    return generator ? generator(generationCount, generationGrade) : [];
  });
  const attemptedQuestionIds = new Set(practiceHistory.attempts.flatMap((attempt) => [attempt.questionId, practiceQuestionIdentity(attempt)]));
  const missedQuestions = recentMistakeAttempts(practiceHistory).map((attempt) => ({
    ...questionFromHistoryAttempt(attempt),
    questionId: attempt.questionId,
    skillId: attempt.skillId,
    attemptedAt: attempt.attemptedAt,
    userAnswer: null,
  })).filter(isReplayableQuestion);
  const questions = buildAdaptiveQuestionSet({
    rankedSkills,
    freshQuestions: freshQuestions.filter((question) => !attemptedQuestionIds.has(practiceQuestionIdentity(question))),
    missedQuestions,
    attemptedQuestionIds,
    questionCount: state.questionCount,
  });
  if (!questions.length) return;
  if (state.sessionId && !state.sessionCompleted) completePracticeSession('abandoned');
  state.test = questions;
  state.practiceType = 'adaptive';
  state.practiceTargetMisconception = null;
  state.practiceTargetMisconceptionId = null;
  const selectedSkillIds = new Set(questions.map((question) => question.skillId));
  state.practiceFocusSkills = rankedSkills.filter((skill) => selectedSkillIds.has(skill.skillId));
  startPracticeSession(questions.length, {
    category: 'adaptive-practice',
    practiceType: 'adaptive',
    focusSkills: state.practiceFocusSkills.map((skill) => skill.skillId),
  });
  state.current = 0;
  state.score = 0;
  state.selected = null;
  state.locked = false;
  writeScreenRoute('test', { replace: true });
  showScreen('test');
  renderQuestion();
}

function createMisconceptionPractice(category, questionForm, misconceptionId) {
  const pattern = recurringMisconceptionPatterns().find((candidate) => (
    candidate.category === category && candidate.questionForm === questionForm && candidate.id === misconceptionId
  ));
  if (!pattern) return false;
  const generator = categoryGenerators[pattern.category];
  if (!generator) return false;
  const rankedSkills = rankSkillPerformance(practiceHistory);
  const relatedSkills = rankedSkills.filter((skill) => pattern.skillIds.includes(skill.skillId));
  const grade = Math.max(state.grade, ...relatedSkills.map((skill) => skill.grade || 1));
  const freshQuestions = generator(Math.max(100, state.questionCount * 20), grade);
  const attemptedIds = new Set(practiceHistory.attempts.flatMap((attempt) => [attempt.questionId, practiceQuestionIdentity(attempt)]).filter(Boolean));
  const freshForPattern = freshQuestions.filter((question) => question.questionId
    && !attemptedIds.has(question.questionId)
    && !attemptedIds.has(practiceQuestionIdentity(question))
    && questionMatchesMisconception(question, pattern));
  const sameQuestionType = freshQuestions.filter((question) => question.questionId
    && !attemptedIds.has(question.questionId)
    && !attemptedIds.has(practiceQuestionIdentity(question))
    && question.category === pattern.category
    && question.questionForm === pattern.questionForm);
  const selected = new Map();
  [...freshForPattern, ...sameQuestionType].forEach((question) => {
    if (selected.size < state.questionCount && !selected.has(question.questionId)) selected.set(question.questionId, question);
  });
  const questions = [...selected.values()].map((question) => ({
    ...question,
    practiceMisconceptionId: questionMatchesMisconception(question, pattern) ? pattern.id : null,
  }));
  if (!questions.length) {
    const message = 'There are no fresh questions of this type at the current grade. Try adaptive practice for a broader review.';
    ['needs-practice-status', 'stats-misconceptions-status'].forEach((id) => {
      const status = $(id);
      if (status) status.textContent = message;
    });
    return false;
  }
  if (state.sessionId && !state.sessionCompleted) completePracticeSession('abandoned');
  state.category = pattern.category;
  state.test = questions;
  state.practiceType = 'misconception';
  state.practiceTargetMisconception = pattern.label;
  state.practiceTargetMisconceptionId = pattern.id;
  const focusIds = new Set(questions.map((question) => question.skillId).filter(Boolean));
  state.practiceFocusSkills = rankedSkills.filter((skill) => focusIds.has(skill.skillId));
  setActiveCategory(pattern.category);
  startPracticeSession(questions.length, {
    category: 'adaptive-practice',
    practiceType: 'misconception',
    focusSkills: [...focusIds],
  });
  state.current = 0;
  state.score = 0;
  state.selected = null;
  state.locked = false;
  writeScreenRoute('test', { replace: true });
  showScreen('test');
  renderQuestion();
  return true;
}

function renderTonicTriadAnswers(item) {
  const answers = $('answers');
  const builder = document.createElement('div');
  builder.className = 'tonic-triad-builder';
  const preview = document.createElement('div');
  preview.className = 'key-signature-preview triad-staff-preview';
  preview.setAttribute('role', 'group');
  preview.setAttribute('aria-label', 'Interactive staff for building a tonic triad');
  const zoneLabels = document.createElement('div');
  zoneLabels.className = 'triad-zone-labels';
  const signatureZoneLabel = document.createElement('div');
  signatureZoneLabel.className = 'triad-zone-label triad-zone-label-signature';
  const signatureZoneTitle = document.createElement('strong');
  signatureZoneTitle.textContent = 'Key signature';
  const signatureZoneHelp = document.createElement('span');
  signatureZoneHelp.className = 'triad-zone-help';
  const noteZoneLabel = document.createElement('div');
  noteZoneLabel.className = 'triad-zone-label triad-zone-label-notes';
  const noteZoneTitle = document.createElement('strong');
  noteZoneTitle.textContent = 'Triad notes';
  const noteZoneHelp = document.createElement('span');
  noteZoneHelp.className = 'triad-zone-help';
  noteZoneHelp.textContent = 'Click the staff to add notes';
  signatureZoneLabel.append(signatureZoneTitle, signatureZoneHelp);
  noteZoneLabel.append(noteZoneTitle, noteZoneHelp);
  zoneLabels.append(signatureZoneLabel, noteZoneLabel);
  const signatureControls = document.createElement('div');
  signatureControls.className = 'triad-signature-controls';
  const instructions = document.createElement('p');
  instructions.className = 'triad-builder-instructions';
  instructions.textContent = item.triadMode === 'key-signature'
    ? 'Choose sharps or flats, then click positions in the left zone in the correct order. Use the right zone to enter the three chord notes with the root lowest.'
    : 'Click a staff line, space, or position on either of the two ledger lines above or below to add a note. Place the root below the other two notes. Click a note to select it, then choose an accidental.';
  const noteTools = document.createElement('div');
  noteTools.className = 'triad-note-tools';
  const pitchEntry = document.createElement('div');
  pitchEntry.className = 'triad-pitch-entry';
  const pitchEntryLabel = document.createElement('label');
  pitchEntryLabel.className = 'triad-pitch-entry-label';
  pitchEntryLabel.textContent = 'Add a note by pitch';
  const pitchSelect = document.createElement('select');
  pitchSelect.className = 'triad-pitch-select';
  pitchSelect.setAttribute('aria-describedby', 'triad-note-status');
  const pitchPlaceholder = document.createElement('option');
  pitchPlaceholder.value = '';
  pitchPlaceholder.textContent = 'Choose a pitch';
  pitchSelect.appendChild(pitchPlaceholder);
  (TRIAD_STAFF_PITCHES[item.triad?.clef || 'treble'] || TRIAD_STAFF_PITCHES.treble)
    .slice().reverse().forEach((pitch) => {
      const option = document.createElement('option');
      option.value = `${pitch.letter}:${pitch.octave}`;
      option.textContent = `${pitch.letter}${pitch.octave}`;
      pitchSelect.appendChild(option);
    });
  pitchEntryLabel.appendChild(pitchSelect);
  const addPitchButton = document.createElement('button');
  addPitchButton.type = 'button';
  addPitchButton.className = 'triad-add-pitch';
  addPitchButton.textContent = 'Add note';
  addPitchButton.disabled = true;
  pitchEntry.append(pitchEntryLabel, addPitchButton);
  const accidentals = document.createElement('div');
  accidentals.className = 'triad-accidental-controls';
  const accidentalLabel = document.createElement('strong');
  accidentalLabel.className = 'triad-accidental-label';
  accidentalLabel.textContent = 'Accidental for selected note';
  const noteChips = document.createElement('div');
  noteChips.className = 'triad-note-chips';
  const noteChipsLabel = document.createElement('strong');
  noteChipsLabel.className = 'triad-note-chips-label';
  noteChipsLabel.textContent = 'Entered notes';
  const noteStatus = document.createElement('p');
  noteStatus.className = 'triad-note-status';
  noteStatus.id = 'triad-note-status';
  noteStatus.setAttribute('role', 'status');
  noteStatus.setAttribute('aria-live', 'polite');
  noteStatus.setAttribute('aria-atomic', 'true');
  const removeNote = document.createElement('button');
  removeNote.type = 'button';
  removeNote.className = 'triad-remove-note';
  removeNote.textContent = 'Remove selected note';
  const savedDraft = answerDraftFor(item, 'tonic-triad');
  const selectedSignatureNotes = Array.isArray(savedDraft?.selectedSignatureNotes) ? [...savedDraft.selectedSignatureNotes] : [];
  const selections = Array.isArray(savedDraft?.selections) ? savedDraft.selections.map((selection) => ({ ...selection })) : [];
  let signatureAccidental = savedDraft?.signatureAccidental ?? (item.triadMode === 'written-accidentals' ? 'none' : null);
  let activeNoteIndex = Number.isInteger(savedDraft?.activeNoteIndex) ? savedDraft.activeNoteIndex : null;

  const signatureReady = () => item.triadMode !== 'key-signature'
    || signatureAccidental === 'none'
    || (['sharp', 'flat'].includes(signatureAccidental) && selectedSignatureNotes.length > 0);
  const onStaffClick = (action) => {
    if (action.type === 'signature') {
      const existingIndex = selectedSignatureNotes.indexOf(action.letter);
      if (existingIndex >= 0) selectedSignatureNotes.splice(existingIndex, 1);
      else if (selectedSignatureNotes.length < 7) selectedSignatureNotes.push(action.letter);
      update();
      return;
    }
    if (action.type === 'select-note') {
      activeNoteIndex = action.index;
      update();
      return;
    }
    if (action.type === 'add-note' && selections.length < 7) {
      selections.push({ letter: action.letter, octave: action.octave, accidental: '' });
      activeNoteIndex = selections.length - 1;
      update();
    }
  };
  const currentNoteStatus = () => item.triadMode === 'key-signature' && !signatureAccidental
    ? 'Choose sharps, flats, or no key signature before entering notes.'
    : item.triadMode === 'key-signature' && signatureAccidental !== 'none'
      ? `Key signature: ${selectedSignatureNotes.length}/7 accidentals added in click order. Notes: ${selections.length}/7.`
      : `Notes: ${selections.length}/7${activeNoteIndex === null ? '. Click a note to select it.' : `. Note ${activeNoteIndex + 1} selected.`}`;
  const onStaffHover = (hover) => {
    if (!hover) {
      noteStatus.textContent = currentNoteStatus();
      return;
    }
    const { zone, pitch, action, index } = hover;
    if (zone === 'signature' && signatureAccidental && signatureAccidental !== 'none') {
      const symbol = signatureAccidental === 'sharp' ? '♯' : '♭';
      noteStatus.textContent = action === 'remove'
        ? `Click to remove ${pitch.letter}${symbol} from the key signature`
        : action === 'limit'
          ? 'Key signature is limited to 7 accidentals.'
          : `Will add ${pitch.letter}${symbol} to the key signature (at ${pitch.letter}${pitch.octave})`;
      return;
    }
    noteStatus.textContent = action === 'select'
      ? `Click to select note ${index + 1}`
      : action === 'limit'
        ? 'Triad is limited to 7 notes.'
        : `Will add ${pitch.letter}${pitch.octave} to the triad`;
  };
  const update = () => {
    renderNotation(preview, makeTriadPreviewNotation(
      item.triadMode,
      signatureAccidental,
      selectedSignatureNotes,
      selections,
      activeNoteIndex,
      item.triad?.clef || 'treble',
      onStaffClick,
      onStaffHover,
    ), 520);
    signatureControls.querySelectorAll('[data-signature-mode]').forEach((button) => {
      const active = button.dataset.signatureMode === signatureAccidental;
      button.classList.toggle('selected', active);
      button.setAttribute('aria-checked', String(active));
    });
    const signatureIsActive = item.triadMode === 'key-signature' && signatureAccidental && signatureAccidental !== 'none';
    signatureControls.hidden = item.triadMode !== 'key-signature';
    zoneLabels.hidden = item.triadMode !== 'key-signature';
    signatureZoneHelp.textContent = signatureAccidental === 'sharp'
      ? 'Click to add sharps in order'
      : signatureAccidental === 'flat'
        ? 'Click to add flats in order'
        : signatureAccidental === 'none'
          ? 'No accidentals selected'
          : 'Choose sharps or flats first';
    accidentalLabel.hidden = item.triadMode !== 'written-accidentals';
    accidentals.replaceChildren();
    if (item.triadMode === 'written-accidentals') {
      [['bb', '𝄫', 'Double flat'], ['b', '♭', 'Flat'], ['', '♮', 'Neutral'], ['#', '♯', 'Sharp'], ['##', '𝄪', 'Double sharp']].forEach(([value, symbol, label]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'key-mode-button triad-accidental-button';
        button.setAttribute('aria-label', label);
        button.title = label;
        button.textContent = `${symbol} ${label}`;
        button.classList.toggle('selected', selections[activeNoteIndex]?.accidental === value);
        button.disabled = activeNoteIndex === null;
        button.addEventListener('click', () => {
          if (selections[activeNoteIndex]) selections[activeNoteIndex].accidental = value;
          update();
        });
        accidentals.appendChild(button);
      });
    }
    const signature = item.triadMode === 'key-signature'
      ? signatureAccidental === 'none' ? 'none' : signatureAccidental ? keySignatureValue(signatureAccidental, selectedSignatureNotes) : null
      : 'none';
    state.selected = signatureReady() && selections.length >= 3
      ? serializeTriadSelection(signature, selections, item.triadMode === 'written-accidentals')
      : null;
    saveAnswerDraft(item, 'tonic-triad', { signatureAccidental, selectedSignatureNotes, selections, activeNoteIndex });
    $('next-button').disabled = !state.selected;
    $('next-button').textContent = state.selected
      ? (state.current === state.test.length - 1 ? 'Finish test' : 'Next question')
      : item.triadMode === 'key-signature' && !signatureReady() ? 'Build the key signature first' : `Add at least three notes`;

    addPitchButton.disabled = selections.length >= 7 || !signatureReady() || !pitchSelect.value;

    noteChips.replaceChildren();
    selections.forEach((selection, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'triad-note-chip';
      button.classList.toggle('selected', activeNoteIndex === index);
      button.setAttribute('aria-pressed', String(activeNoteIndex === index));
      button.setAttribute('aria-label', `Select note ${formatPitchName(`${selection.letter}${item.triadMode === 'written-accidentals' ? selection.accidental || '' : ''}`)} ${index + 1}`);
      button.textContent = `${index + 1}. ${formatPitchName(`${selection.letter}${item.triadMode === 'written-accidentals' ? selection.accidental || '' : ''}`)}`;
      button.addEventListener('click', () => { activeNoteIndex = index; update(); });
      noteChips.appendChild(button);
    });
    removeNote.disabled = activeNoteIndex === null;
    noteStatus.textContent = currentNoteStatus();
    noteTools.hidden = selections.length === 0;
  };

  if (item.triadMode === 'key-signature') {
    const modes = document.createElement('div');
    modes.className = 'key-signature-modes triad-signature-modes';
    modes.setAttribute('role', 'radiogroup');
    modes.setAttribute('aria-label', 'Key signature accidental type');
    const modesLabel = document.createElement('strong');
    modesLabel.className = 'triad-signature-modes-label';
    modesLabel.textContent = 'Key signature';
    signatureControls.appendChild(modesLabel);
    [['sharp', '♯ Sharps'], ['flat', '♭ Flats'], ['none', 'No key signature']].forEach(([type, label]) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'key-mode-button'; button.dataset.signatureMode = type; button.textContent = label;
      button.setAttribute('role', 'radio'); button.setAttribute('aria-checked', 'false');
      button.addEventListener('click', () => {
        signatureAccidental = type;
        selectedSignatureNotes.length = 0;
        update();
      });
      modes.appendChild(button);
    });
    signatureControls.appendChild(modes);
    enableRadioArrowNavigation(modes, { activateOnArrow: true });
  }
  pitchSelect.addEventListener('change', () => {
    addPitchButton.disabled = selections.length >= 7 || !signatureReady() || !pitchSelect.value;
  });
  addPitchButton.addEventListener('click', () => {
    const [letter, octaveValue] = pitchSelect.value.split(':');
    if (!letter || selections.length >= 7 || !signatureReady()) return;
    selections.push({ letter, octave: Number(octaveValue), accidental: '' });
    activeNoteIndex = selections.length - 1;
    pitchSelect.value = '';
    update();
    pitchSelect.focus();
  });
  removeNote.addEventListener('click', () => {
    if (activeNoteIndex === null) return;
    selections.splice(activeNoteIndex, 1);
    activeNoteIndex = selections.length ? Math.min(activeNoteIndex, selections.length - 1) : null;
    update();
  });
  noteTools.append(noteChipsLabel, noteChips, accidentalLabel, accidentals, removeNote);
  builder.append(signatureControls, zoneLabels, preview, instructions, pitchEntry, noteStatus, noteTools);
  answers.appendChild(builder);
  update();
}

function renderNumberedSelection(numbers, { label, submitLabel, limit, score }) {
  const builder = document.createElement('div');
  builder.className = 'accidental-selection-builder';
  const controls = document.createElement('div');
  controls.className = 'accidental-selection-controls';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', `Numbered ${label.toLowerCase()}s`);
  const item = state.test[state.current];
  const savedDraft = answerDraftFor(item, 'numbered-selection');
  const selected = new Set(Array.isArray(savedDraft) ? savedDraft.filter((number) => numbers.includes(number)) : []);
  const submit = $('next-button');
  submit.textContent = submitLabel;
  const buttons = new Map();
  const syncScore = () => {
    if (!score) return;
    updateRhythmPlayback();
    $('question-notation').querySelectorAll('text').forEach((marker) => {
      const match = /^▿(\d+)$/.exec(marker.textContent);
      if (match) marker.classList.toggle('barline-marked', selected.has(Number(match[1])));
    });
    $('question-notation').querySelectorAll('.placed-barline').forEach((line) => {
      line.classList.toggle('visible', selected.has(Number(line.dataset.gap)));
    });
  };
  numbers.forEach((number) => {
    const button = document.createElement('button');
    button.className = 'key-mode-button';
    button.type = 'button';
    button.textContent = number;
    button.setAttribute('aria-label', `${label} ${number}`);
    button.setAttribute('aria-pressed', String(selected.has(number)));
    button.classList.toggle('selected', selected.has(number));
    button.addEventListener('click', () => {
      if (state.locked) return;
      if (selected.has(number)) selected.delete(number);
      else if (selected.size < limit) selected.add(number);
      button.classList.toggle('selected', selected.has(number));
      button.setAttribute('aria-pressed', String(selected.has(number)));
      state.selected = selected.size ? JSON.stringify([...selected].sort((a, b) => a - b)) : null;
      saveAnswerDraft(item, 'numbered-selection', [...selected]);
      submit.disabled = !state.selected || (Number.isFinite(limit) && selected.size !== limit);
      syncScore();
    });
    buttons.set(number, button);
    controls.appendChild(button);
  });
  state.selected = selected.size ? JSON.stringify([...selected].sort((a, b) => a - b)) : null;
  submit.disabled = !state.selected || (Number.isFinite(limit) && selected.size !== limit);
  saveAnswerDraft(item, 'numbered-selection', [...selected]);
  if (score) {
    const attachGapTargets = (element) => {
      element.querySelectorAll('text').forEach((marker) => {
        const match = /^▿(\d+)$/.exec(marker.textContent);
        if (!match) return;
        const number = Number(match[1]);
        marker.classList.add('barline-gap');
        const svg = marker.closest('svg');
        const staff = svg?.querySelector('.abcjs-staff');
        const staffLines = [...(staff?.children || [])]
          .map((line) => line.getBBox())
          .filter((box) => box.width > 50 && box.height <= 2);
        const heads = [...(svg?.querySelectorAll('.abcjs-notehead') || [])]
          .map((head) => head.getBBox()).sort((a, b) => a.x - b.x);
        const bounds = marker.getBBox();
        const previous = heads.filter((head) => head.x + head.width <= bounds.x + 2).at(-1);
        const following = heads.find((head) => head.x > bounds.x);
        if (svg && staffLines.length === 5 && previous && following) {
          const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          const x = (previous.x + previous.width + following.x) / 2;
          const ys = staffLines.map((box) => box.y);
          line.setAttribute('x1', x);
          line.setAttribute('x2', x);
          line.setAttribute('y1', Math.min(...ys));
          line.setAttribute('y2', Math.max(...ys));
          line.setAttribute('class', 'placed-barline');
          line.dataset.gap = number;
          svg.appendChild(line);
          const target = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          const space = following.x - (previous.x + previous.width);
          const targetWidth = Math.max(8, Math.min(24, space));
          target.setAttribute('x', x - targetWidth / 2);
          target.setAttribute('y', Math.min(...ys) - 3);
          target.setAttribute('width', targetWidth);
          target.setAttribute('height', Math.max(...ys) - Math.min(...ys) + 6);
          target.setAttribute('class', 'barline-gap-hit');
          target.addEventListener('click', () => buttons.get(number)?.click());
          svg.appendChild(target);
        }
        // Give the small annotation a larger pointer target while retaining native buttons below.
        const hit = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        hit.setAttribute('x', bounds.x - 3);
        hit.setAttribute('y', bounds.y - 4);
        hit.setAttribute('width', bounds.width + 6);
        hit.setAttribute('height', bounds.height + 8);
        hit.setAttribute('class', 'barline-gap-hit');
        hit.addEventListener('click', () => buttons.get(number)?.click());
        marker.after(hit);
      });
      syncScore();
      if (state.locked && state.test[state.current]?.answerType === 'barline-placement') {
        showBarlineCorrection(state.test[state.current], state.selected);
      }
    };
    renderNotation($('question-notation'), { ...score, onRendered: attachGapTargets }, 520);
  }
  builder.appendChild(controls);
  $('answers').appendChild(builder);
}

function installRhythmPlayback(item) {
  const score = $('question-notation');
  const wrap = $('question-notation-wrap');
  const controls = document.createElement('div');
  controls.className = 'rhythm-playback-controls';
  controls.setAttribute('aria-label', 'Rhythm playback');
  const status = document.createElement('span');
  status.className = 'rhythm-playback-status';
  status.setAttribute('role', 'status');
  let activeButton = null;
  const clearHighlight = () => score.querySelectorAll('.rhythm-playing')
    .forEach((note) => note.classList.remove('rhythm-playing'));
  const stop = () => {
    rhythmPlayer.stop();
    clearHighlight();
    if (activeButton) {
      activeButton.textContent = activeButton.dataset.label;
      activeButton.setAttribute('aria-pressed', 'false');
    }
    activeButton = null;
  };
  stopRhythmPlayback = stop;
  const addButton = (parent, label, getGaps, useWrittenAccents = false) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'key-mode-button';
    button.dataset.label = label;
    button.textContent = label;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', async () => {
      if (activeButton === button) { stop(); status.textContent = ''; return; }
      stop();
      try {
        const events = rhythmAccents(rhythmEvents(item.notation.abc, window.ABCJS.parseOnly), getGaps(), useWrittenAccents);
        activeButton = button;
        button.textContent = '■ Stop';
        button.setAttribute('aria-pressed', 'true');
        status.textContent = 'Playing rhythm';
        await rhythmPlayer.play(events, (index) => {
          clearHighlight();
          score.querySelectorAll('.abcjs-note, .abcjs-rest')[index]?.classList.add('rhythm-playing');
        }, () => { stop(); status.textContent = 'Playback finished'; });
      } catch {
        stop();
        status.textContent = 'Audio playback is unavailable in this browser.';
      }
    });
    parent.appendChild(button);
    return button;
  };
  addButton(controls, '▶ Play rhythm', () => [], true);
  let mine;
  if (item.answerType === 'barline-placement') {
    mine = addButton(controls, '▶ Play my answer', () => {
      try { return JSON.parse(state.selected || '[]'); } catch { return []; }
    });
    mine.disabled = true;
  } else if (item.questionForm === 'rhythm-grouping') {
    const label = document.createElement('label');
    label.textContent = 'Preview grouping ';
    const select = document.createElement('select');
    select.className = 'rhythm-grouping-preview';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Choose…';
    select.appendChild(placeholder);
    item.options.forEach((option) => {
      const choice = document.createElement('option');
      choice.value = option;
      choice.textContent = option;
      select.appendChild(choice);
    });
    label.appendChild(select);
    controls.appendChild(label);
    mine = addButton(controls, '▶ Play my answer', () => {
      let count = 0;
      return (select.value.match(/\d+/g) || []).map(Number).slice(0, -1)
        .map((size) => (count += size));
    });
    mine.disabled = true;
    select.addEventListener('change', () => { stop(); mine.disabled = !select.value; });
  }
  controls.appendChild(status);
  wrap.after(controls);
  clearRhythmPlayback = () => {
    stop();
    controls.remove();
    document.querySelector('.rhythm-correct-playback')?.remove();
    clearRhythmPlayback = () => {};
    updateRhythmPlayback = () => {};
    stopRhythmPlayback = () => {};
  };
  updateRhythmPlayback = () => {
    if (mine && item.answerType === 'barline-placement') {
      try { mine.disabled = JSON.parse(state.selected || '[]').length !== 2; }
      catch { mine.disabled = true; }
    }
  };
  controls.__addCorrect = () => {
    const correctControls = document.createElement('div');
    correctControls.className = 'rhythm-playback-controls rhythm-correct-playback';
    addButton(correctControls, '▶ Play correct answer', () => {
      if (item.answerType === 'barline-placement') {
        try { return JSON.parse(item.correct); } catch { return []; }
      }
      const sizes = (String(item.correct).match(/\d+/g) || []).map(Number);
      let count = 0;
      return sizes.slice(0, -1).map((size) => (count += size));
    });
    $('practice-explanation').appendChild(correctControls);
  };
}

function showBarlineCorrection(item, answer) {
  const feedbackFor = barlineFeedback(answer, item.correct);
  $('question-notation').querySelectorAll('.placed-barline').forEach((line) => {
    const feedback = feedbackFor(Number(line.dataset.gap));
    line.classList.toggle('visible', feedback.visible);
    line.classList.toggle('barline-correct', feedback.correct);
    line.classList.toggle('barline-missed', feedback.missed);
    line.classList.toggle('barline-wrong', feedback.wrong);
  });
}

function renderChordFunctionAnswers(item) {
  const answers = $('answers');
  const builder = document.createElement('section');
  builder.className = 'chord-function-builder';
  const instructions = document.createElement('p');
  instructions.className = 'chord-function-instructions';
  instructions.textContent = 'Choose I, IV, or V for each chord. Use each label once.';
  const slots = document.createElement('div');
  slots.className = 'chord-function-slots';
  slots.setAttribute('role', 'group');
  slots.setAttribute('aria-label', 'Chord functions, from left to right');
  const status = document.createElement('p');
  status.className = 'chord-function-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');
  const romanLabels = ['I', 'IV', 'V'];
  const savedDraft = answerDraftFor(item, 'chord-function-labeling');
  const assignments = Array.isArray(savedDraft) && savedDraft.length === 3 ? [...savedDraft] : ['', '', ''];
  const selects = [];

  const update = (message = '') => {
    selects.forEach((select, index) => {
      select.value = assignments[index];
      [...select.options].forEach((option) => {
        option.disabled = Boolean(option.value && assignments.includes(option.value) && assignments[index] !== option.value);
      });
    });
    state.selected = assignments.every(Boolean) ? JSON.stringify(assignments) : null;
    saveAnswerDraft(item, 'chord-function-labeling', assignments);
    $('next-button').disabled = !state.selected;
    $('next-button').textContent = state.selected
      ? (state.current === state.test.length - 1 ? 'Finish test' : 'Submit labels')
      : `Label all ${assignments.filter(Boolean).length}/3 chords`;
    status.textContent = message || (state.selected
      ? 'All three chords labeled. Submit when ready.'
      : `Choose a function for ${3 - assignments.filter(Boolean).length} more chord${assignments.filter(Boolean).length === 2 ? '' : 's'}.`);
  };

  Array.from({ length: 3 }, (_, index) => index).forEach((index) => {
    const label = document.createElement('label');
    label.className = 'chord-function-slot';
    const title = document.createElement('span');
    title.textContent = `Chord ${index + 1}`;
    const select = document.createElement('select');
    select.className = 'chord-function-select';
    select.setAttribute('aria-label', `Function of chord ${index + 1}`);
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Choose…';
    select.appendChild(placeholder);
    romanLabels.forEach((roman) => {
      const option = document.createElement('option');
      option.value = roman;
      option.textContent = roman;
      select.appendChild(option);
    });
    select.addEventListener('change', () => {
      if (state.locked) return;
      const choice = select.value;
      const previousIndex = assignments.indexOf(choice);
      if (choice && previousIndex >= 0 && previousIndex !== index) assignments[previousIndex] = '';
      assignments[index] = choice;
      update(choice ? `Chord ${index + 1} set to ${choice}.` : `Chord ${index + 1} cleared.`);
    });
    selects.push(select);
    label.append(title, select);
    slots.appendChild(label);
  });

  builder.append(instructions, slots, status);
  answers.appendChild(builder);
  update();
}

function renderKeySignatureAnswers(item) {
  const answers = $('answers');
  const builder = document.createElement('div');
  builder.className = 'key-signature-builder';
  const preview = document.createElement('div');
  preview.className = 'key-signature-preview';
  preview.setAttribute('role', 'img');
  const modes = document.createElement('div');
  modes.className = 'key-signature-modes';
  modes.setAttribute('role', 'radiogroup');
  modes.setAttribute('aria-label', 'Accidental type');
  const notes = document.createElement('div');
  notes.className = 'key-signature-notes';
  notes.setAttribute('aria-label', 'Notes in the key signature');
  const savedDraft = answerDraftFor(item, 'key-signature');
  const selectedNotes = Array.isArray(savedDraft?.selectedNotes) ? [...savedDraft.selectedNotes] : [];
  let accidental = savedDraft?.accidental ?? null;

  const update = () => {
    renderKeySignaturePreview(preview, accidental, selectedNotes);
    modes.querySelectorAll('button').forEach((button) => {
      const active = button.dataset.accidental === accidental;
      button.classList.toggle('selected', active);
      button.setAttribute('aria-checked', String(active));
    });
    notes.replaceChildren();
    if (accidental && accidental !== 'none') {
      const symbol = accidental === 'sharp' ? '♯' : '♭';
      NOTE_LETTERS.forEach((note) => {
        const button = document.createElement('button');
        const active = selectedNotes.includes(note);
        button.type = 'button';
        button.className = 'key-note-button';
        button.textContent = `${note}${symbol}`;
        button.setAttribute('aria-pressed', String(active));
        button.classList.toggle('selected', active);
        button.addEventListener('click', () => {
          const selectedIndex = selectedNotes.indexOf(note);
          if (selectedIndex >= 0) selectedNotes.splice(selectedIndex, 1);
          else selectedNotes.push(note);
          update();
        });
        notes.appendChild(button);
      });
    }
    state.selected = accidental === 'none' || selectedNotes.length > 0 ? keySignatureValue(accidental, selectedNotes) : null;
    saveAnswerDraft(item, 'key-signature', { accidental, selectedNotes });
    $('next-button').disabled = !state.selected;
    $('next-button').textContent = state.selected ? (state.current === state.test.length - 1 ? 'Finish test' : 'Next question') : 'Build the key signature';
  };

  [['sharp', '♯ Sharps'], ['flat', '♭ Flats'], ['none', 'No accidentals']].forEach(([type, label]) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'key-mode-button';
    button.dataset.accidental = type; button.textContent = label;
    button.setAttribute('role', 'radio'); button.setAttribute('aria-checked', 'false');
    button.addEventListener('click', () => {
      accidental = type;
      selectedNotes.length = 0;
      update();
    });
    modes.appendChild(button);
  });
  enableRadioArrowNavigation(modes, { activateOnArrow: true });
  builder.append(preview, modes, notes);
  answers.appendChild(builder);
  update();
}

function renderRestValueAnswers(item) {
  const answers = $('answers');
  const builder = document.createElement('div');
  builder.className = 'rest-value-builder';
  const savedDraft = answerDraftFor(item, 'rest-identification');
  const selections = Array.from({ length: item.restCount }, (_, index) => {
    const selection = savedDraft?.[index];
    return selection && Number.isFinite(selection.units)
      ? { units: selection.units, dotted: Boolean(selection.dotted) }
      : null;
  });
  const update = () => {
    builder.querySelectorAll('.rest-duration-button').forEach((button) => {
      const index = Number(button.dataset.restIndex);
      button.classList.toggle('selected', selections[index]?.units === Number(button.dataset.units));
    });
    builder.querySelectorAll('.rest-dot-button').forEach((button) => {
      const index = Number(button.dataset.restIndex);
      button.classList.toggle('selected', Boolean(selections[index]?.dotted));
    });
    state.selected = selections.every(Boolean) ? JSON.stringify(selections) : null;
    saveAnswerDraft(item, 'rest-identification', selections);
    $('next-button').disabled = !state.selected;
    $('next-button').textContent = state.selected ? (state.current === state.test.length - 1 ? 'Finish test' : 'Next question') : 'Complete the rest values';
  };
  for (let index = 0; index < item.restCount; index += 1) {
    const group = document.createElement('section');
    group.className = 'rest-answer-group';
    group.innerHTML = `<h3>Rest ${index + 1}</h3>`;
    const controls = document.createElement('div');
    controls.className = 'rest-answer-controls';
    const durations = document.createElement('div');
    durations.className = 'rest-duration-options';
    REST_DURATIONS.forEach((duration) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'rest-duration-button';
      button.dataset.restIndex = String(index); button.dataset.units = String(duration.units);
      button.setAttribute('aria-label', `${duration.name} rest`);
      button.innerHTML = restIconMarkup(duration.name);
      button.addEventListener('click', () => { selections[index] = { units: duration.units, dotted: selections[index]?.dotted || false }; update(); });
      durations.appendChild(button);
    });
    const dot = document.createElement('button');
    dot.type = 'button'; dot.className = 'rest-dot-button';
    dot.dataset.restIndex = String(index); dot.setAttribute('aria-label', 'Toggle dotted rest');
    dot.innerHTML = '<span class="rest-dot-symbol">·</span>';
    dot.addEventListener('click', () => { if (selections[index]) selections[index].dotted = !selections[index].dotted; update(); });
    controls.append(durations, dot);
    group.appendChild(controls);
    builder.appendChild(group);
  }
  answers.appendChild(builder);
  update();
}

function chooseAnswer(button, answer) {
  if (state.locked) return;
  state.selected = answer;
  submitAnswer();
}

function enableRadioArrowNavigation(group, { activateOnArrow = false } = {}) {
  if (group.dataset.arrowNavigation === 'true') return;
  group.dataset.arrowNavigation = 'true';
  group.addEventListener('keydown', (event) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const radio = event.target.closest('[role="radio"]');
    if (!radio || radio.closest('[role="radiogroup"]') !== group) return;
    const radios = [...group.querySelectorAll('[role="radio"]')].filter((candidate) => !candidate.disabled);
    if (!radios.length) return;
    const current = radios.indexOf(radio);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? radios.length - 1
      : (current + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1) + radios.length) % radios.length;
    event.preventDefault();
    radios[next].focus();
    if (activateOnArrow) radios[next].click();
  });
}

function flashAnswerResult(correct, onComplete) {
  const card = document.querySelector('.question-card');
  if (!card) {
    onComplete();
    return;
  }
  const className = correct ? 'answer-flash-correct' : 'answer-flash-incorrect';
  card.classList.remove('answer-flash-correct', 'answer-flash-incorrect');
  card.classList.add(className);
  window.setTimeout(() => {
    card.classList.remove(className);
    onComplete();
  }, 180);
}

function showInlineWrongFeedback(item, selectedValue) {
  if (selectedValue === null || selectedValue === undefined) return false;
  const explanation = buildWrongAnswerExplanation(item, selectedValue);
  const selectedOption = [...$('answers').querySelectorAll('.answer-option')]
    .find((button) => button.dataset.answer === String(selectedValue));
  const target = selectedOption || $('answers').querySelector('.key-signature-builder, .tonic-triad-builder, .rest-value-builder, .chord-function-builder, .accidental-selection-builder');
  if (!target) return false;
  const note = document.createElement('span');
  note.className = 'answer-inline-explanation';
  note.setAttribute('role', 'status');
  note.textContent = explanation;
  target.appendChild(note);
  return true;
}

function showPracticeExplanation(item, correct, timedOut) {
  $('score-label').textContent = `${state.score} correct`;
  const title = $('practice-result-title');
  title.textContent = timedOut ? "Time's up" : correct ? 'Correct!' : 'Not quite';
  title.className = correct ? 'practice-result-good' : 'practice-result-bad';
  $('practice-correct-answer').textContent = formatHistoryAnswer(item, item.correct);
  $('practice-result-announcement').textContent = timedOut
    ? `Time's up. Correct answer: ${formatHistoryAnswer(item, item.correct)}.`
    : correct ? 'Correct.' : `Not quite. Correct answer: ${formatHistoryAnswer(item, item.correct)}.`;
  const wrongFeedback = $('practice-wrong-feedback');
  const inlineFeedbackShown = !correct && !timedOut && showInlineWrongFeedback(item, state.selected);
  wrongFeedback.classList.toggle('hidden', correct || inlineFeedbackShown);
  $('practice-wrong-feedback-text').textContent = correct || inlineFeedbackShown ? '' : buildWrongAnswerExplanation(item, null);
  $('practice-explanation-text').textContent = item.explanation || '';
  document.querySelector('.rhythm-playback-controls')?.__addCorrect?.();
  if (item.answerType === 'barline-placement') {
    const legend = document.createElement('p');
    legend.className = 'barline-legend';
    legend.textContent = 'Green = correct placement. Dashed green = missing barline. Red = misplaced barline.';
    $('practice-explanation-text').parentElement.after(legend);
  }
  if (item.solutionNotation) {
    const solution = document.createElement('div');
    solution.className = 'review-notation barline-solution';
    solution.setAttribute('role', 'img');
    $('practice-explanation-text').parentElement.after(solution);
    $('practice-explanation').classList.remove('hidden');
    renderNotation(solution, item.solutionNotation, 520);
  }
  $('practice-next-button').textContent = state.current === state.test.length - 1 ? 'See results' : 'Next question';
  const explanationPanel = $('practice-explanation');
  explanationPanel.classList.remove('hidden');
  $('next-button').classList.add('hidden');
  $('next-button').disabled = true;
  $('answers').querySelectorAll('button, select, input').forEach((control) => {
    control.disabled = true;
    if (!control.classList.contains('answer-option')) return;
    const isCorrect = control.dataset.answer === String(item.correct);
    control.classList.toggle('correct', isCorrect);
    control.classList.toggle('incorrect', !timedOut && control.dataset.answer === String(state.selected) && !correct);
  });
  explanationPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  $('practice-next-button').focus({ preventScroll: true });
}

function advanceQuestion() {
  if (state.current === state.test.length - 1) {
    renderResults();
    return;
  }
  state.current += 1;
  renderQuestion();
}

function submitAnswer(timedOut = false) {
  if (state.locked) return;
  stopRhythmPlayback();
  stopPerformancePlayback();
  stopListeningPlayback();
  stopQuestionTimer();
  const item = state.test[state.current];
  item.userAnswer = state.selected;
  item.timedOut = Boolean(timedOut);
  state.locked = true;
  const correct = item.answerType === 'tonic-triad'
    ? isCorrectTriadAnswer(state.selected, item.correct)
    : state.selected === item.correct;
  if (correct) state.score += 1;
  recordPracticeAttempt(item, correct, timedOut);
  persistActiveQuizSnapshot();
  $('answer-announcement').textContent = state.practiceMode ? '' : timedOut
    ? `Time's up. Correct answer: ${formatHistoryAnswer(item, item.correct)}.`
    : correct ? 'Correct.' : `Not quite. Correct answer: ${formatHistoryAnswer(item, item.correct)}.`;
  if (item.answerType === 'barline-placement') showBarlineCorrection(item, state.selected);
  if (state.practiceMode) {
    showPracticeExplanation(item, correct, timedOut);
    return;
  }
  flashAnswerResult(correct, () => {
    advanceQuestion();
  });
}

function nextQuestion() {
  submitAnswer();
}

function continueAfterExplanation() {
  if (!state.locked) return;
  advanceQuestion();
}

function renderTargetedPracticeSummary() {
  const panel = $('targeted-practice-summary');
  if (!panel) return;
  panel.classList.add('hidden');
  if (state.practiceType !== 'misconception' || !state.practiceTargetMisconceptionId) return;

  const snapshotOf = (attempt) => {
    if (attempt.questionSnapshot && typeof attempt.questionSnapshot === 'object') return attempt.questionSnapshot;
    try { return JSON.parse(attempt.questionSnapshot || '{}'); } catch (error) { return {}; }
  };
  const targetId = state.practiceTargetMisconceptionId;
  const targetForm = state.test.find((question) => question.practiceMisconceptionId === targetId)?.questionForm;
  const matchingAttempts = practiceHistory.attempts.filter((attempt) => {
    const snapshot = snapshotOf(attempt);
    return snapshot.practiceMisconceptionId === targetId
      && (attempt.category || snapshot.category) === state.category
      && (snapshot.questionForm || attempt.questionForm) === targetForm;
  }).sort((left, right) => recordTimestamp(left, ['attemptedAt']) - recordTimestamp(right, ['attemptedAt']));
  const currentAttempts = matchingAttempts.filter((attempt) => attempt.sessionId === state.sessionId);
  let correctStreak = 0;
  matchingAttempts.forEach((attempt) => { correctStreak = attempt.wasCorrect ? correctStreak + 1 : 0; });
  const mastered = currentAttempts.length > 0 && correctStreak >= 3;
  $('targeted-practice-title').textContent = state.practiceTargetMisconception;
  $('targeted-practice-progress-copy').textContent = currentAttempts.length
    ? mastered
      ? `You answered ${currentAttempts.filter((attempt) => attempt.wasCorrect).length} of ${currentAttempts.length} targeted fresh questions correctly, and reached three correct in a row. This pattern is cleared for now.`
      : `You answered ${currentAttempts.filter((attempt) => attempt.wasCorrect).length} of ${currentAttempts.length} targeted fresh questions correctly. Current streak: ${correctStreak} of 3 needed to clear this pattern.`
    : 'We had fresh questions of this type, but none matched this exact mistake pattern closely enough to count toward mastery. The next practice set will try again.';
  const progress = Math.min(3, correctStreak);
  $('targeted-practice-progress-fill').style.width = `${(progress / 3) * 100}%`;
  $('targeted-practice-progress').setAttribute('aria-valuenow', String(progress));
  $('targeted-practice-plan-button').classList.toggle('hidden', mastered);
  panel.classList.remove('hidden');
}

function renderResults() {
  stopQuestionTimer();
  completePracticeSession('completed');
  showScreen('result');
  const wrong = state.test.filter((item) => item.userAnswer !== item.correct);
  $('result-title').textContent = `${state.score} / ${state.test.length}`;
  $('result-summary').textContent = wrong.length === 0 ? 'Perfect score — every answer was correct.' : `${wrong.length} question${wrong.length === 1 ? '' : 's'} to review.`;
  $('result-announcement').textContent = wrong.length === 0
    ? `Test complete. Perfect score: ${state.score} of ${state.test.length} correct.`
    : `Test complete. ${state.score} of ${state.test.length} correct. ${wrong.length} question${wrong.length === 1 ? '' : 's'} to review.`;
  renderTargetedPracticeSummary();
  const review = $('review');
  review.innerHTML = '';
  if (wrong.length === 0) {
    const perfect = document.createElement('div');
    perfect.className = 'review-item correct-item';
    perfect.innerHTML = '<h3>Excellent work.</h3><p>Try another test to practise with a fresh mix of questions.</p>';
    review.appendChild(perfect);
    $('result-title').focus({ preventScroll: true });
    return;
  }
  wrong.forEach((item) => {
    const card = document.createElement('article');
    card.className = 'review-item';
    const label = item.grade
      ? `Grade ${item.grade} · ${categoryLabel(item.category)}`
      : categoryLabel(item.category);
    const heading = document.createElement('h3');
    heading.textContent = `${label} · ${item.question}`;
    card.appendChild(heading);
    review.appendChild(card);
    appendHistoryVisual(card, item);
    appendReviewedAnswer(card, item, 'Your answer', item.userAnswer);
    appendReviewedAnswer(card, item, 'Correct answer', item.correct);
    appendHistoryParagraph(card, 'Explanation', item.explanation).className = 'review-explanation';
    const wrongReason = document.createElement('p');
    wrongReason.className = 'review-wrong-explanation';
    const wrongLabel = document.createElement('strong');
    wrongLabel.textContent = item.userAnswer === null || item.userAnswer === undefined ? 'Review:' : `Why “${formatHistoryAnswer(item, item.userAnswer)}” is wrong:`;
    wrongReason.append(wrongLabel, document.createTextNode(` ${buildWrongAnswerExplanation(item, item.userAnswer)}`));
    card.appendChild(wrongReason);
  });
  $('result-title').focus({ preventScroll: true });
}

let appInitialized = false;

function initializeQuizApp() {
  document.querySelectorAll('[data-app-version]').forEach((element) => {
    element.textContent = APP_VERSION;
  });
  if (appInitialized || !$('test-screen')) return;
  appInitialized = true;
  const requestedInitialView = screenFromLocation();
  enableRadioArrowNavigation($('answers'));
  Object.assign(state, loadPreferences());
  applyTheme(state.theme);
  const systemTheme = window.matchMedia?.('(prefers-color-scheme: dark)');
  systemTheme?.addEventListener?.('change', () => {
    if (state.theme === 'system') {
      applyTheme('system');
      syncSettingsControls();
    }
  });
  configureAuthUI({ renderAuthState, setAuthMessage });
  const historyRestorePromise = initializeHistorySync();
  window.addEventListener('abrsm-history-changed', () => {
    renderActiveHistoryView();
    renderHistorySaveStatus();
  });

  let initialQuizReady = false;
  let pendingInitialCategory = null;
  const userMenu = $('user-menu');
  const userMenuButton = $('user-menu-button');
  const setUserMenuOpen = (open) => {
    userMenu?.classList.toggle('hidden', !open);
    userMenuButton?.setAttribute('aria-expanded', String(open));
  };
  userMenuButton?.addEventListener('click', () => {
    setUserMenuOpen(userMenu?.classList.contains('hidden'));
  });
  userMenu?.addEventListener('click', (event) => {
    if (event.target.closest('a, button')) setUserMenuOpen(false);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('.user-menu-wrap')) setUserMenuOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && userMenu && !userMenu.classList.contains('hidden')) {
      setUserMenuOpen(false);
      userMenuButton?.focus();
    }
  });
  const header = document.querySelector('.site-header');
  const categorySelector = document.querySelector('.category-selector');
  const categoryButtons = document.querySelector('.category-buttons');
  const updateCategoryOverflow = () => {
    if (!categorySelector || !categoryButtons) return;
    const hasMore = categoryButtons.scrollWidth > categoryButtons.clientWidth + 2
      && categoryButtons.scrollLeft + categoryButtons.clientWidth < categoryButtons.scrollWidth - 2;
    categorySelector.classList.toggle('has-more-categories', hasMore);
  };
  categoryButtons?.addEventListener('scroll', updateCategoryOverflow, { passive: true });
  window.addEventListener('resize', updateCategoryOverflow, { passive: true });
  if (categoryButtons && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(updateCategoryOverflow).observe(categoryButtons);
  }
  updateCategoryOverflow();
  const scrollPositions = new WeakMap();
  scrollPositions.set(document, Math.max(0, window.scrollY));
  let previousScrollDirection = 0;
  let scrollDirectionDistance = 0;
  let scrollFrame = 0;
  let pendingScrollTarget = document;
  const setHeaderHidden = (hidden) => header?.classList.toggle('header-hidden', hidden);
  const resetHeaderScrollDirection = () => {
    previousScrollDirection = 0;
    scrollDirectionDistance = 0;
  };
  header?.addEventListener('focusin', () => {
    resetHeaderScrollDirection();
    setHeaderHidden(false);
  });
  const handleHeaderScroll = (event) => {
    const rawTarget = event.target;
    const target = rawTarget instanceof Element && rawTarget !== document.documentElement && rawTarget !== document.body
      ? rawTarget
      : document;
    pendingScrollTarget = target;
    if (scrollFrame) return;
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = 0;
      const scrollTop = pendingScrollTarget === document
        ? window.scrollY
        : pendingScrollTarget instanceof HTMLElement
          ? pendingScrollTarget.scrollTop
          : 0;
      const currentY = Math.max(0, scrollTop);
      const previousY = scrollPositions.get(pendingScrollTarget) ?? 0;
      const delta = currentY - previousY;
      scrollPositions.set(pendingScrollTarget, currentY);
      const menuIsOpen = userMenu && !userMenu.classList.contains('hidden');
      const headerHasFocus = header?.contains(document.activeElement);
      if (currentY <= 72 || menuIsOpen || headerHasFocus) {
        resetHeaderScrollDirection();
        setHeaderHidden(false);
        return;
      }
      if (!delta) return;
      const direction = delta > 0 ? 1 : -1;
      scrollDirectionDistance = direction === previousScrollDirection
        ? scrollDirectionDistance + Math.abs(delta)
        : Math.abs(delta);
      previousScrollDirection = direction;
      if (scrollDirectionDistance >= 10) setHeaderHidden(direction > 0);
    });
  };
  document.addEventListener('scroll', handleHeaderScroll, { capture: true, passive: true });
  window.addEventListener('pagehide', () => {
    persistActiveQuizSnapshot();
    void flushPracticeHistorySync();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      stopQuestionTimer(true);
      persistActiveQuizSnapshot();
    } else if (visibleScreen() === 'test' && !state.locked && state.timerEnabled) {
      startQuestionTimer(true);
      persistActiveQuizSnapshot();
    }
  });

  $('settings-button')?.addEventListener('click', () => {
    if ($('settings-screen')?.classList.contains('hidden')) openSettings();
    else closeSettings();
  });
  $('settings-back-button')?.addEventListener('click', closeSettings);
  $('review-mistakes-button')?.addEventListener('click', () => openHistoryView('mistakes'));
  $('needs-practice-button')?.addEventListener('click', () => openHistoryView('needs-practice'));
  $('stats-button')?.addEventListener('click', () => openHistoryView('stats'));
  $('stats-back-button')?.addEventListener('click', closeHistoryView);
  $('mistakes-back-button')?.addEventListener('click', closeHistoryView);
  $('needs-practice-back-button')?.addEventListener('click', closeHistoryView);
  $('needs-practice-list')?.addEventListener('click', (event) => {
    if (event.target.closest('.misconception-practice-action')) {
      const button = event.target.closest('.misconception-practice-action');
      createMisconceptionPractice(button.dataset.misconceptionCategory, button.dataset.misconceptionForm, button.dataset.misconceptionId);
      return;
    }
    if (event.target.closest('.adaptive-practice-action')) {
      createAdaptivePractice();
      return;
    }
    const button = event.target.closest('.practice-category-action');
    if (button?.dataset.category) createCategoryPractice(button.dataset.category);
  });
  $('stats-screen')?.addEventListener('click', (event) => {
    const button = event.target.closest('.misconception-practice-action');
    if (button) createMisconceptionPractice(button.dataset.misconceptionCategory, button.dataset.misconceptionForm, button.dataset.misconceptionId);
  });
  $('targeted-practice-plan-button')?.addEventListener('click', () => openHistoryView('needs-practice'));
  $('next-button').addEventListener('click', nextQuestion);
  $('practice-next-button').addEventListener('click', continueAfterExplanation);
  document.querySelectorAll('.category-button').forEach((button) => {
    button.addEventListener('click', () => {
      if (!initialQuizReady) {
        pendingInitialCategory = button.dataset.category;
        return;
      }
      const activeSession = practiceHistory.sessions.find((session) => session.id === state.sessionId);
      const hasActiveQuiz = Boolean(state.sessionId && !state.sessionCompleted && activeSession?.status === 'in-progress');
      if (hasActiveQuiz) {
        const currentLabel = categoryLabel(state.category);
        const nextLabel = categoryLabel(button.dataset.category);
        const confirmed = window.confirm(`Your ${currentLabel} quiz is unfinished. Start a new ${nextLabel} quiz? The unfinished quiz will be saved as incomplete.`);
        if (!confirmed) return;
      }
      createTest(state.questionCount, button.dataset.category);
    });
  });
  document.querySelectorAll('.grade-dot').forEach((button) => {
    button.addEventListener('click', () => {
      settingsChanged = true;
      setActiveGrade(Number(button.dataset.grade));
    });
  });
  $('test-length').addEventListener('change', (event) => {
    state.questionCount = QUESTION_COUNT_OPTIONS.includes(Number(event.target.value))
      ? Number(event.target.value)
      : DEFAULT_QUESTION_COUNT;
    settingsChanged = true;
    savePreferences();
  });
  $('timer-enabled').addEventListener('change', (event) => {
    state.timerEnabled = event.target.checked;
    settingsChanged = true;
    syncSettingsControls();
    savePreferences();
  });
  $('timer-duration').addEventListener('input', (event) => {
    state.timePerQuestion = Math.min(60, Math.max(15, Number(event.target.value) || TIMER_SECONDS));
    $('timer-duration-value').textContent = `${state.timePerQuestion} seconds`;
    settingsChanged = true;
    savePreferences();
  });
  $('appearance-theme').addEventListener('change', (event) => {
    state.theme = ['system', 'light', 'dark'].includes(event.target.value) ? event.target.value : 'system';
    applyTheme(state.theme);
    syncSettingsControls();
    savePreferences();
  });
  $('menu-theme-toggle')?.addEventListener('click', () => {
    state.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(state.theme);
    syncSettingsControls();
    savePreferences();
  });
  $('practice-mode-toggle').addEventListener('click', () => {
    state.practiceMode = !state.practiceMode;
    settingsChanged = true;
    syncSettingsControls();
    savePreferences();
  });
  $('restart-button').addEventListener('click', () => createTest(state.questionCount, state.category));
  $('sign-out-button')?.addEventListener('click', signOutGoogle);
  syncSettingsControls();
  setActiveGrade(state.grade);
  const finishInitialNavigation = () => {
    initialQuizReady = true;
    if (pendingInitialCategory) {
      const savedSession = resumablePracticeSession();
      if (savedSession) restoreActiveQuiz(savedSession);
      state.category = pendingInitialCategory;
      createTest(state.questionCount, pendingInitialCategory);
    } else {
      const savedSession = resumablePracticeSession();
      if (!savedSession || !restoreActiveQuiz(savedSession)) createTest(state.questionCount, state.category);
    }
    writeScreenRoute(requestedInitialView, { replace: true, depth: 0 });
    if (requestedInitialView === 'settings') openSettings({ pushRoute: false });
    else if (requestedInitialView !== 'test') openHistoryView(requestedInitialView, { pushRoute: false });
  };
  const localSavedSession = resumablePracticeSession();
  if (localSavedSession && restoreActiveQuiz(localSavedSession)) {
    initialQuizReady = true;
    writeScreenRoute(requestedInitialView, { replace: true, depth: 0 });
    if (requestedInitialView === 'settings') openSettings({ pushRoute: false });
    else if (requestedInitialView !== 'test') openHistoryView(requestedInitialView, { pushRoute: false });
  } else {
    $('question-text').textContent = window.ABRSM_HISTORY_API_URL ? 'Checking for a saved quiz…' : '';
    // The local quiz should remain usable if the API is slow or offline. A late
    // history response still syncs records, but startup falls back to a new quiz.
    const startupFallback = new Promise((resolve) => window.setTimeout(resolve, 3500));
    Promise.race([Promise.resolve(historyRestorePromise), startupFallback])
      .then(finishInitialNavigation, finishInitialNavigation);
  }
  window.addEventListener('popstate', () => {
    const target = screenFromLocation();
    const previous = visibleScreen();
    if (target === 'settings') {
      if (previous !== 'settings') settingsReturnScreen = previous;
      openSettings({ pushRoute: false });
      return;
    }
    if (['mistakes', 'needs-practice', 'stats'].includes(target)) {
      openHistoryView(target, { pushRoute: false, updateReturn: !['settings'].includes(previous) });
      return;
    }
    showScreen('test');
    if (!state.locked) startQuestionTimer(true);
  });
  renderAuthState();
  void initializeGoogleSignIn();
}

export { initializeQuizApp };
