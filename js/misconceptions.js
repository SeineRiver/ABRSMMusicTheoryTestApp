const FALLBACK_PATTERNS = {
  'term-definition': ['term-confusion', 'Confusing similar term meanings'],
  'notation-sign': ['term-confusion', 'Confusing similar notation signs'],
  'named-interval': ['interval-spelling', 'Spelling intervals correctly'],
  'interval-identification': ['interval-number-quality', 'Separating interval number from quality'],
  'compound-interval-identification': ['compound-interval-size', 'Counting compound intervals'],
  'note-naming': ['staff-position', 'Reading staff position and accidentals'],
  'enharmonic-equivalence': ['enharmonic-spelling', 'Matching enharmonic spellings'],
  'instrument-transposition': ['instrument-transposition', 'Transposing for an instrument'],
  'clef-transposition': ['clef-register', 'Transposing between clefs'],
  'triad-builder': ['triad-construction', 'Building the triad in order'],
  'chord-function-labeling': ['chord-function', 'Matching chords to Roman numeral functions'],
  'triad-inversion': ['triad-bass-note', 'Identifying the bass note of a triad'],
  'cadence-identification': ['cadence-pattern', 'Recognizing cadence patterns'],
  'cadence-chord-choice': ['cadence-function', 'Choosing the chord for a cadence'],
  'time-signature-identification': ['time-signature-reading', 'Reading beats and beat units'],
  'time-signature-classification': ['meter-classification', 'Classifying simple, compound, and irregular meter'],
  'rhythm-value': ['rhythm-duration', 'Counting note and rest durations'],
  'rhythm-grouping': ['rhythm-grouping', 'Grouping beats from beams and accents'],
  'irregular-division': ['tuplet-count', 'Counting equal tuplet divisions'],
  'missing-rest': ['rest-completion', 'Balancing rests in a bar'],
  'key-signature-builder': ['key-signature-order', 'Entering key-signature accidentals in order'],
  'scale-identification': ['scale-pattern', 'Recognizing scale patterns and alterations'],
  'melody-key-identification': ['melody-tonic', 'Finding the tonic and mode from a melody'],
  'scale-degree': ['scale-degree', 'Finding a note’s scale degree'],
  'chromatic-scale': ['chromatic-sequence', 'Following every chromatic semitone'],
};

function parseSavedValue(value) {
  let parsed = value;
  for (let depth = 0; depth < 2 && typeof parsed === 'string' && /^\s*[\[{]/.test(parsed); depth += 1) {
    try { parsed = JSON.parse(parsed); } catch (error) { break; }
  }
  return parsed;
}

function parseQuestionSnapshot(value) {
  if (value && typeof value === 'object') return value;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch (error) { return {}; }
  }
  return {};
}

function attemptQuestionIdentity(attempt) {
  const question = parseQuestionSnapshot(attempt?.questionSnapshot);
  return JSON.stringify([
    attempt?.category || question.category || '',
    attempt?.questionForm || question.questionForm || '',
    question.question || attempt?.questionId || attempt?.id || '',
    question.image || '',
    question.notation || null,
    question.timeSignaturePrompt || null,
    question.timeSignature || null,
    question.triadMode || '',
    question.triadFunction || '',
    question.triad || null,
  ]);
}

function getQuestionPattern(item, selectedValue) {
  const form = item?.questionForm || 'other';
  const explanation = item?.optionExplanations?.[String(selectedValue)] || '';
  const selected = selectedValue;
  const correct = item?.correct;
  const make = (id, label) => ({ id, label, questionForm: form });

  if (form === 'named-interval' && typeof selected === 'string' && typeof correct === 'string') {
    const clean = (note) => note.replaceAll('𝄪', '##').replaceAll('𝄫', 'bb').replaceAll('♯', '#').replaceAll('♭', 'b');
    const chosenNote = clean(selected);
    const correctNote = clean(correct);
    return chosenNote[0] !== correctNote[0]
      ? make('interval-letter', 'Using the wrong letter for an interval')
      : make('interval-accidental', 'Applying the wrong interval accidental');
  }
  if (form === 'interval-identification' || form === 'compound-interval-identification') {
    if (/spans? a?\s*\d+(?:st|nd|rd|th)/i.test(explanation)) return make('interval-number', 'Counting the interval number');
    if (/semitones?/i.test(explanation)) return make('interval-quality', 'Counting interval semitones and quality');
  }
  if (form === 'note-naming' && typeof selected === 'string' && typeof correct === 'string') {
    const normalize = (note) => note.replaceAll('𝄪', '##').replaceAll('𝄫', 'bb').replaceAll('♯', '#').replaceAll('♭', 'b');
    return normalize(selected)[0] !== normalize(correct)[0]
      ? make('staff-step', 'Counting the wrong staff step')
      : make('key-accidental', 'Applying the key signature to a note');
  }
  if (form === 'time-signature-identification' && typeof selected === 'string' && typeof correct === 'string') {
    const chosen = selected.match(/^(\d+)\/(\d+)$/);
    const expected = correct.match(/^(\d+)\/(\d+)$/);
    if (chosen && expected) return chosen[1] !== expected[1]
      ? make('beat-group-count', 'Counting the beats or groups in a bar')
      : make('beat-unit', 'Reading the note value in the time signature');
  }
  if (form === 'time-signature-classification') {
    const kind = String(selected).split(' ')[0].toLowerCase();
    return make(`meter-${kind}`, `Classifying the meter as ${kind}`);
  }
  if (form === 'key-signature-builder') {
    const parseSignature = (value) => {
      if (!value || value === 'none') return { type: 'none', notes: [] };
      const [type, list = ''] = String(value).split(':');
      return { type, notes: list ? list.split(',') : [] };
    };
    const chosen = parseSignature(selected);
    const expected = parseSignature(correct);
    if (chosen.type !== expected.type) return make('signature-accidental-type', 'Choosing sharps or flats for the key');
    const commonLength = Math.min(chosen.notes.length, expected.notes.length);
    if (expected.notes.slice(0, commonLength).some((note, index) => chosen.notes[index] !== note)) return make('signature-order', 'Entering key-signature accidentals in order');
    if (chosen.notes.length !== expected.notes.length) return make('signature-count', 'Entering the right number of key-signature accidentals');
  }
  if (form === 'triad-builder') {
    const chosen = typeof selected === 'object' ? selected : null;
    const expected = typeof correct === 'object' ? correct : null;
    if (chosen && expected) {
      if (chosen.signature !== expected.signature) return make('triad-signature', 'Putting the accidentals in the key signature');
      const firstDifference = (expected.notes || []).findIndex((note, index) => note !== chosen.notes?.[index]);
      if (firstDifference >= 0) return make(`triad-${['root', 'third', 'fifth'][firstDifference] || 'note'}`, `Building the triad’s ${['root', 'third', 'fifth'][firstDifference] || 'note'} correctly`);
    }
  }
  if (form === 'missing-rest' || (form === 'rhythm-value' && Array.isArray(selected))) {
    const chosen = Array.isArray(selected) ? selected : null;
    const expected = Array.isArray(correct) ? correct : null;
    if (chosen && expected) {
      if (chosen.length !== expected.length) return make('rest-count', 'Filling every rest in the bar');
      return make('rest-duration', 'Matching each rest to its duration');
    }
  }
  if (form === 'triad-builder') return make('triad-construction', 'Building the triad in root, third, fifth order');
  if (form === 'missing-rest') return make('rest-duration', 'Matching each rest to its duration');
  if (form === 'clef-transposition') return make('clef-register', 'Moving notes to the right register in the new clef');
  if (form === 'scale-identification') {
    return /is the relative key/i.test(explanation)
      ? make('scale-relative-key', 'Distinguishing the relative key')
      : /is the parallel key/i.test(explanation)
        ? make('scale-parallel-key', 'Distinguishing the parallel key')
        : /raise|raised|semitone|step pattern/i.test(explanation)
        ? make('scale-alteration', 'Checking scale steps and altered degrees')
        : make('scale-pattern', 'Recognizing the scale pattern');
  }
  if (form === 'scale-degree') return make('scale-degree-position', 'Counting scale degrees from the tonic');

  const [fallbackId, fallbackLabel] = FALLBACK_PATTERNS[form] || ['other', 'Review this question type'];
  return make(fallbackId, fallbackLabel);
}

function misconceptionForAttempt(attempt) {
  if (attempt?.wasCorrect || attempt?.timedOut || attempt?.selectedAnswer === null || attempt?.selectedAnswer === undefined) return null;
  const question = parseQuestionSnapshot(attempt.questionSnapshot);
  const pattern = getQuestionPattern({ ...question, correct: parseSavedValue(attempt.correctAnswer) }, parseSavedValue(attempt.selectedAnswer));
  if (!pattern) return null;
  return {
    ...pattern,
    key: `${attempt.category || question.category || 'other'}::${pattern.questionForm}::${pattern.id}`,
    category: attempt.category || question.category || 'other',
    questionCount: 1,
    attempts: 1,
    sessions: new Set([attempt.sessionId].filter(Boolean)),
    latestAt: Date.parse(attempt.attemptedAt || '') || 0,
    skillIds: new Set([attempt.skillId].filter(Boolean)),
  };
}

function recentWrongAttempts(history, maxSessionsPerCategory = 10) {
  const attempts = (history?.attempts || []).slice()
    .sort((left, right) => (Date.parse(right.attemptedAt || '') || 0) - (Date.parse(left.attemptedAt || '') || 0));
  const sessionsByCategory = new Map();
  attempts.forEach((attempt) => {
    const category = attempt.category || 'other';
    if (!sessionsByCategory.has(category)) sessionsByCategory.set(category, new Map());
    if (!sessionsByCategory.get(category).has(attempt.sessionId)) {
      sessionsByCategory.get(category).set(attempt.sessionId, Date.parse(attempt.attemptedAt || '') || 0);
    }
  });
  const selectedSessions = new Set();
  sessionsByCategory.forEach((sessions, category) => {
    [...sessions.entries()].sort((left, right) => right[1] - left[1]).slice(0, maxSessionsPerCategory)
      .forEach(([sessionId]) => selectedSessions.add(`${category}::${sessionId}`));
  });
  const latestByQuestion = new Map();
  attempts.forEach((attempt) => {
    const category = attempt.category || 'other';
    if (!selectedSessions.has(`${category}::${attempt.sessionId}`)) return;
    const key = attemptQuestionIdentity(attempt);
    if (!latestByQuestion.has(key)) latestByQuestion.set(key, attempt);
  });
  return [...latestByQuestion.values()].filter((attempt) => !attempt.wasCorrect);
}

function misconceptionPatterns(history, { maxSessionsPerCategory = 10 } = {}) {
  const groups = new Map();
  recentWrongAttempts(history, maxSessionsPerCategory).forEach((attempt) => {
    const record = misconceptionForAttempt(attempt);
    if (!record) return;
    const group = groups.get(record.key) || record;
    if (groups.has(record.key)) {
      group.questionCount += 1;
      group.attempts += 1;
      if (attempt.sessionId) group.sessions.add(attempt.sessionId);
      if (attempt.skillId) group.skillIds.add(attempt.skillId);
      group.latestAt = Math.max(group.latestAt, record.latestAt);
    }
    groups.set(record.key, group);
  });
  return [...groups.values()].map((group) => {
    const focusedAttempts = (history?.attempts || []).filter((attempt) => {
      const question = parseQuestionSnapshot(attempt.questionSnapshot);
      return question.practiceMisconceptionId === group.id
        && (attempt.category || question.category || 'other') === group.category
        && (question.questionForm || attempt.questionForm || 'other') === group.questionForm;
    }).sort((left, right) => (Date.parse(left.attemptedAt || '') || 0) - (Date.parse(right.attemptedAt || '') || 0));
    const latestThree = focusedAttempts.slice(-3);
    const masteredAt = latestThree.length === 3 && latestThree.every((attempt) => attempt.wasCorrect)
      ? Date.parse(latestThree.at(-1).attemptedAt || '') || 0
      : 0;
    return {
      ...group,
      sessionCount: group.sessions.size,
      skillCount: group.skillIds.size,
      focusedAttemptCount: focusedAttempts.length,
      focusedCorrectCount: focusedAttempts.filter((attempt) => attempt.wasCorrect).length,
      mastered: masteredAt > group.latestAt,
      sessions: undefined,
      skillIds: [...group.skillIds],
    };
  }).sort((left, right) => Number(left.mastered) - Number(right.mastered)
    || right.questionCount - left.questionCount || right.latestAt - left.latestAt || left.label.localeCompare(right.label));
}

function questionMatchesMisconception(question, pattern) {
  if (!question || question.questionForm !== pattern.questionForm || question.category !== pattern.category) return false;
  const options = question.options || [];
  if (!options.length) return true;
  return options.some((option) => String(option) !== String(question.correct)
    && getQuestionPattern(question, option).id === pattern.id);
}

export { getQuestionPattern, misconceptionForAttempt, misconceptionPatterns, questionMatchesMisconception };
