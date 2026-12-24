// The app keeps the syllabus data separate from question generation so that
// later Grade 4/5 content can be added without changing existing generators.
import { ornamentQuestions } from './ornament-questions.js';
import { barlinePlacementQuestions } from './barline-placement.js';
import { accidentalSelectionQuestions } from './accidental-selection.js';
import { musicInContextSets } from './music-in-context.js?v=2.8.18';
import { BANK, buildExplanation, ensureQuestionMetadata, isTermDistractor, stableQuestionSnapshot } from './question-bank.js';
import {
  INTERVAL_DIATONIC_STEPS,
  NOTE_LETTERS,
  SAFE_ROOT_OCTAVES,
  createAbcScore,
  makeIntervalNotation,
  makeIntervalOptionNotation,
  noteToAbc,
  randomNotationPitch,
} from './notation.js';

const CURRICULUM = Object.freeze({
  keyGrades: Object.freeze({
    'C major': 1, 'G major': 1, 'D major': 1, 'F major': 1,
    'A major': 2, 'B♭ major': 2, 'E♭ major': 2,
    'A minor': 2, 'E minor': 2, 'D minor': 2,
    'E major': 3, 'A♭ major': 3,
    'B minor': 3, 'F♯ minor': 3, 'C♯ minor': 3, 'G minor': 3, 'C minor': 3, 'F minor': 3,
    'B major': 4, 'G♯ minor': 4, 'D♭ major': 4, 'B♭ minor': 4,
    'F♯ major': 5, 'D♯ minor': 5, 'G♭ major': 5, 'E♭ minor': 5,
  }),
  timeSignatureGrades: Object.freeze({
    '2/4': 1, '3/4': 1, '4/4': 1,
    '2/2': 2, '3/2': 2, '4/2': 2, '3/8': 2,
    '6/8': 3, '9/8': 3, '12/8': 3,
    '6/4': 4, '9/4': 4, '12/4': 4,
    '5/4': 5, '7/4': 5, '5/8': 5, '7/8': 5,
  }),
  questionFormGrades: Object.freeze({
    namedInterval: 3,
    intervalRecognition: 3,
    timeSignatureClassification: 4,
    altoClef: 4,
    enharmonic: 4,
    scaleDegree: 4,
    chromaticScale: 4,
    melodyKeyIdentification: 1,
    functionalTriad: 4,
    tenorClef: 5,
    instrumentTransposition: 5,
    compoundInterval: 5,
    triadInversion: 5,
    chordFunctionLabeling: 5,
    cadence: 5,
    irregularRhythm: 5,
  }),
  categoryMinimumGrades: Object.freeze({
    terms: 1,
    intervals: 1,
    pitches: 1,
    'tonic-triads': 1,
    'time-signatures': 1,
    'key-signatures': 1,
    'music-in-context': 1,
  }),
});
const TIME_SIGNATURES = [
  { top: 2, bottom: 4 }, { top: 3, bottom: 4 }, { top: 4, bottom: 4 },
  { top: 2, bottom: 2 }, { top: 3, bottom: 2 }, { top: 4, bottom: 2 },
  { top: 3, bottom: 8 }, { top: 6, bottom: 8 }, { top: 9, bottom: 8 }, { top: 12, bottom: 8 },
  { top: 6, bottom: 4 }, { top: 9, bottom: 4 }, { top: 12, bottom: 4 },
  { top: 5, bottom: 4 }, { top: 7, bottom: 4 }, { top: 5, bottom: 8 }, { top: 7, bottom: 8 },
].map((signature) => {
  const label = `${signature.top}/${signature.bottom}`;
  return Object.freeze({ ...signature, label, grade: CURRICULUM.timeSignatureGrades[label] });
});
const TIME_SIGNATURE_CLASSES = ['Simple duple', 'Simple triple', 'Simple quadruple', 'Compound duple', 'Compound triple', 'Compound quadruple', 'Irregular quintuple', 'Irregular septuple'];
const CONFUSING_TIME_SIGNATURES = new Map([
  ['4/4', '2/2'], ['2/2', '4/4'],
  ['3/4', '6/8'], ['6/8', '3/4'],
]);
const KEY_SIGNATURE_ORDERS = {
  sharp: ['F', 'C', 'G', 'D', 'A', 'E', 'B'],
  flat: ['B', 'E', 'A', 'D', 'G', 'C', 'F'],
};
const KEY_SIGNATURES = [
  ['C major', 'A minor', 'none', []],
  ['G major', 'E minor', 'sharp', ['F']],
  ['D major', 'B minor', 'sharp', ['F', 'C']],
  ['A major', 'F♯ minor', 'sharp', ['F', 'C', 'G']],
  ['E major', 'C♯ minor', 'sharp', ['F', 'C', 'G', 'D']],
  ['B major', 'G♯ minor', 'sharp', ['F', 'C', 'G', 'D', 'A']],
  ['F major', 'D minor', 'flat', ['B']],
  ['B♭ major', 'G minor', 'flat', ['B', 'E']],
  ['E♭ major', 'C minor', 'flat', ['B', 'E', 'A']],
  ['A♭ major', 'F minor', 'flat', ['B', 'E', 'A', 'D']],
  ['D♭ major', 'B♭ minor', 'flat', ['B', 'E', 'A', 'D', 'G']],
  ['F♯ major', 'D♯ minor', 'sharp', ['F', 'C', 'G', 'D', 'A', 'E']],
  ['G♭ major', 'E♭ minor', 'flat', ['B', 'E', 'A', 'D', 'G', 'C']],
].flatMap(([major, minor, accidental, notes]) => [
  { key: major, accidental, notes, grade: CURRICULUM.keyGrades[major] }, { key: minor, accidental, notes, grade: CURRICULUM.keyGrades[minor] },
]);
const SCALE_TEMPLATES = [
  { major: ['C major', 'C', ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C']], minor: ['A minor', 'Am', ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'A']] },
  { major: ['G major', 'G', ['G', 'A', 'B', 'C', 'D', 'E', 'F#', 'G']], minor: ['E minor', 'Em', ['E', 'F#', 'G', 'A', 'B', 'C', 'D', 'E']] },
  { major: ['D major', 'D', ['D', 'E', 'F#', 'G', 'A', 'B', 'C#', 'D']], minor: ['B minor', 'Bm', ['B', 'C#', 'D', 'E', 'F#', 'G', 'A', 'B']] },
  { major: ['A major', 'A', ['A', 'B', 'C#', 'D', 'E', 'F#', 'G#', 'A']], minor: ['F♯ minor', 'F#m', ['F#', 'G#', 'A', 'B', 'C#', 'D', 'E', 'F#']] },
  { major: ['E major', 'E', ['E', 'F#', 'G#', 'A', 'B', 'C#', 'D#', 'E']], minor: ['C♯ minor', 'C#m', ['C#', 'D#', 'E', 'F#', 'G#', 'A', 'B', 'C#']] },
  { major: ['B major', 'B', ['B', 'C#', 'D#', 'E', 'F#', 'G#', 'A#', 'B']], minor: ['G♯ minor', 'G#m', ['G#', 'A#', 'B', 'C#', 'D#', 'E', 'F#', 'G#']] },
  { major: ['F major', 'F', ['F', 'G', 'A', 'Bb', 'C', 'D', 'E', 'F']], minor: ['D minor', 'Dm', ['D', 'E', 'F', 'G', 'A', 'Bb', 'C', 'D']] },
  { major: ['B♭ major', 'Bb', ['Bb', 'C', 'D', 'Eb', 'F', 'G', 'A', 'Bb']], minor: ['G minor', 'Gm', ['G', 'A', 'Bb', 'C', 'D', 'Eb', 'F', 'G']] },
  { major: ['E♭ major', 'Eb', ['Eb', 'F', 'G', 'Ab', 'Bb', 'C', 'D', 'Eb']], minor: ['C minor', 'Cm', ['C', 'D', 'Eb', 'F', 'G', 'Ab', 'Bb', 'C']] },
  { major: ['A♭ major', 'Ab', ['Ab', 'Bb', 'C', 'Db', 'Eb', 'F', 'G', 'Ab']], minor: ['F minor', 'Fm', ['F', 'G', 'Ab', 'Bb', 'C', 'Db', 'Eb', 'F']] },
  { major: ['D♭ major', 'Db', ['Db', 'Eb', 'F', 'Gb', 'Ab', 'Bb', 'C', 'Db']], minor: ['B♭ minor', 'Bbm', ['Bb', 'C', 'Db', 'Eb', 'F', 'Gb', 'Ab', 'Bb']] },
  { major: ['F♯ major', 'F#', ['F#', 'G#', 'A#', 'B', 'C#', 'D#', 'E#', 'F#']], minor: ['D♯ minor', 'D#m', ['D#', 'E#', 'F#', 'G#', 'A#', 'B', 'C#', 'D#']] },
  { major: ['G♭ major', 'Gb', ['Gb', 'Ab', 'Bb', 'Cb', 'Db', 'Eb', 'F', 'Gb']], minor: ['E♭ minor', 'Ebm', ['Eb', 'F', 'Gb', 'Ab', 'Bb', 'Cb', 'Db', 'Eb']] },
];
const SCALE_QUESTIONS = SCALE_TEMPLATES.flatMap(({ major, minor }) => {
  const [majorName, majorKey, majorNotes] = major;
  const [minorName, minorKey, minorNotes] = minor;
  const minorTonic = minorName.replace(/ minor$/, '');
  return [
    { name: majorName, answer: majorName, equivalent: minorName, key: majorKey, notes: majorNotes, type: 'major', grade: CURRICULUM.keyGrades[majorName] },
    { name: `${minorTonic} harmonic minor`, answer: `${minorTonic} harmonic minor`, equivalent: majorName, key: minorKey, notes: minorNotes, type: 'harmonic-minor', grade: Math.max(2, CURRICULUM.keyGrades[minorName]) },
    { name: `${minorTonic} melodic minor`, answer: `${minorTonic} melodic minor`, equivalent: majorName, key: minorKey, notes: minorNotes, type: 'melodic-minor', grade: Math.max(3, CURRICULUM.keyGrades[minorName]) },
  ];
});
const RHYTHM_VALUES = [
  { units: 48, duration: '12' }, { units: 32, duration: '8' }, { units: 24, duration: '6' },
  { units: 16, duration: '4' }, { units: 12, duration: '3' }, { units: 8, duration: '2' },
  { units: 6, duration: '3/2' }, { units: 4, duration: '' }, { units: 2, duration: '/2', semiquaver: true },
];
// Each entry is a complete subdivision of one beat (or one compound beat),
// expressed in the same units as RHYTHM_VALUES. This keeps every generated bar
// rhythmically legal while favouring patterns that look like real music.
const RHYTHM_GROUP_TEMPLATES = {
  4: [[4], [2, 2]],
  8: [[8], [4, 4], [4, 2, 2]],
  12: [[12], [8, 4], [4, 8], [4, 4, 4]],
  16: [[16], [8, 8], [8, 4, 4], [4, 4, 4, 4]],
  24: [[24], [16, 8], [8, 16], [8, 8, 8]],
  32: [[32], [16, 16], [16, 8, 8], [8, 8, 8, 8]],
  48: [[48], [32, 16], [16, 16, 16]],
};
const RHYTHM_TRIPLET_RATE = 0.04;
const RHYTHM_GROUP_TRIPLETS = {
  4: 'semiquaver',
  8: 'quaver',
  16: 'crotchet',
};
const REST_DURATIONS = [
  { name: 'semibreve', units: 32, duration: '8' },
  { name: 'minim', units: 16, duration: '4' },
  { name: 'crotchet', units: 8, duration: '2' },
  { name: 'quaver', units: 4, duration: '' },
  { name: 'semiquaver', units: 2, duration: '/2' },
];

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeQuestion(grade, entry) {
  const { answer: correct } = entry;
  const distractorEntries = shuffle(BANK[grade].filter((item) => isTermDistractor(entry, item) && item.answer !== correct)
    .filter((item, index, items) => items.findIndex((candidate) => candidate.answer === item.answer) === index)).slice(0, 3);
  const distractors = distractorEntries.map((item) => item.answer);
  // Illustrated entries use a visual-focused prompt; shared notation may add
  // the specific marking so the learner can tell which symbol is being asked.
  // Text-only entries name the term because the definition is being recalled.
  const question = entry.displayQuestion || entry.question;
  const optionLabels = Object.fromEntries(distractorEntries.flatMap((distractor) => {
    const answer = String(distractor.answer).trim();
    const term = String(distractor.questionKey || distractor.question || '').replace(/\s+means:\s*$/i, '').trim();
    const qualifier = answer.toLowerCase() === 'not'
      ? 'not (a negation)'
      : answer.toLowerCase() === 'movement'
        ? 'movement or motion'
        : '';
    return qualifier ? [[answer, `${term}: ${qualifier}`]] : [];
  }));
  const optionExplanations = Object.fromEntries(distractorEntries.map((distractor) => [
    distractor.answer,
    `That definition belongs to “${distractor.questionKey || distractor.question}.” This question asks about “${entry.questionKey || entry.question},” which means ${correct}.`,
  ]));
  return { ...entry, questionKey: entry.question, question, questionForm: entry.image ? 'notation-sign' : 'term-definition', correct, options: shuffle([correct, ...distractors]), optionLabels, optionExplanations, userAnswer: null };
}

function randomFrom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function sameLetterDistractors(correct) {
  const letter = correct[0];
  const accidental = correct.slice(1);
  const variants = {
    '': ['b', '#'],
    b: ['', '#'],
    '#': ['', 'b'],
    bb: ['b', ''],
    '##': ['#', ''],
  };
  return variants[accidental].map((suffix) => `${letter}${suffix}`);
}

function adjacentLetterDistractor(correct) {
  const index = NOTE_LETTERS.indexOf(correct[0]);
  const lower = NOTE_LETTERS[(index + NOTE_LETTERS.length - 1) % NOTE_LETTERS.length];
  const higher = NOTE_LETTERS[(index + 1) % NOTE_LETTERS.length];
  return randomFrom([lower, `${lower}#`, higher, `${higher}b`]);
}

const NATURAL_PITCH_CLASSES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function accidentalSemitones(note) {
  return [...note.slice(1)].reduce((total, accidental) => (
    total + (accidental === '#' || accidental === '♯' ? 1 : accidental === 'x' || accidental === '𝄪' ? 2 : -1)
  ), 0);
}

function spellIntervalAbove(root, interval) {
  const rootLetterIndex = NOTE_LETTERS.indexOf(root[0]);
  const rootOctaveOffset = Math.floor((rootLetterIndex + interval.steps) / NOTE_LETTERS.length);
  const upperLetter = NOTE_LETTERS[(rootLetterIndex + interval.steps) % NOTE_LETTERS.length];
  const rootPitch = NATURAL_PITCH_CLASSES[root[0]] + accidentalSemitones(root);
  const targetPitch = rootPitch + interval.semitones;
  const upperNaturalPitch = NATURAL_PITCH_CLASSES[upperLetter] + (rootOctaveOffset * 12);
  const alteration = targetPitch - upperNaturalPitch;
  if (alteration < -2 || alteration > 2) return null;
  return `${upperLetter}${alteration > 0 ? '#'.repeat(alteration) : 'b'.repeat(-alteration)}`;
}

function intervalRootCandidates() {
  const rootGrades = new Map();
  SCALE_TEMPLATES.forEach((template) => [template.major, template.minor].forEach(([scaleName, , notes]) => {
    const grade = CURRICULUM.keyGrades[scaleName] || CURRICULUM.questionFormGrades.namedInterval;
    notes.slice(0, -1).forEach((note) => rootGrades.set(note, Math.min(rootGrades.get(note) ?? Infinity, grade)));
  }));
  return [...rootGrades].map(([note, grade]) => ({ note, grade }));
}

function makeIntervalQuestion(root, interval, grade, context = null) {
  const correct = spellIntervalAbove(root, interval);
  if (!correct) return null;
  const distractors = [...new Set([...sameLetterDistractors(correct), adjacentLetterDistractor(correct)])]
    .filter((option) => option !== correct).slice(0, 3);
  const displayedCorrect = formatPitchName(correct);
  const displayedOptions = shuffle([correct, ...distractors].map(formatPitchName));
  const optionExplanations = Object.fromEntries(displayedOptions.filter((option) => option !== displayedCorrect).map((option) => {
    const chosenRaw = option.replaceAll('𝄪', '##').replaceAll('𝄫', 'bb').replaceAll('♯', '#').replaceAll('♭', 'b');
    const reason = chosenRaw[0] !== correct[0]
      ? `It has a ${chosenRaw[0]} letter, so it spans the wrong interval number; a ${interval.name} above ${formatPitchName(root)} must use ${correct[0]}.`
      : `It has the right letter for a ${interval.name}, but the accidental gives the wrong interval quality; the required spelling is ${displayedCorrect}.`;
    return [option, `${reason} Count ${interval.semitones} semitones from ${formatPitchName(root)} and check the letter steps.`];
  }));

  return {
    id: `interval-${root}-${interval.id}`,
    category: 'intervals',
    questionForm: 'named-interval',
    grade,
    question: context
      ? `In ${context.key}, what note forms a ${interval.name} above the note shown?`
      : `What is the ${interval.name} above the following note?`,
    answer: displayedCorrect,
    correct: displayedCorrect,
    options: displayedOptions,
    optionExplanations,
    explanation: `A ${interval.name.toLowerCase()} is ${interval.semitones} semitone${interval.semitones === 1 ? '' : 's'}. Count ${interval.semitones} semitone${interval.semitones === 1 ? '' : 's'} up from ${formatPitchName(root)}; the letter name is ${interval.number === 1 ? 'unchanged' : `${interval.steps} diatonic step${interval.steps === 1 ? '' : 's'}`}, so the correctly spelled answer is ${displayedCorrect}.`,
    image: null,
    notation: context ? makeIntervalNotation(root, context) : makeIntervalNotation(root),
    interval,
    userAnswer: null,
  };
}

function intervalStaff(root, upper, steps, grade) {
  const clefs = grade >= 5 ? ['treble', 'bass', 'alto', 'tenor'] : grade === 4 ? ['treble', 'bass', 'alto'] : ['treble', 'bass'];
  const bottomPositions = { treble: 30, bass: 18, alto: 24, tenor: 22 }; // E4, G2, F3, D3
  const limit = grade === 1 ? 2 : grade === 2 ? 4 : grade === 3 ? 6 : 8;
  const letter = NOTE_LETTERS.indexOf(root[0]);
  const choices = clefs.flatMap((clef) => [2, 3, 4, 5].flatMap((octave) => {
    const lower = octave * 7 + letter - bottomPositions[clef];
    return lower >= -limit && lower + steps <= 8 + limit ? [{ clef, octave }] : [];
  }));
  const { clef, octave } = randomFrom(choices);
  const upperOctave = octave + Math.floor((letter + steps) / 7);
  return { clef, octave, lowerNote: noteToAbc(root, octave), upperNote: noteToAbc(upper, upperOctave) };
}

const intervalOrdinal = (number) => ({ 1: 'unison', 2: '2nd', 3: '3rd' }[number] || `${number}th`);

function syllabusIntervalCandidates() {
  const intervals = window.ABRSM_INTERVALS;
  return SCALE_TEMPLATES.flatMap(({ major, minor }) => [
    { scale: major, form: 'major', minimum: 1 },
    { scale: minor, form: 'harmonic minor', minimum: 2 },
    { scale: minor, form: 'melodic minor', minimum: 3 },
    { scale: minor, form: 'natural minor', minimum: 3 },
  ].flatMap(({ scale: [name, , notes], form, minimum }) => {
    const key = form === 'major' ? name : name.replace('minor', form === 'natural minor' ? 'melodic minor (descending form)' : form);
    const scaleGrade = Math.max(minimum, CURRICULUM.keyGrades[name]);
    const pitches = notes.slice(0, 7).map((note, index) => (
      (form === 'harmonic minor' && index === 6) || (form === 'melodic minor' && index >= 5)
        ? raiseMinorScaleNote(note) : note
    ));
    return pitches.flatMap((root, index) => Array.from({ length: 7 }, (_, offset) => {
      const steps = offset + 1;
      const upper = pitches[(index + steps) % 7];
      const interval = intervals.find((entry) => entry.steps === steps && spellIntervalAbove(root, entry) === upper);
      if (!interval || interval.grade > 4) return null;
      const grade = Math.max(scaleGrade, interval.grade, index === 0 ? 3 : 4, root.length > 2 || upper.length > 2 ? 4 : 1);
      return { root, upper, interval, grade, key, numberGrade: index === 0 && ['major', 'harmonic minor'].includes(form) ? scaleGrade : null };
    }).filter(Boolean));
  }));
}

function makeNumberIntervalQuestion({ root, upper, interval, numberGrade, key }) {
  const { clef, lowerNote, upperNote } = intervalStaff(root, upper, interval.steps, numberGrade);
  const answer = intervalOrdinal(interval.number);
  const wrong = shuffle([2, 3, 4, 5, 6, 7, 8].filter((number) => number !== interval.number)).slice(0, 3);
  return {
    category: 'intervals',
    grade: numberGrade,
    interval,
    questionForm: 'interval-number',
    answerType: 'interval-identification',
    question: `In ${key}, what is the interval number between these notes?`,
    answer,
    correct: answer,
    options: shuffle([answer, ...wrong.map(intervalOrdinal)]),
    optionExplanations: Object.fromEntries(wrong.map((number) => [intervalOrdinal(number),
      `You counted ${number} letter positions. Count both ${formatPitchName(root)} and ${formatPitchName(upper)}, including all letters between them. The interval number is ${answer}.`])),
    explanation: `Start at ${formatPitchName(root)} and count every letter up to ${formatPitchName(upper)}, including both notes. There are ${interval.number} letter positions, so this is a ${answer}.`,
    notation: { abc: `X:1\nM:none\nL:1/4\nK:C\nV:1 clef=${clef}\n${lowerNote}4 ${upperNote}4`, alt: `Two successive notes in ${clef} clef` },
  };
}

function makeIntervalRecognitionQuestion({ root, interval, upper, grade: questionGrade, key }) {
  const { clef, lowerNote, upperNote } = intervalStaff(root, upper, interval.steps, questionGrade);
  const presentation = interval.number === 1 ? 'melodic' : randomFrom(['harmonic', 'melodic']);
  const notation = presentation === 'harmonic'
    ? `[${lowerNote}${upperNote}]4`
    : `${lowerNote}4 ${upperNote}4`;
  const nearby = shuffle(window.ABRSM_INTERVALS.filter((option) => (
    option.id !== interval.id && !['P1', 'aug1', 'dim2'].includes(option.id)
      && option.grade <= questionGrade
  ))).sort((left, right) => (
    Number(right.number === interval.number) - Number(left.number === interval.number)
    || Math.abs(left.semitones - interval.semitones) - Math.abs(right.semitones - interval.semitones)
  ));
  const correct = interval.name;
  const options = [correct, ...nearby.slice(0, 3).map((candidate) => candidate.name)];
  const optionExplanations = Object.fromEntries(options.filter((option) => option !== correct).map((option) => {
    const candidate = nearby.find((entry) => entry.name === option);
    const distinction = candidate.number !== interval.number
      ? `It spans a ${candidate.number}${candidate.number === 2 ? 'nd' : candidate.number === 3 ? 'rd' : 'th'}, but the shown notes span a ${interval.number}${interval.number === 2 ? 'nd' : interval.number === 3 ? 'rd' : 'th'}.`
      : `It has ${candidate.semitones} semitones, while the shown ${interval.name.toLowerCase()} has ${interval.semitones}.`;
    return [option, `${distinction} Count the letter steps for the interval number, then compare semitones for the quality.`];
  }));

  return {
    id: `interval-recognition-${presentation}-${interval.id}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'intervals',
    questionForm: 'interval-identification',
    grade: questionGrade,
    answerType: 'interval-identification',
    question: key ? `Name this interval in ${key}.` : 'Name this interval.',
    answer: correct,
    correct,
    options: shuffle(options),
    optionExplanations,
    explanation: `This is a ${interval.name.toLowerCase()} (${interval.semitones} semitones), shown ${presentation === 'harmonic' ? 'with both notes sounding together' : 'as two notes in succession'}. Its spelling spans a ${interval.number === 1 ? 'unison' : `${interval.number}${interval.number === 2 ? 'nd' : interval.number === 3 ? 'rd' : 'th'}`}.`,
    image: null,
    interval,
    notation: {
      abc: `X:1\nM:none\nL:1/4\nK:C\nV:1 clef=${clef}\n${notation}`,
      alt: `${presentation === 'harmonic' ? 'Two simultaneous notes' : 'Two successive notes'} in ${clef} clef with written accidentals`,
    },
    userAnswer: null,
  };
}

function makeCompoundIntervalRecognitionQuestion() {
  const simpleIntervals = window.ABRSM_INTERVALS.filter((interval) => interval.number >= 2 && interval.id !== 'dim2');
  const candidate = randomFrom(intervalRootCandidates().flatMap(({ note, grade }) => simpleIntervals
    .map((interval) => ({ root: note, rootGrade: grade, interval, upper: spellIntervalAbove(note, interval) }))
    .filter((entry) => entry.upper !== null)));
  const { root, rootGrade, interval, upper } = candidate;
  const rootIndex = NOTE_LETTERS.indexOf(root[0]);
  const clef = randomFrom(['treble', 'alto', 'tenor', 'bass']);
  const octave = randomFrom(SAFE_ROOT_OCTAVES[clef][root[0]]);
  const upperOctave = octave + Math.floor((rootIndex + INTERVAL_DIATONIC_STEPS[interval.id]) / NOTE_LETTERS.length) + 1;
  const number = INTERVAL_DIATONIC_STEPS[interval.id] + 8;
  const ordinal = (value) => `${value}${value % 100 >= 11 && value % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[value % 10] || 'th')}`;
  const compoundName = interval.name.replace(/(?:\d+(?:st|nd|rd|th)|Octave)$/i, ordinal(number));
  const presentation = randomFrom(['harmonic', 'melodic']);
  const lowerNote = noteToAbc(root, octave);
  const upperNote = noteToAbc(upper, upperOctave);
  const notation = presentation === 'harmonic' ? `[${lowerNote}${upperNote}]4` : `${lowerNote}4 ${upperNote}4`;
  const labels = [...new Set(simpleIntervals.map((candidate) => {
    const candidateNumber = candidate.steps + 8;
    return candidate.name.replace(/(?:\d+(?:st|nd|rd|th)|Octave)$/i, ordinal(candidateNumber));
  }))];
  const optionExplanations = Object.fromEntries(labels.filter((label) => label !== compoundName).map((label) => {
    const candidate = simpleIntervals.find((entry) => entry.name.replace(/(?:\d+(?:st|nd|rd|th)|Octave)$/i, ordinal(entry.steps + 8)) === label);
    const difference = candidate.number !== interval.number
      ? `It spans a ${ordinal(candidate.steps + 8)} rather than the shown ${ordinal(number)}.`
      : `It has ${candidate.semitones + 12} semitones rather than the shown ${interval.semitones + 12}.`;
    return [label, `${difference} A compound interval is an octave plus its corresponding simple interval.`];
  }));
  return {
    id: `compound-interval-${root}-${interval.id}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'intervals',
    questionForm: 'compound-interval-identification',
    grade: Math.max(CURRICULUM.questionFormGrades.compoundInterval, rootGrade),
    answerType: 'interval-identification',
    question: 'Name this compound interval.',
    answer: compoundName,
    correct: compoundName,
    options: shuffle([compoundName, ...shuffle(labels.filter((label) => label !== compoundName)).slice(0, 3)]),
    optionExplanations,
    explanation: `${compoundName} is an octave plus a ${interval.name.toLowerCase()}; it spans ${interval.semitones + 12} semitones.`,
    image: null,
    interval,
    notation: { abc: `X:1\nM:none\nL:1/4\nK:C\nV:1 clef=${clef}\n${notation}`, alt: `${presentation === 'harmonic' ? 'Two simultaneous notes' : 'Two successive notes'} in ${clef} clef` },
    userAnswer: null,
  };
}

function formatPitchName(note) {
  return note
    .replaceAll('##', '𝄪').replaceAll('x', '𝄪')
    .replaceAll('bb', '𝄫')
    .replaceAll('#', '♯').replaceAll('b', '♭');
}

function clefReference(clef) {
  return ({
    treble: 'G4 sits on the second line from the bottom',
    bass: 'F3 sits on the second line from the top',
    alto: 'middle C4 sits on the middle line',
    tenor: 'middle C4 sits on the second line from the top',
  })[clef];
}

function scaleStepPattern(type, direction) {
  if (type === 'major') return 'tone, tone, semitone, tone, tone, tone, semitone';
  if (type === 'harmonic-minor') return 'tone, semitone, tone, tone, semitone, augmented second, semitone';
  return direction === 'ascending'
    ? 'tone, semitone, tone, tone, tone, tone, semitone'
    : 'tone, tone, semitone, tone, tone, semitone, tone';
}

function scaleIdentificationExplanation(scale, direction, relativeOption, parallelOption) {
  const alteration = scale.type === 'harmonic-minor'
    ? 'Raise the 7th note to create the leading note.'
    : scale.type === 'melodic-minor'
      ? direction === 'ascending'
        ? 'Raise the 6th and 7th notes when ascending; melodic minor descends in its natural form.'
        : 'This descending melodic minor uses the natural-minor form; the 6th and 7th are not raised.'
      : 'Check for the major scale semitones between degrees 3–4 and 7–8.';
  const pattern = scaleStepPattern(scale.type, direction).split(', ');
  if (direction === 'descending' && scale.type !== 'melodic-minor') pattern.reverse();
  const clues = [
    relativeOption && `Its relative key, ${relativeOption}, shares its key signature.`,
    parallelOption && `Its parallel key, ${parallelOption}, shares its tonic.`,
  ].filter(Boolean);
  return [`Check the steps in order: ${pattern.join(', ')}. ${alteration} This identifies ${scale.answer}.`, ...clues].join(' ');
}

function makePitchQuestion() {
  // Excluding C major/A minor ensures every pitch question has a visible key signature.
  const template = randomFrom(SCALE_TEMPLATES.slice(1));
  const [scaleName, key, scaleNotes] = randomFrom([template.major, template.minor]);
  const note = randomFrom(scaleNotes.slice(0, -1));
  const clef = randomFrom(['treble', 'bass', 'alto', 'tenor']);
  const octave = randomFrom(SAFE_ROOT_OCTAVES[clef][note[0]]);
  const signatureNotes = [...new Set(scaleNotes.filter((scaleNote) => scaleNote.length > 1).map((scaleNote) => scaleNote[0]))];
  const noteIndex = NOTE_LETTERS.indexOf(note[0]);
  const neighbours = [
    NOTE_LETTERS[(noteIndex + NOTE_LETTERS.length - 1) % NOTE_LETTERS.length],
    NOTE_LETTERS[(noteIndex + 1) % NOTE_LETTERS.length],
  ];
  const distractors = [...sameLetterDistractors(note), randomFrom(neighbours)];
  const correct = formatPitchName(note);
  const options = shuffle([correct, ...distractors.map(formatPitchName)]);
  const optionExplanations = Object.fromEntries(options.filter((option) => option !== correct).map((option) => {
    const chosen = option.replaceAll('𝄪', '##').replaceAll('𝄫', 'bb').replaceAll('♯', '#').replaceAll('♭', 'b');
    const reason = chosen[0] !== note[0]
      ? `The notehead is on the ${note[0]} staff position, but ${option} uses the ${chosen[0]} letter. Count from the clef reference to get ${note[0]} first.`
      : `The letter is right, but ${option} applies a different accidental. The ${scaleName} key signature makes this note ${correct}.`;
    return [option, reason];
  }));

  return {
    id: `pitch-${key}-${note}-${clef}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'pitches',
    questionForm: 'note-naming',
    grade: Math.max(CURRICULUM.keyGrades[scaleName], clef === 'tenor' ? CURRICULUM.questionFormGrades.tenorClef : clef === 'alto' ? CURRICULUM.questionFormGrades.altoClef : 1),
    question: 'Name this note.',
    answer: correct,
    correct,
    options,
    optionExplanations,
    explanation: `First use the ${clef} clef: ${clefReference(clef)}. Count line or space steps from that reference to the notehead, then apply the ${scaleName} key signature. The note is ${correct}. A common error is reading the right staff position but forgetting its key-signature accidental, or shifting to a neighboring line or space.`,
    image: null,
    notation: {
      abc: `X:1\nM:none\nL:1/4\nK:${key}\nV:1 clef=${clef}\n${noteToAbc(scaleNoteWithAccidental(note, true, signatureNotes), octave)}4`,
      alt: `Single note in ${clef} clef with the key signature of ${scaleName}`,
    },
    userAnswer: null,
  };
}

function makeEnharmonicQuestion() {
  const pairs = [
    ['C#', 'Db'], ['D#', 'Eb'], ['F#', 'Gb'], ['G#', 'Ab'], ['A#', 'Bb'],
    ['C##', 'D'], ['Dbb', 'C'], ['F##', 'G'], ['Gbb', 'F'], ['A##', 'B'], ['Bbb', 'A'],
  ];
  const [written, equivalent] = randomFrom(pairs);
  const clef = randomFrom(['treble', 'alto', 'bass']);
  const octave = randomFrom(SAFE_ROOT_OCTAVES[clef][written[0]]);
  const options = [equivalent, ...shuffle(pairs.map(([, option]) => option).filter((option) => option !== equivalent)).slice(0, 3)];
  const pitchClass = (name) => {
    const normalized = name.replaceAll('𝄪', '##').replaceAll('𝄫', 'bb').replaceAll('♯', '#').replaceAll('♭', 'b');
    const natural = NATURAL_PITCH_CLASSES[normalized[0]];
    return ((natural + accidentalSemitones(normalized)) % 12 + 12) % 12;
  };
  const correctName = formatPitchName(equivalent);
  const optionsDisplay = shuffle(options.map(formatPitchName));
  const optionExplanations = Object.fromEntries(optionsDisplay.filter((option) => option !== correctName).map((option) => {
    const distance = (pitchClass(option) - pitchClass(written) + 12) % 12;
    const nearestDistance = Math.min(distance, 12 - distance);
    return [option, `${option} is ${nearestDistance} semitone${nearestDistance === 1 ? '' : 's'} from ${formatPitchName(written)}; an enharmonic equivalent must sound at the same pitch. The matching spelling here is ${correctName}.`];
  }));
  return {
    id: `enharmonic-${written}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'pitches',
    questionForm: 'enharmonic-equivalence',
    grade: CURRICULUM.questionFormGrades.enharmonic,
    question: 'Which note is enharmonically equivalent to this note?',
    answer: formatPitchName(equivalent),
    correct: formatPitchName(equivalent),
    options: optionsDisplay,
    optionExplanations,
    explanation: `${formatPitchName(written)} and ${formatPitchName(equivalent)} sound at the same pitch, even though they are written differently.`,
    image: null,
    notation: { abc: `X:1\nM:none\nL:1/4\nK:C\nV:1 clef=${clef}\n${noteToAbc(written, octave)}4`, alt: `Single note in ${clef} clef` },
    userAnswer: null,
  };
}

function makeInstrumentTranspositionQuestion() {
  const examples = [
    { instrument: 'B♭ instrument', interval: 'a major 2nd lower than written', written: 'C major', concert: 'B♭ major' },
    { instrument: 'A instrument', interval: 'a minor 3rd lower than written', written: 'C major', concert: 'A major' },
    { instrument: 'F instrument', interval: 'a perfect 5th lower than written', written: 'C major', concert: 'F major' },
  ];
  const example = randomFrom(examples);
  const toConcert = Math.random() < 0.5;
  const sourceKey = toConcert ? example.written : example.concert;
  const answer = toConcert ? example.concert : example.written;
  const direction = toConcert ? 'concert pitch' : `a part for the ${example.instrument}`;
  const sourceAbcKey = sourceKey.replace(' major', '').replace('♭', 'b');
  const options = ['C major', 'A major', 'B♭ major', 'F major'];
  const optionExplanations = Object.fromEntries(options.filter((option) => option !== answer).map((option) => [
    option,
    `You chose ${option}. For a ${example.instrument}, ${example.interval}; ${sourceKey} therefore becomes ${answer} ${toConcert ? 'at concert pitch' : 'as the written part'}.`,
  ]));
  return {
    id: `instrument-transposition-${example.instrument[0]}-${toConcert ? 'concert' : 'written'}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'pitches',
    questionForm: 'instrument-transposition',
    grade: CURRICULUM.questionFormGrades.instrumentTransposition,
    question: `This short melody is in ${sourceKey}. A ${example.instrument} sounds ${example.interval}. Which key gives ${direction}?`,
    answer,
    correct: answer,
    options: shuffle([answer, ...options.filter((option) => option !== answer).slice(0, 3)]),
    optionExplanations,
    explanation: toConcert
      ? `Transpose the written key ${example.interval}: ${example.written} becomes ${example.concert} at concert pitch.`
      : `Transpose from concert pitch in the opposite direction: ${example.concert} becomes written ${example.written} for an ${example.instrument}.`,
    image: null,
    notation: { abc: `X:1\nM:none\nL:1/4\nK:${sourceAbcKey}\nV:1 clef=treble\nC D E G|`, alt: `Short melody in ${sourceKey}` },
    userAnswer: null,
  };
}

function instrumentMelodyQuestions() {
  // Pairs are written key first, concert key second.
  const instruments = [
    { name: 'B♭', interval: 'major second', steps: 1, semitones: 2, keys: [['C', 'Bb'], ['F', 'Eb'], ['G', 'F'], ['D', 'C']] },
    { name: 'A', interval: 'minor third', steps: 2, semitones: 3, keys: [['C', 'A'], ['F', 'D'], ['G', 'E'], ['D', 'B']] },
    { name: 'F', interval: 'perfect fifth', steps: 4, semitones: 7, keys: [['C', 'F'], ['F', 'Bb'], ['G', 'C'], ['D', 'G']] },
  ];
  const patterns = [
    [0, 1, 3, 4, 3, 2, 1, 0],
    [2, 1, 3, 4, 5, 4, 2, 0],
    [4, 2, 3, 4, 6, 5, 4, 0],
  ];
  const scaleFor = (key) => SCALE_TEMPLATES.find(({ major }) => major[1] === key).major;
  const pitchAt = (notes, degree, startOctave) => ({
    note: notes[degree],
    octave: startOctave + Math.floor((NOTE_LETTERS.indexOf(notes[0][0]) + degree) / 7),
  });
  const score = (key, pitches, alt, useSignature = true) => {
    const [name] = scaleFor(key);
    const signature = KEY_SIGNATURES.find((entry) => entry.key === name);
    const mark = { sharp: '#', flat: 'b', none: '' }[signature.accidental];
    const tokens = pitches.map(({ note, octave }) => {
      const letter = note[0];
      const implied = useSignature && signature.notes.includes(letter) ? mark : '';
      const alteration = note.slice(1);
      if (alteration === implied) return noteToAbc(letter, octave);
      return alteration ? noteToAbc(note, octave) : `=${noteToAbc(letter, octave)}`;
    });
    const bar = (offset) => tokens.slice(offset, offset + 4).join(' ');
    return { abc: `X:1\nM:4/4\nL:1/4\nK:${useSignature ? key : 'C'}\n${bar(0)} | ${bar(4)} |]`, alt, barCount: 2 };
  };

  return instruments.flatMap((instrument) => instrument.keys.flatMap(([written, concert]) => [true, false].flatMap((toConcert) => {
    const { name, interval, steps, semitones } = instrument;
    const sourceKey = toConcert ? written : concert;
    const targetKey = toConcert ? concert : written;
    const [sourceName, , sourceNotes] = scaleFor(sourceKey);
    const [targetName, , targetNotes] = scaleFor(targetKey);
    const [, , writtenNotes] = scaleFor(written);
    const writtenOctave = 4;
    const concertOctave = writtenOctave + Math.floor((NOTE_LETTERS.indexOf(writtenNotes[0][0]) - steps) / 7);
    const startOctave = (key) => key === written ? writtenOctave : concertOctave;
    const direction = toConcert ? 'down' : 'up';
    return patterns.map((pattern, patternIndex) => {
      const tryWithoutSignature = name !== 'B♭' && patternIndex === 2;
      // For the score without a signature, choose a degree altered in both keys.
      const absorbedDegree = sourceNotes.slice(0, 7).findIndex((note, index) => note.length > 1 && targetNotes[index].length > 1);
      const withoutSignature = tryWithoutSignature && absorbedDegree >= 0;
      const accidentalIndex = 2;
      const degrees = pattern.map((degree, index) => withoutSignature && index === accidentalIndex ? absorbedDegree : degree);
      const showChromaticNote = !withoutSignature;
      const melody = (key, notes, includeAccidental) => degrees.map((degree, index) => {
        const pitch = pitchAt(notes, degree, startOctave(key));
        if (includeAccidental && index === accidentalIndex) pitch.note = raiseMinorScaleNote(pitch.note);
        return pitch;
      });
      const source = melody(sourceKey, sourceNotes, showChromaticNote);
      const target = melody(targetKey, targetNotes, showChromaticNote);
      const wrongAccidental = melody(targetKey, targetNotes, withoutSignature);
      const alteredSource = formatPitchName(source[accidentalIndex].note);
      const alteredTarget = formatPitchName(target[accidentalIndex].note);
      const ordinaryTarget = formatPitchName(wrongAccidental[accidentalIndex].note);
      const instrumentLabel = name === 'B♭' ? 'a B♭ instrument' : `an instrument in ${name}`;
      const candidates = shuffle([
        { key: targetKey, pitches: target, correct: true },
        { key: targetKey, pitches: wrongAccidental, reason: `The third note reads ${ordinaryTarget}, but ${alteredSource} moves ${direction} a ${interval} to ${alteredTarget}.` },
        { key: sourceKey, pitches: source, reason: `This repeats the original notes in ${sourceName}. Move every note ${direction} a ${interval} and use the ${targetName} key signature.` },
        { key: targetKey, pitches: target.map((pitch) => ({ ...pitch, octave: pitch.octave + (toConcert ? 1 : -1) })), reason: 'The spelling is correct, but the entire melody is in the wrong octave. Check the staff position of the first note.' },
      ]);
      const options = ['A', 'B', 'C', 'D'];
      const correct = options[candidates.findIndex((candidate) => candidate.correct)];
      return {
        category: 'pitches',
        questionForm: 'instrument-melody-transposition',
        answerType: 'notation-choice',
        grade: CURRICULUM.questionFormGrades.instrumentTransposition,
        question: (toConcert
          ? `This melody is written for ${instrumentLabel}. Which score shows it at concert pitch, down a ${interval}?`
          : `This melody is at concert pitch. Which score shows the part for ${instrumentLabel}, up a ${interval}?`)
          + (withoutSignature ? ` The source is in ${sourceName}, with accidentals written in place of a key signature.` : ''),
        answer: correct,
        correct,
        options,
        optionNotations: Object.fromEntries(candidates.map(({ key, pitches }, index) => [options[index], score(key, pitches, `Melody option ${options[index]}`)])),
        optionExplanations: Object.fromEntries(candidates.flatMap(({ reason }, index) => reason ? [[options[index], reason]] : [])),
        explanation: `Move each note ${direction} a ${interval} (${semitones} semitones). The first note goes from ${formatPitchName(source[0].note)} to ${formatPitchName(target[0].note)}, and the key changes from ${sourceName} to ${targetName}. On the third note, ${alteredSource} becomes ${alteredTarget}.`
          + (withoutSignature
            ? ` The ${targetName} key signature supplies ${alteredTarget}, so no sign is needed on that note.`
            : target[accidentalIndex].note.length === 1
              ? ` Write a natural sign to cancel the key signature’s ${ordinaryTarget} at that note.`
              : ` Write the accidental that changes ${ordinaryTarget} into ${alteredTarget} in the new key.`),
        notation: score(sourceKey, source, toConcert ? `Written melody for an instrument in ${name}` : 'Melody at concert pitch', !withoutSignature),
      };
    });
  })));
}

function transposeClefOptions(melody, sourceClef, targetClef, octaveShift) {
  const shifts = shuffle([octaveShift, 0, -octaveShift, octaveShift * 2]);
  const choices = {};
  const optionShifts = {};
  let correct;
  shifts.forEach((shift, index) => {
    const label = String.fromCharCode(65 + index);
    optionShifts[label] = shift;
    if (shift === octaveShift) correct = label;
    const notes = melody.map((entry) => `${noteToAbc(entry.note, entry.octave + shift)}4`);
    choices[label] = {
      abc: `X:1\nM:none\nL:1/4\nK:C\nV:1 clef=${targetClef}\n${notes.join(' ')}`,
      alt: `Melody transposed from ${sourceClef} to ${targetClef} clef`,
    };
  });
  return { choices, correct, optionShifts };
}

function makeClefTranspositionQuestion(maximumGrade) {
  const configurations = maximumGrade < 4
    ? [{ source: 'treble', target: 'bass', grade: 3, shift: -1 }, { source: 'bass', target: 'treble', grade: 3, shift: 1 }]
    : maximumGrade < 5
      ? [{ source: 'treble', target: 'alto', grade: 4, shift: -1 }, { source: 'bass', target: 'alto', grade: 4, shift: -1 }, { source: 'alto', target: 'treble', grade: 4, shift: 1 }, { source: 'alto', target: 'bass', grade: 4, shift: 1 }]
      : [
        ...['treble', 'alto', 'tenor', 'bass'].flatMap((source) => ['treble', 'alto', 'tenor', 'bass']
          .filter((target) => target !== source)
          .map((target) => ({ source, target, grade: 5, shift: ['treble', 'alto'].includes(source) ? -1 : 1 }))),
      ];
  const { source, target, grade, shift } = randomFrom(configurations);
  const template = randomFrom(SCALE_TEMPLATES.filter(({ major }) => CURRICULUM.keyGrades[major[0]] <= maximumGrade));
  const [keyName, key, scale] = template.major;
  const start = Math.floor(Math.random() * 4);
  const melody = Array.from({ length: 4 }, (_, index) => ({ note: scale[(start + index) % 7], octave: 4 + Math.floor((start + index) / 7) }));
  const sourceAbc = melody.map((entry) => `${noteToAbc(entry.note, entry.octave)}4`).join(' ');
  const { choices: optionNotations, correct, optionShifts } = transposeClefOptions(melody, source, target, shift);
  const direction = shift < 0 ? 'one octave lower' : 'one octave higher';
  return {
    id: `clef-transposition-${source}-${target}-${key}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'pitches',
    questionForm: 'clef-transposition',
    grade,
    answerType: 'notation-choice',
    question: `Transpose this melody ${direction} into ${target} clef. It is written in ${keyName}.`,
    answer: correct,
    correct,
    options: Object.keys(optionNotations),
    optionNotations,
    optionShifts,
    sourceClef: source,
    targetClef: target,
    transpositionShift: shift,
    transpositionDirection: direction,
    explanation: `Keep the note letters and accidentals from ${keyName}, change the clef to ${target}, then move every note ${direction}. The correct transcription is option ${correct}. A common mistake is changing the clef but leaving the notes at the same octave, or moving them in the opposite direction.`,
    image: null,
    notation: { abc: `X:1\nM:none\nL:1/4\nK:${key}\nV:1 clef=${source}\n${sourceAbc}`, alt: `Four-note melody in ${source} clef, ${keyName}` },
    userAnswer: null,
  };
}

function raiseScaleNote(note) {
  if (note.endsWith('b')) return note[0];
  return note.endsWith('#') ? `${note}#` : `${note}#`;
}

function explainTonicTriad({ keyName, majorKeyName, mode, signature, triadNotes }) {
  const [root, third, fifth] = triadNotes.map(formatPitchName);
  if (mode === 'key-signature') {
    const keyAccidentals = signature.notes.map((note) => formatPitchName(`${note}${signature.accidental === 'sharp' ? '#' : 'b'}`));
    const accidentalList = keyAccidentals.length ? keyAccidentals.join(', ') : 'no sharps or flats';
    const noteLetters = triadNotes.map((note) => formatPitchName(note[0])).join(', ');
    return `${keyName} shares its key signature with ${majorKeyName} (${accidentalList}). Enter the tonic, third, and fifth as ${noteLetters}; the signature supplies the accidentals, so they sound as ${root}, ${third}, ${fifth}.`;
  }

  const thirdName = keyName.endsWith('minor') ? 'minor third (3 semitones above the root)' : 'major third (4 semitones above the root)';
  return `With no key signature, build ${keyName}'s triad from the root (${root}), the ${thirdName} (${third}), and the perfect fifth (7 semitones above the root, ${fifth}). Write any needed accidentals on the notes: ${root}, ${third}, ${fifth}.`;
}

function explainFunctionalTriad({ keyName, degree, functionName, triadNotes }) {
  const [root, third, fifth] = triadNotes.map(formatPitchName);
  if (degree === 5 && keyName.endsWith('minor')) {
    return `The dominant is built on scale degree 5 of ${keyName}, starting on ${root}. Raise scale degree 7 by a semitone to make the leading tone (${third}), then take every other scale note: ${root}, ${third}, ${fifth}. Write these accidentals on the notes.`;
  }
  return `The ${functionName} is built on scale degree ${degree} of ${keyName}, starting on ${root}. Take every other scale note to build the triad: ${root}, ${third}, ${fifth}. Write any required accidentals on the notes.`;
}

function makeTonicTriadQuestion(degree, template, scale, mode, clef) {
  const [keyName, key, scaleNotes] = scale;
  const signature = KEY_SIGNATURES.find(({ key: signatureKey }) => signatureKey === keyName);
  const functionNames = { 1: 'tonic', 2: 'supertonic', 4: 'subdominant', 5: 'dominant' };
  const harmonicNotes = keyName.endsWith('minor')
    ? scaleNotes.map((note, index) => (index === 6 ? raiseScaleNote(note) : note))
    : scaleNotes;
  const rootIndex = degree - 1;
  const triadNotes = [0, 2, 4].map((offset) => harmonicNotes[(rootIndex + offset) % 7]);
  const expectedNotes = mode === 'key-signature' ? triadNotes.map((note) => note[0]) : triadNotes;
  const explanation = degree === 1
    ? explainTonicTriad({ keyName, majorKeyName: template.major[0], mode, signature, triadNotes })
    : [4, 5].includes(degree)
      ? explainFunctionalTriad({ keyName, degree, functionName: functionNames[degree], triadNotes })
      : `${keyName} uses the ${functionNames[degree]}-triad notes ${triadNotes.map(formatPitchName).join(', ')}; write any required accidentals on the notes.`;
  const correct = JSON.stringify({
    signature: mode === 'key-signature' ? keySignatureValue(signature.accidental, signature.notes) : 'none',
    notes: expectedNotes,
  });
  return {
    id: `${functionNames[degree]}-triad-${key.replaceAll('#', 'sharp').replaceAll('b', 'flat')}-${mode}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'tonic-triads',
    questionForm: 'triad-builder',
    grade: Math.max(CURRICULUM.keyGrades[keyName], degree === 1 ? 1 : degree === 2 ? 5 : CURRICULUM.questionFormGrades.functionalTriad),
    answerType: 'tonic-triad',
    triadMode: mode,
    triadFunction: functionNames[degree],
    question: `Build the ${functionNames[degree]} triad of ${keyName} in root position on the ${clef}-clef staff. ${mode === 'key-signature' ? 'Use the key signature.' : 'Use written accidentals — no key signature.'}`,
    answer: correct,
    correct,
    options: [],
    explanation,
    image: null,
    notation: null,
    triad: { keyName, key, triadNotes, signature, clef },
    userAnswer: null,
  };
}

function triadChordAbc(notes, inversion = 0, signatureNotes = []) {
  const voiced = [...notes.slice(inversion), ...notes.slice(0, inversion)];
  let octave = 4;
  return `[${voiced.map((note, index) => {
    if (index > 0 && NOTE_LETTERS.indexOf(note[0]) <= NOTE_LETTERS.indexOf(voiced[index - 1][0])) octave += 1;
    return noteToAbc(scaleNoteWithAccidental(note, true, signatureNotes), octave);
  }).join('')}]4`;
}

function chordNoteToAbc(note, octave, signature) {
  const noteLetter = note[0];
  const hasAccidental = note.length > 1;
  if (signature?.accidental === 'flat' && signature.notes.includes(noteLetter) && !hasAccidental) {
    return `=${noteToAbc(note, octave)}`;
  }
  return noteToAbc(scaleNoteWithAccidental(note, true, signature?.notes || []), octave);
}

function makeChordFunctionLabelingQuestion() {
  const template = randomFrom(SCALE_TEMPLATES);
  const [majorName, majorKey] = template.major;
  const [minorName, minorKey, naturalMinorNotes] = template.minor;
  const isMinor = Math.random() < 0.5;
  const keyName = isMinor ? minorName : majorName;
  const key = isMinor ? minorKey : majorKey;
  const scaleNotes = isMinor
    ? naturalMinorNotes.map((note, index) => (index === 6 ? raiseMinorScaleNote(note) : note))
    : template.major[2];
  const signature = KEY_SIGNATURES.find((entry) => entry.key === keyName);
  const functions = [
    { roman: 'I', name: 'tonic', degree: 1 },
    { roman: 'IV', name: 'subdominant', degree: 4 },
    { roman: 'V', name: 'dominant', degree: 5 },
  ];
  const chordFor = ({ degree }) => [0, 2, 4].map((offset) => scaleNotes[(degree - 1 + offset) % 7]);
  const progression = shuffle(functions).map((fn) => ({ ...fn, notes: chordFor(fn) }));
  const correct = JSON.stringify(progression.map(({ roman }) => roman));
  const bassOctave = 3;
  const trebleBars = progression.map(({ notes }) => {
    let octave = 4;
    const voiced = notes.map((note, index) => {
      if (index > 0 && NOTE_LETTERS.indexOf(note[0]) <= NOTE_LETTERS.indexOf(notes[index - 1][0])) octave += 1;
      return chordNoteToAbc(note, octave, signature);
    }).join('');
    return `[${voiced}]3`;
  }).join('|');
  const bassBars = progression.map(({ notes }) => `${chordNoteToAbc(notes[0], bassOctave, signature)}3`).join('|');
  const chordDescription = functions.map((fn) => {
    const notes = chordFor(fn).map(formatPitchName).join(', ');
    return `${fn.roman} (${fn.name}): ${notes}`;
  }).join('; ');
  const progressionDescription = progression.map(({ roman }) => roman).join(' – ');
  const minorVNote = isMinor ? formatPitchName(scaleNotes[6]) : null;

  return {
    id: `chord-function-${key}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'tonic-triads',
    questionForm: 'chord-function-labeling',
    answerType: 'chord-function-labeling',
    grade: Math.max(CURRICULUM.questionFormGrades.chordFunctionLabeling, CURRICULUM.keyGrades[keyName]),
    question: `The key is ${keyName}. Choose I, IV, or V for each chord to name its function.`,
    answer: correct,
    correct,
    options: [],
    explanation: `Compare each chord with the scale of ${keyName}. ${chordDescription}. From left to right, the chords are ${progressionDescription}.${isMinor ? ` The V chord is major because its raised leading note (${minorVNote}) resolves up to the tonic.` : ''}`,
    image: null,
    keyName,
    chordFunctions: progression.map(({ roman, name, notes }) => ({
      roman,
      name,
      notes: notes.map(formatPitchName),
    })),
    notation: {
      abc: `X:1\nM:3/4\nL:1/4\nK:${key}\n%%score {RH|LH}\nV:RH clef=treble\n${trebleBars}||\nV:LH clef=bass\n${bassBars}||`,
      alt: `Three root-position chords on a grand staff in ${keyName}`,
      barCount: 3,
      lineBreaks: [2],
    },
    userAnswer: null,
  };
}

function makeTriadInversionQuestion() {
  const template = randomFrom(SCALE_TEMPLATES);
  const [keyName, , scaleNotes] = randomFrom([template.major, template.minor]);
  const functionOptions = [{ degree: 1, name: 'tonic' }, { degree: 2, name: 'supertonic' }, { degree: 4, name: 'subdominant' }, { degree: 5, name: 'dominant' }];
  const functionChoice = randomFrom(functionOptions);
  const harmonicNotes = keyName.endsWith('minor') ? scaleNotes.map((note, index) => (index === 6 ? raiseScaleNote(note) : note)) : scaleNotes;
  const rootIndex = functionChoice.degree - 1;
  const notes = [0, 2, 4].map((offset) => harmonicNotes[(rootIndex + offset) % 7]);
  const inversion = randomFrom([0, 1, 2]);
  const labels = ['Root position', 'First inversion', 'Second inversion'];
  const answer = labels[inversion];
  const bassNotes = [notes[0], notes[1], notes[2]];
  const optionExplanations = Object.fromEntries(labels.filter((label) => label !== answer).map((label) => {
    const optionInversion = labels.indexOf(label);
    return [label, `${label} would put ${formatPitchName(bassNotes[optionInversion])} in the bass. The lowest note shown is ${formatPitchName(bassNotes[inversion])}, so this triad is in ${answer.toLowerCase()}.`];
  }));
  return {
    id: `triad-inversion-${keyName}-${functionChoice.degree}-${inversion}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'tonic-triads',
    questionForm: 'triad-inversion',
    grade: CURRICULUM.questionFormGrades.triadInversion,
    question: `Identify the inversion of this ${functionChoice.name} triad in ${keyName}.`,
    answer,
    correct: answer,
    options: labels,
    optionExplanations,
    explanation: `${answer} has ${formatPitchName(notes[inversion])} as its lowest note.`,
    image: null,
    notation: { abc: `X:1\nM:none\nL:1/4\nK:C\nV:1 clef=treble\n${triadChordAbc(notes, inversion)}|`, alt: `${functionChoice.name} triad in ${keyName}` },
    userAnswer: null,
  };
}

function makeCadenceQuestion() {
  const template = randomFrom(SCALE_TEMPLATES.filter(({ major }) => ['C major', 'G major', 'D major', 'F major'].includes(major[0])));
  const [keyName, , scaleNotes] = template.major;
  const types = [
    { name: 'Perfect cadence', degrees: [5, 1], explanation: 'A perfect cadence moves from the dominant (V) to the tonic (I).' },
    { name: 'Plagal cadence', degrees: [4, 1], explanation: 'A plagal cadence moves from the subdominant (IV) to the tonic (I).' },
    { name: 'Imperfect cadence', degrees: [1, 5], explanation: 'An imperfect cadence ends on the dominant (V).' },
  ];
  const type = randomFrom(types);
  const cadenceDescriptions = {
    'Perfect cadence': 'V–I (dominant to tonic)',
    'Plagal cadence': 'IV–I (subdominant to tonic)',
    'Imperfect cadence': 'I–V (tonic to dominant)',
    'Interrupted cadence': 'V to a substitute tonic chord, often vi',
  };
  const options = shuffle([type.name, ...types.filter((candidate) => candidate !== type).map((candidate) => candidate.name), 'Interrupted cadence']);
  const optionExplanations = Object.fromEntries(options.filter((option) => option !== type.name).map((option) => [
    option,
    `${option} normally follows ${cadenceDescriptions[option]}. The shown progression is ${type.name} (${cadenceDescriptions[type.name]}).`,
  ]));
  const chordFor = (degree) => triadChordAbc([0, 2, 4].map((offset) => scaleNotes[(degree - 1 + offset) % 7]));
  return {
    id: `cadence-${keyName}-${type.name.replaceAll(' ', '-').toLowerCase()}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'tonic-triads',
    questionForm: 'cadence-identification',
    grade: CURRICULUM.questionFormGrades.cadence,
    question: `Identify this cadence in ${keyName}.`,
    answer: type.name,
    correct: type.name,
    options,
    optionExplanations,
    explanation: type.explanation,
    image: null,
    notation: { abc: `X:1\nM:none\nL:1/4\nK:C\nV:1 clef=treble\n${chordFor(type.degrees[0])}|${chordFor(type.degrees[1])}||`, alt: `Two-chord progression in ${keyName}` },
    userAnswer: null,
  };
}

function makeCadenceChordChoiceQuestion() {
  const template = randomFrom(SCALE_TEMPLATES.filter(({ major }) => ['C major', 'G major', 'D major', 'F major'].includes(major[0])));
  const [keyName, key, notes] = template.major;
  const cadence = randomFrom([
    { name: 'perfect cadence', degree: 5, last: 1, cue: 6, progression: 'V–I' },
    { name: 'plagal cadence', degree: 4, last: 1, cue: 3, progression: 'IV–I' },
    { name: 'imperfect cadence', degree: 1, last: 5, cue: 2, progression: 'I–V' },
  ]);
  const triad = (degree) => [0, 2, 4].map((offset) => notes[(degree - 1 + offset) % 7]);
  const chordLabels = [
    `Tonic (I): ${triad(1).map(formatPitchName).join(', ')}`,
    `Supertonic (ii): ${triad(2).map(formatPitchName).join(', ')}`,
    `Subdominant (IV): ${triad(4).map(formatPitchName).join(', ')}`,
    `Dominant (V): ${triad(5).map(formatPitchName).join(', ')}`,
  ];
  const degrees = [1, 2, 4, 5];
  const answer = chordLabels[degrees.indexOf(cadence.degree)];
  const lastChord = chordLabels[degrees.indexOf(cadence.last)].split(':')[0];
  const cueNote = formatPitchName(notes[cadence.cue]);
  const optionExplanations = Object.fromEntries(chordLabels.flatMap((label, index) => {
    const degree = degrees[index];
    if (degree === cadence.degree) return [];
    const reason = triad(degree).includes(notes[cadence.cue])
      ? `${label.split(':')[0]} contains ${cueNote}, but it does not form the requested cadence with ${lastChord}.`
      : `${label.split(':')[0]} does not contain the penultimate melody note, ${cueNote}.`;
    return [[label, `${reason} Choose ${answer}.`]];
  }));
  const melody = [0, 1, 2, 4, 3, 2, cadence.cue, cadence.last - 1];
  const signature = KEY_SIGNATURES.find((entry) => entry.key === keyName);
  const tonicIndex = NOTE_LETTERS.indexOf(notes[0][0]);
  const tokens = melody.map((degree) => {
    const octave = (tonicIndex >= 4 ? 3 : 4) + Math.floor((tonicIndex + degree) / 7);
    return `${chordNoteToAbc(notes[degree], octave, signature)}2`;
  });
  const abcNotes = [tokens.slice(0, 4), tokens.slice(4)].map((bar) => bar.join(' ')).join('|');
  const cadenceName = cadence.last === 5 ? 'an imperfect cadence' : `a ${cadence.name}`;
  return {
    id: `cadence-chord-${key}-${cadence.degree}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'tonic-triads',
    questionForm: 'cadence-chord-choice',
    grade: 5,
    question: `The final note of this ${keyName} melody is harmonised by ${lastChord}. Which chord fits the penultimate note and forms ${cadenceName}?`,
    answer,
    correct: answer,
    options: shuffle(chordLabels),
    optionExplanations,
    explanation: `The penultimate note is ${cueNote}. Choose ${answer} to form ${cadence.progression} with ${lastChord}.${cadence.last === 5 ? ' An imperfect cadence ends on V. Of the chords that can lead into V here, only I contains this melody note.' : ''}`,
    image: null,
    notation: { abc: `X:1\nM:4/4\nL:1/8\nK:${key}\nV:1 clef=treble\n${abcNotes}|]`, alt: `Short melody in ${keyName}` },
    userAnswer: null,
  };
}

function getTimeSignatureGroups(signature) {
  const irregularGroupings = {
    '5/4': [[16, 24], [24, 16]],
    '7/4': [[16, 16, 24], [24, 16, 16]],
    '5/8': [[8, 12], [12, 8]],
    '7/8': [[8, 8, 12], [12, 8, 8], [8, 12, 8]],
  };
  if (irregularGroupings[signature.label]) return randomFrom(irregularGroupings[signature.label]);
  const beatUnits = 32 / signature.bottom;
  if (signature.top > 3 && signature.top % 3 === 0) {
    return Array(signature.top / 3).fill(beatUnits * 3);
  }
  return Array(signature.top).fill(beatUnits);
}

function makeRhythmToken(value, clef) {
  const symbol = Math.random() < 0.16 ? 'z' : randomNotationPitch(clef);
  return `${symbol}${value.duration}`;
}

function makeTripletToken(kind, clef) {
  const value = kind === 'crotchet'
    ? RHYTHM_VALUES.find((candidate) => candidate.units === 8)
    : kind === 'quaver'
      ? RHYTHM_VALUES.find((candidate) => candidate.units === 4)
      : RHYTHM_VALUES.find((candidate) => candidate.units === 2);
  return `(3${Array.from({ length: 3 }, () => `${randomNotationPitch(clef)}${value.duration}`).join('')}`;
}

function makeRhythmBar(groups, clef, allowSemiquavers) {
  const bar = [];
  for (let index = 0; index < groups.length; index += 1) {
    const group = groups[index];
    // In crotchet-based simple metre, a crotchet triplet spans two beats.
    if (group === 8 && groups[index + 1] === 8 && Math.random() < RHYTHM_TRIPLET_RATE) {
      bar.push([makeTripletToken('crotchet', clef)]);
      index += 1;
      continue;
    }
    const templates = (RHYTHM_GROUP_TEMPLATES[group] || [[group]]).filter((template) =>
      allowSemiquavers || !template.includes(2)
    );
    if (RHYTHM_GROUP_TRIPLETS[group] && Math.random() < RHYTHM_TRIPLET_RATE) {
      bar.push([makeTripletToken(RHYTHM_GROUP_TRIPLETS[group], clef)]);
      continue;
    }
    const template = randomFrom(templates);
    bar.push(template.map((units) => makeRhythmToken(RHYTHM_VALUES.find((value) => value.units === units), clef)));
  }
  return bar;
}

function restDurationFromValue(value) {
  const match = REST_DURATIONS.find((duration) => duration.units === value.units || duration.units * 1.5 === value.units);
  return { units: match.units, dotted: value.units === match.units * 1.5 };
}

function makeRestIdentificationBar(groups, clef, allowSemiquavers) {
  const descriptors = groups.map((group) => {
    const templates = (RHYTHM_GROUP_TEMPLATES[group] || [[group]]).filter((template) => allowSemiquavers || !template.includes(2));
    return randomFrom(templates).map((units) => {
      const value = RHYTHM_VALUES.find((candidate) => candidate.units === units);
      return { units, value, token: `${randomNotationPitch(clef)}${value.duration}` };
    });
  });
  const restCount = randomFrom([1, 2]);
  const slots = descriptors.flat();
  const first = randomFrom(slots);
  first.missing = true;
  // Keep blanks separated. Adjacent hidden rests can admit more than one
  // plausible reading, whereas separated slots retain the beat grouping.
  if (restCount === 2) {
    const separatedSlots = slots.filter((slot, index) => {
      const firstIndex = slots.indexOf(first);
      return Math.abs(index - firstIndex) > 1;
    });
    if (separatedSlots.length) randomFrom(separatedSlots).missing = true;
  }
  return descriptors;
}

function makeTimeSignatureNotation(signature) {
  const clef = randomFrom(['treble', 'bass']);
  const groups = getTimeSignatureGroups(signature);
  const barUnits = groups.reduce((sum, units) => sum + units, 0);
  const allowSemiquavers = signature.bottom === 8;
  const barCount = 3;
  const bars = Array.from({ length: barCount }, () => makeRhythmBar(groups, clef, allowSemiquavers));
  const hasTriplets = bars.flat(2).some((token) => token.includes('(3'));

  return {
    abc: `X:1\nM:${signature.label}\nL:1/8\nK:C\nV:1 clef=${clef}\n${bars.map((bar) => bar.map((group) => group.join('')).join(' ')).join('|')}||`,
    alt: `${barCount} bars of rhythm in ${clef === 'treble' ? 'treble' : 'bass'} clef`,
    timeSignatureNotation: true,
    hideTimeSignature: true,
    groups,
    barUnits,
    barCount,
    tokenCount: bars.flat(2).length,
    grade: Math.max(signature.grade, hasTriplets ? 2 : 1),
    lineBreaks: [2],
  };
}

function makeTimeSignatureQuestion() {
  const signature = randomFrom(TIME_SIGNATURES);
  const notation = makeTimeSignatureNotation(signature);
  const compound = signature.top > 3 && signature.top % 3 === 0;
  const options = [signature.label];
  shuffle(TIME_SIGNATURES.filter(({ grade }) => grade <= notation.grade)).forEach(({ label }) => {
    const conflictsWithAnOption = options.some((option) => CONFUSING_TIME_SIGNATURES.get(option) === label);
    if (options.length < 4 && !options.includes(label) && !conflictsWithAnOption) options.push(label);
  });
  const optionsDisplay = shuffle(options);
  const optionExplanations = Object.fromEntries(optionsDisplay.filter((option) => option !== signature.label).map((option) => {
    const chosen = TIME_SIGNATURES.find((candidate) => candidate.label === option);
    const describe = (value) => {
      if (value.top === 5 || value.top === 7) return `${value.label} groups irregular beats in twos and threes`;
      const compoundMeter = value.top > 3 && value.top % 3 === 0;
      const beats = compoundMeter ? value.top / 3 : value.top;
      const unit = value.bottom === 4 ? 'crotchets' : value.bottom === 2 ? 'minims' : 'quavers';
      return `${value.label} has ${beats} ${compoundMeter ? 'compound beats of three' : 'beats'} counted in ${unit}`;
    };
    return [option, `Your choice would mean ${describe(chosen)}; the bar shown is ${describe(signature)}. Read both the beat grouping and the note value represented by the bottom number.`];
  }));
  return {
    id: `time-signature-${signature.label}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'time-signatures',
    questionForm: 'time-signature-identification',
    grade: notation.grade,
    question: 'What is the time signature of the following bars?',
    answer: signature.label,
    correct: signature.label,
    options: optionsDisplay,
    optionExplanations,
    timeSignature: signature,
    explanation: signature.top === 5 || signature.top === 7
      ? `${signature.label} is irregular: its beats group in twos and threes${signature.top === 7 ? ', with one extra group of two' : ''}. Read the grouping across each bar, then match the total to the numerator. Do not assume the beats are all the same length.`
      : compound
      ? `${signature.label} has ${signature.top / 3} main beats, each grouping three ${signature.bottom === 8 ? 'quavers into a dotted crotchet' : 'crotchets into a dotted minim'}. Count the groups rather than treating every denominator note as a main beat; this is compound meter.`
      : `${signature.label}: the top number gives ${signature.top} beats per bar, and the bottom number means a ${signature.bottom === 4 ? 'crotchet' : signature.bottom === 2 ? 'minim' : 'quaver'} gets one beat. Add the note values in one bar to check the total. A common mistake is treating the top number as the note value; it counts beats.`,
    image: null,
    notation,
    userAnswer: null,
  };
}

function timeSignatureClass(signature) {
  if (signature.top === 5) return 'Irregular quintuple';
  if (signature.top === 7) return 'Irregular septuple';
  const compound = signature.top > 3 && signature.top % 3 === 0;
  const beats = compound ? signature.top / 3 : signature.top;
  return `${compound ? 'Compound' : 'Simple'} ${beats === 2 ? 'duple' : beats === 3 ? 'triple' : 'quadruple'}`;
}

function makeTimeSignatureClassificationQuestion() {
  const signature = randomFrom(TIME_SIGNATURES);
  const correct = timeSignatureClass(signature);
  const options = shuffle([correct, ...shuffle(TIME_SIGNATURE_CLASSES.filter((option) => option !== correct)).slice(0, 3)]);
  const optionExplanations = Object.fromEntries(options.filter((option) => option !== correct).map((option) => {
    const chosen = option.startsWith('Simple')
      ? 'Simple time has beats dividing into two equal parts.'
      : option.startsWith('Compound')
        ? 'Compound time has beats dividing into three equal parts.'
        : 'Irregular time groups its beats in twos and threes.';
    return [option, `${chosen} The shown ${signature.label} signature is ${correct.toLowerCase()}, because ${
      signature.top === 5 || signature.top === 7
        ? 'its numerator is grouped in twos and threes.'
        : signature.top > 3 && signature.top % 3 === 0
          ? `its ${signature.top} denominator-notes make ${signature.top / 3} main beats, each split into three.`
          : `its ${signature.top} beats each split into two.`
    }`];
  }));
  return {
    id: `time-classification-${signature.label}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'time-signatures',
    questionForm: 'time-signature-classification',
    grade: Math.max(CURRICULUM.questionFormGrades.timeSignatureClassification, signature.grade),
    answerType: 'time-classification',
    question: 'How is this time signature classified?',
    answer: correct,
    correct,
    options,
    optionExplanations,
    timeSignature: signature,
    explanation: `${signature.label} is ${correct.toLowerCase()}. ${signature.top === 5 || signature.top === 7
      ? `Its ${signature.top} beats are grouped in twos and threes${signature.top === 7 ? ', with one extra group of two' : ''}.`
      : signature.top > 3 && signature.top % 3 === 0
        ? `The numerator is greater than three and divisible by three, so the beats group in threes: ${signature.top / 3} main beats. That makes the meter compound.`
        : `The beat divides into two equal parts, so the meter is simple; ${signature.top} beats make it ${correct.toLowerCase().replace('simple ', '')}.`} A common mistake is calling any signature with a large numerator compound; check how each beat divides.`,
    image: null,
    notation: null,
    timeSignaturePrompt: signature,
    userAnswer: null,
  };
}

function makeAdvancedRhythmQuestion() {
  const examples = [
    {
      answer: 'A minim + a crotchet + a quaver (7 quavers)',
      question: 'What value is this note?',
      abc: 'X:1\nM:none\nL:1/8\nK:C\nV:1 clef=treble\nC7',
      explanation: 'A minim is 4 quavers. The first dot adds half its value (2 quavers); the second adds half of that (1 more). Total: 4 + 2 + 1 = 7 quavers. The 6-quaver distractor counts only one dot; 5 misses the second dot; 8 treats it as two minims.',
      options: ['A minim + a crotchet + a quaver (7 quavers)', 'A minim + a crotchet (6 quavers)', 'A minim + a quaver (5 quavers)', 'Two minims (8 quavers)'],
      optionExplanations: {
        'A minim + a crotchet (6 quavers)': 'That counts the minim and the first dot but misses the second dot, which adds one more quaver. The total is 7 quavers.',
        'A minim + a quaver (5 quavers)': 'That counts only the second dot and misses the first dot, worth 2 quavers. The total is 7 quavers.',
        'Two minims (8 quavers)': 'This treats the single double-dotted minim as two separate minims. Add the base value and both dots: 4 + 2 + 1 = 7 quavers.',
      },
    },
    {
      answer: 'Duplet',
      question: 'What rhythmic grouping is shown?',
      abc: 'X:1\nM:6/8\nL:1/8\nK:C\nV:1 clef=treble\n(2CD EFG',
      explanation: 'The bracketed 2 means two equal notes fit into the time normally occupied by three notes of that value. A triplet does the reverse comparison: three notes fit into the time of two. Count the notes inside the bracket, not the total notes in the bar.',
      options: ['Duplet', 'Triplet', 'Double-dotted rhythm', 'Syncopation'],
      optionExplanations: {
        Triplet: 'A triplet has three notes in the time normally occupied by two; the bracket here shows a duplet, with two notes in the time of three.',
        'Double-dotted rhythm': 'Dots change a note’s duration; they do not create the bracketed group of two equal notes shown here.',
        Syncopation: 'Syncopation shifts emphasis onto a normally weak beat; it does not describe the bracketed two-note division shown here.',
      },
    },
    {
      answer: 'A minim rest + a crotchet rest + a quaver rest (7 quavers)',
      question: 'What value is this rest?',
      abc: 'X:1\nM:none\nL:1/8\nK:C\nV:1 clef=bass\nz7',
      explanation: 'A minim rest is 4 quavers. Its first dot adds 2 and its second adds 1, so it lasts 4 + 2 + 1 = 7 quavers. The 6-quaver distractor counts only one dot; 5 misses the second dot; 8 treats it as two minims.',
      options: ['A minim rest + a crotchet rest + a quaver rest (7 quavers)', 'A minim rest + a crotchet rest (6 quavers)', 'A minim rest + a quaver rest (5 quavers)', 'Two minim rests (8 quavers)'],
      optionExplanations: {
        'A minim rest + a crotchet rest (6 quavers)': 'That counts the first dot but misses the second dot, which adds one more quaver. The double-dotted minim rest lasts 7 quavers.',
        'A minim rest + a quaver rest (5 quavers)': 'That misses the first dot, worth 2 quavers. Include both dots: 4 + 2 + 1 = 7 quavers.',
        'Two minim rests (8 quavers)': 'The notation is one double-dotted minim rest, not two separate minim rests. Its total is 7 quavers.',
      },
    },
    {
      answer: 'Two semibreves (8 crotchets)',
      question: 'What value is this note?',
      abc: 'X:1\nM:4/2\nL:1/8\nK:C\nV:1 clef=treble\nC16||',
      explanation: 'A breve lasts for two semibreves. Each semibreve is four crotchets, so the breve is 2 × 4 = 8 crotchets. One semibreve is half the value; three minims total only 6 crotchets.',
      options: ['Two semibreves (8 crotchets)', 'One semibreve (4 crotchets)', 'One minim (2 crotchets)', 'Three minims (6 crotchets)'],
      optionExplanations: {
        'One semibreve (4 crotchets)': 'A semibreve is half a breve. A breve lasts for two semibreves, or 8 crotchets.',
        'One minim (2 crotchets)': 'A minim is one quarter of a breve. The shown breve lasts for 8 crotchets.',
        'Three minims (6 crotchets)': 'Three minims total 6 crotchets, but a breve lasts for 8 crotchets.',
      },
    },
    {
      answer: 'Two semibreves (8 crotchets)',
      question: 'What value is this rest?',
      abc: 'X:1\nM:4/2\nL:1/8\nK:C\nV:1 clef=treble\nz16||',
      explanation: 'A breve rest lasts for two semibreves, or eight crotchets. One semibreve is half as long; three minims add up to six crotchets.',
      options: ['Two semibreves (8 crotchets)', 'One semibreve (4 crotchets)', 'One minim (2 crotchets)', 'Three minims (6 crotchets)'],
      optionExplanations: {
        'One semibreve (4 crotchets)': 'One semibreve rest is half a breve rest. A breve rest lasts for two semibreves, or 8 crotchets.',
        'One minim (2 crotchets)': 'A minim rest is one quarter of a breve rest. The shown breve rest lasts for 8 crotchets.',
        'Three minims (6 crotchets)': 'Three minim rests total 6 crotchets, but a breve rest lasts for 8 crotchets.',
      },
    },
  ];
  const example = randomFrom(examples);
  const optionExplanations = example.optionExplanations || {};
  return {
    id: `advanced-rhythm-${example.answer.replaceAll(' ', '-').toLowerCase()}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'time-signatures',
    questionForm: 'rhythm-value',
    grade: 4,
    answerType: 'rhythm-identification',
    question: example.question,
    answer: example.answer,
    correct: example.answer,
    options: shuffle(example.options),
    optionExplanations,
    explanation: example.explanation,
    image: null,
    notation: { abc: example.abc, alt: example.abc.includes('z') ? 'A rest in treble clef' : 'A note in treble clef' },
    userAnswer: null,
  };
}

const IRREGULAR_BEAT_ORDERS = {
  5: [[2, 3], [3, 2]],
  7: [[2, 2, 3], [2, 3, 2], [3, 2, 2]],
};

function irregularRhythmGroupingQuestions() {
  return ['5/8', '7/8', '5/4', '7/4'].flatMap((signature) => {
    const [top, bottom] = signature.split('/').map(Number);
    const orders = IRREGULAR_BEAT_ORDERS[top];
    return orders.flatMap((correct) => ['treble', 'bass'].map((clef) => renderRhythmGroupingQuestion({
      signature,
      grade: 5,
      clef,
      groupUnit: bottom === 8 ? 'quavers' : 'crotchets',
      correct,
      distractors: orders.filter((order) => order !== correct),
    })));
  });
}

function makeRhythmGroupingQuestion(maximumGrade) {
  const examples = maximumGrade >= 4
    ? [{ signature: '6/4', groupUnit: 'crotchets', correct: [3, 3], distractors: [[2, 2, 2], [4, 2], [2, 4]], grade: 4 }]
    : [
      { signature: '4/4', groupUnit: 'quavers', correct: [2, 2, 2, 2], distractors: [[4, 4], [3, 3, 2], [2, 3, 3]], grade: 3 },
      { signature: '6/8', groupUnit: 'quavers', correct: [3, 3], distractors: [[2, 2, 2], [2, 4], [4, 2]], grade: 3 },
    ];
  return renderRhythmGroupingQuestion(randomFrom(examples));
}

function renderRhythmGroupingQuestion(example) {
  const { clef = 'treble' } = example;
  const pitches = clef === 'bass' ? ['A', 'B', 'C', 'D', 'E', 'F', 'G'] : ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const [top, bottom] = example.signature.split('/').map(Number);
  const totalUnits = top * (8 / bottom);
  const noteDuration = example.groupUnit === 'quavers' ? '1' : '2';
  const noteCount = example.groupUnit === 'quavers' ? totalUnits : top;
  let noteIndex = 0;
  const groupedNotes = example.correct.map((groupSize) => {
    const notes = Array.from({ length: groupSize }, (_, positionInGroup) => {
      const accent = example.groupUnit === 'crotchets' && positionInGroup === 0 ? '!accent!' : '';
      const note = `${accent}${noteToAbc(pitches[noteIndex % pitches.length], clef === 'bass' && noteIndex % pitches.length < 2 ? 2 : clef === 'bass' ? 3 : 4)}${noteDuration}`;
      noteIndex += 1;
      return note;
    });
    // ABC spaces separate beam groups. Accents provide the same visual cue
    // where crotchets cannot be beamed.
    return notes.join('');
  }).join(' ');
  const label = (groups) => `${groups.join(' + ')} ${example.groupUnit}`;
  const answer = label(example.correct);
  const options = [answer, ...example.distractors.map(label)];
  const groupingCue = example.groupUnit === 'crotchets' ? 'accents' : 'beaming';
  const optionExplanations = Object.fromEntries(options.filter((option) => option !== answer).map((option) => {
    const chosenGroups = option.match(/\d+/g).map(Number);
    const mismatch = example.correct.findIndex((size, index) => chosenGroups[index] !== size);
    const difference = chosenGroups[mismatch]
      ? `Group ${mismatch + 1} has ${example.correct[mismatch]} ${example.groupUnit}, but your answer gives it ${chosenGroups[mismatch]}.`
      : `Count each of the ${example.correct.length} groups shown.`;
    return [option, `${difference} Follow the ${groupingCue} from left to right to get ${answer}.`];
  }));
  return {
    id: `rhythm-grouping-${example.signature}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'time-signatures',
    questionForm: 'rhythm-grouping',
    grade: example.grade,
    question: `What beat grouping is shown by the ${groupingCue} in this ${example.signature} bar?`,
    answer,
    correct: answer,
    options: shuffle(options),
    optionExplanations,
    explanation: `The ${groupingCue} ${groupingCue === 'beaming' ? 'shows' : 'show'} ${answer}. Count the ${example.groupUnit} in each group; together they make ${noteCount} ${example.groupUnit} in the bar. Other groupings can also be used in this meter, but they are not the grouping shown here.`,
    image: null,
    notation: { abc: `X:1\nM:${example.signature}\nL:1/8\nK:C\nV:1 clef=${clef}\n${groupedNotes}|]`, alt: `One bar of ${example.signature} with beat groups marked by ${groupingCue}` },
    userAnswer: null,
  };
}

function makeIrregularDivisionQuestion() {
  const example = randomFrom([
    { name: 'Quintuplet', abc: 'X:1\nM:4/4\nL:1/8\nK:C\nV:1 clef=treble\n(5:4:5CDEFG', explanation: 'Five quintuplet notes are played in the time of four ordinary notes of the same value.' },
    { name: 'Sextuplet', abc: 'X:1\nM:4/4\nL:1/8\nK:C\nV:1 clef=treble\n(6:4:6CDEFGA', explanation: 'Six sextuplet notes are played in the time of four ordinary notes of the same value.' },
  ]);
  const options = shuffle([example.name, ...['Duplet', 'Triplet', 'Quintuplet', 'Sextuplet'].filter((name) => name !== example.name).slice(0, 3)]);
  const divisionCount = example.name === 'Quintuplet' ? 5 : 6;
  const optionExplanations = Object.fromEntries(options.filter((option) => option !== example.name).map((option) => {
    const chosenCount = { Duplet: 2, Triplet: 3, Quintuplet: 5, Sextuplet: 6 }[option];
    return [option, `${option} divides the time into ${chosenCount} equal notes; the bracket shows ${divisionCount}, so this is a ${example.name.toLowerCase()}.`];
  }));
  return {
    id: `irregular-division-${example.name.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'time-signatures',
    questionForm: 'irregular-division',
    grade: CURRICULUM.questionFormGrades.irregularRhythm,
    question: 'What irregular division is shown?',
    answer: example.name,
    correct: example.name,
    options,
    optionExplanations,
    explanation: example.explanation,
    image: null,
    notation: { abc: example.abc, alt: 'Bar showing an irregular rhythmic division' },
    userAnswer: null,
  };
}

function restAnswerLabel(answer) {
  if (!answer) return '';
  const duration = REST_DURATIONS.find((candidate) => candidate.units === answer.units);
  return `${answer.dotted ? 'dotted ' : ''}${duration.name} rest`;
}

function formatRestAnswers(answer) {
  if (!answer) return '';
  let values;
  try { values = JSON.parse(answer); } catch (error) { return answer; }
  return values.map((value, index) => `Rest ${index + 1}: ${restAnswerLabel(value)}`).join('; ');
}

function makeRestIdentificationQuestion() {
  const signature = randomFrom(TIME_SIGNATURES);
  const clef = randomFrom(['treble', 'bass']);
  const groups = getTimeSignatureGroups(signature);
  const allowSemiquavers = signature.bottom === 8;
  const bars = Array.from({ length: 2 }, () => makeRestIdentificationBar(groups, clef, allowSemiquavers));
  let marker = 0;
  bars.forEach((bar) => bar.flat().filter((descriptor) => descriptor.missing).forEach((descriptor) => { descriptor.id = ++marker; }));
  const rests = bars.flat(2).filter((descriptor) => descriptor.missing).map((descriptor) => ({ ...restDurationFromValue(descriptor.value), id: descriptor.id }));
  const abcBars = bars.map((bar) => bar.map((group) => group.map((descriptor) => {
    if (!descriptor.missing) return descriptor.token;
    return `"${String.fromCharCode(9311 + descriptor.id)}"y${descriptor.value.duration}`;
  }).join('')).join(' '));
  const correct = JSON.stringify(rests.map(({ units, dotted }) => ({ units, dotted })));
  return {
    id: `rest-identification-${signature.label}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'time-signatures',
    questionForm: 'missing-rest',
    grade: signature.grade,
    answerType: 'rest-identification',
    question: 'What is the value of each missing rest?',
    answer: correct,
    correct,
    options: [],
    explanation: `${rests.map((rest, index) => `For blank ${index + 1}, use the surrounding beat grouping, then count its duration: ${restAnswerLabel(rest)}.`).join(' ')} A common mistake is counting only the visible notes across the whole bar; keep each blank in its beat group, and include any dot as half the note's undotted value.`,
    image: null,
    notation: {
      abc: `X:1\nM:${signature.label}\nL:1/8\nK:C\nV:1 clef=${clef}\n${abcBars.join('|')}||`,
      alt: `Two bars in ${signature.label} with numbered missing rests in ${clef} clef`,
      timeSignatureNotation: true,
      scale: 1.2,
      barCount: 2,
      lineBreaks: [2],
    },
    restCount: rests.length,
    userAnswer: null,
  };
}

function keySignatureValue(accidental, notes) {
  if (accidental === 'none') return 'none';
  const orderedNotes = Array.isArray(notes)
    ? notes
    : KEY_SIGNATURE_ORDERS[accidental].filter((note) => notes.has(note));
  return `${accidental}:${orderedNotes.join(',')}`;
}

function formatKeySignatureAnswer(answer) {
  if (!answer || answer === 'none') return 'No sharps or flats';
  const [accidental, noteList] = answer.split(':');
  const symbol = accidental === 'sharp' ? '♯' : '♭';
  return noteList ? noteList.split(',').map((note) => `${note}${symbol}`).join(', ') : 'No accidentals selected';
}

function makeKeySignatureQuestion() {
  const signature = randomFrom(KEY_SIGNATURES);
  const notes = new Set(signature.notes);
  const correct = keySignatureValue(signature.accidental, notes);
  return {
    id: `key-signature-${signature.key.replaceAll('♯', 'sharp').replaceAll('♭', 'flat').replaceAll(' ', '-')}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'key-signatures',
    grade: signature.grade,
    questionForm: 'key-signature-builder',
    answerType: 'key-signature',
    question: `Give the key signature for ${signature.key}.`,
    answer: correct,
    correct,
    options: [],
    explanation: signature.accidental === 'none'
      ? `${signature.key} has no sharps or flats. Start from C major/A minor, which has an empty key signature.`
      : `${signature.key} has ${formatKeySignatureAnswer(correct)}. Add them in the standard ${signature.accidental} order (${(signature.accidental === 'sharp' ? KEY_SIGNATURE_ORDERS.sharp : KEY_SIGNATURE_ORDERS.flat).join(', ')}), stopping after ${signature.notes.length}. A common mistake is selecting the right number of accidentals in the wrong order or adding them to the wrong note letters.`,
    image: null,
    notation: null,
    userAnswer: null,
  };
}

function scaleNoteWithAccidental(note, useKeySignature, signatureNotes) {
  // A key signature supplies a single sharp/flat. Keep explicit notation when
  // the scale needs a natural or a double accidental on that letter.
  if (useKeySignature && signatureNotes.includes(note[0])
      && (note === `${note[0]}#` || note === `${note[0]}b`)) return note[0];
  return note;
}

function raiseMinorScaleNote(note) {
  if (note.endsWith('bb')) return `${note[0]}b`;
  if (note.endsWith('b')) return note[0];
  if (note.endsWith('##') || note.endsWith('x')) return note;
  if (note.endsWith('#')) return `${note}#`;
  return `${note}#`;
}

function makeScaleNotation(scale, direction, clef, useKeySignature) {
  const ascendingNotes = scale.notes;
  const descendingNotes = scale.type === 'melodic-minor' ? scale.naturalNotes : ascendingNotes;
  const sourceNotes = direction === 'ascending' ? ascendingNotes : [...descendingNotes].reverse();
  let octave = (clef === 'treble' ? 4 : 3) + (direction === 'descending' ? 1 : 0);
  const notes = sourceNotes.map((note, index) => {
    if (index > 0) {
      const previousLetter = NOTE_LETTERS.indexOf(sourceNotes[index - 1][0]);
      const currentLetter = NOTE_LETTERS.indexOf(note[0]);
      if (direction === 'ascending' && currentLetter <= previousLetter) octave += 1;
      if (direction === 'descending' && currentLetter >= previousLetter) octave -= 1;
    }
    const pitch = useKeySignature ? chordNoteToAbc(note, octave, scale.signature) : noteToAbc(note, octave);
    return `${pitch}4`;
  });
  const key = useKeySignature ? scale.key : 'C';
  return {
    abc: `X:1\nM:none\nL:1/4\nK:${key}\nV:1 clef=${clef}\n${notes.join(' ')}`,
    alt: `Scale passage in ${clef} clef${useKeySignature ? ' with a key signature' : ' with written accidentals'}`,
  };
}

function makeScaleQuestion({
  base = randomFrom(SCALE_TEMPLATES),
  type = Math.random() < 0.5 ? 'major' : randomFrom(['harmonic-minor', 'melodic-minor']),
  direction = randomFrom(['ascending', 'descending']),
  clef = randomFrom(['treble', 'bass']),
  useKeySignature = Math.random() < 0.5,
} = {}) {
  const isMajor = type === 'major';
  const [majorName, majorKey, majorNotes] = base.major;
  const [minorName, minorKey, naturalMinorNotes] = base.minor;
  const signature = KEY_SIGNATURES.find(({ key }) => key === majorName);
  const scaleGrade = isMajor
    ? CURRICULUM.keyGrades[majorName]
    : Math.max(type === 'melodic-minor' ? 3 : 2, CURRICULUM.keyGrades[minorName]);
  const minorTonic = minorName.replace(/ minor$/, '');
  const minorQuality = type === 'harmonic-minor' ? 'harmonic minor' : 'melodic minor';
  const minorEquivalent = `${minorTonic} ${randomFrom(['harmonic minor', 'melodic minor'])}`;
  const scale = isMajor
    ? { name: majorName, answer: majorName, equivalent: minorEquivalent, key: majorKey, notes: majorNotes, naturalNotes: majorNotes, signature, type }
    : {
      name: `${minorTonic} ${minorQuality}`,
      answer: `${minorTonic} ${minorQuality}`,
      equivalent: majorName,
      key: minorKey,
      notes: naturalMinorNotes.map((note, index) => {
        const harmonic = type === 'harmonic-minor' && index === 6;
        const melodic = type === 'melodic-minor' && index >= 5 && index <= 6;
        if (harmonic || melodic) {
          return raiseMinorScaleNote(note);
        }
        return note;
      }),
      naturalNotes: naturalMinorNotes,
      signature,
      type,
    };
  const relativeOption = isMajor ? minorEquivalent : majorName;
  const parallelOption = isMajor
    ? `${majorName.replace(/ major$/, '')} ${randomFrom(['harmonic minor', 'melodic minor'])}`
    : `${minorTonic} major`;
  const eligibleOptions = SCALE_QUESTIONS.filter(({ grade, answer }) => grade <= scaleGrade && answer !== scale.answer).map(({ answer }) => answer);
  const relatedOptions = [relativeOption, parallelOption].filter((option) => eligibleOptions.includes(option));
  const options = shuffle([scale.answer, ...relatedOptions,
    ...shuffle(eligibleOptions.filter((option) => !relatedOptions.includes(option))).slice(0, 3 - relatedOptions.length)]);
  const optionExplanations = Object.fromEntries(options.filter((option) => option !== scale.answer).map((option) => {
    if (option === relativeOption) return [option, `${option} is the relative key: it shares the key signature but has a different tonic. Identify this passage from its tonic and half-step pattern; it is ${scale.answer}.`];
    if (option === parallelOption) return [option, `${option} is the parallel key: it shares the tonic but has a different mode and key signature. Check the raised degrees shown; this passage is ${scale.answer}.`];
    return [option, `${option} has a different tonic or scale pattern. In the shown ${direction} passage, check the semitone pattern and any raised sixth or seventh; it is ${scale.answer}.`];
  }));
  return {
    id: `scale-identification-${Math.random().toString(36).slice(2, 8)}`,
    category: 'key-signatures',
    grade: scaleGrade,
    questionForm: 'scale-identification',
    answerType: 'scale-identification',
    question: 'Identify this scale.',
    answer: scale.answer,
    correct: scale.answer,
    options,
    optionExplanations,
    explanation: scaleIdentificationExplanation(scale, direction,
      relatedOptions.includes(relativeOption) ? relativeOption : null,
      relatedOptions.includes(parallelOption) ? parallelOption : null),
    image: null,
    notation: makeScaleNotation(scale, direction, clef, useKeySignature),
    userAnswer: null,
  };
}

function makeMelodyKeyQuestion() {
  const base = randomFrom(SCALE_TEMPLATES);
  const isMajor = Math.random() < 0.5;
  const [majorName, majorKey, majorNotes] = base.major;
  const [minorName, minorKey, naturalMinorNotes] = base.minor;
  const tonic = (isMajor ? majorNotes : naturalMinorNotes)[0];
  const targetKey = isMajor ? majorName : minorName;
  const relativeKey = isMajor ? minorName : majorName;
  const parallelKey = `${formatPitchName(tonic)} ${isMajor ? 'minor' : 'major'}`;
  const availableKeys = KEY_SIGNATURES.filter(({ grade }) => grade <= CURRICULUM.keyGrades[targetKey]).map(({ key }) => key);
  const scaleNotes = isMajor
    ? majorNotes
    : naturalMinorNotes.map((note, index) => (index === 6 ? raiseMinorScaleNote(note) : note));
  const leadingNote = scaleNotes[6];

  const options = [targetKey];
  [relativeKey, parallelKey].forEach((candidate) => {
    if (options.length < 4 && availableKeys.includes(candidate) && !options.includes(candidate)) options.push(candidate);
  });
  shuffle(availableKeys.filter((candidate) => !options.includes(candidate))).some((candidate) => {
    options.push(candidate);
    return options.length === 4;
  });

  // Two short phrases end with a dominant–leading-note–tonic cadence. The
  // raised seventh in minor provides a clear tonal clue while the relative
  // major remains a plausible distractor because it shares the key signature.
  const events = [
    { degree: 0, duration: '2' }, { degree: 2, duration: '' }, { degree: 4, duration: '' },
    { degree: 3, duration: '' }, { degree: 4, duration: '2' }, { degree: 5, duration: '' },
    { degree: 4, duration: '' }, { degree: 2, duration: '' }, { degree: 1, duration: '' },
    { degree: 3, duration: '' }, { degree: 4, duration: '' }, { degree: 6, duration: '' }, { degree: 7, duration: '2' },
  ];
  const clef = randomFrom(['treble', 'bass']);
  const tonicLetterIndex = NOTE_LETTERS.indexOf(tonic[0]);
  const baseOctave = randomFrom(SAFE_ROOT_OCTAVES[clef][tonic[0]]);
  const eventBars = [];
  let currentBar = [];
  let currentBarUnits = 0;
  events.forEach((event) => {
    if (currentBarUnits === 8) {
      eventBars.push(currentBar);
      currentBar = [];
      currentBarUnits = 0;
    }
    currentBar.push(event);
    currentBarUnits += event.duration === '2' ? 2 : 1;
  });
  if (currentBar.length) eventBars.push(currentBar);

  // ABC spaces start a new beam group. Pair adjacent quavers only when they
  // fill the same crotchet beat in 4/4; keep barlines and beat boundaries clear.
  const abcBars = eventBars.map((bar) => {
    const carriedAccidentals = new Set();
    const abcForEvent = (event) => {
      const note = scaleNotes[event.degree];
      const octave = baseOctave + Math.floor((tonicLetterIndex + event.degree) / NOTE_LETTERS.length);
      const accidentalKey = `${note[0]}${octave}`;
      const hasAccidental = note.length > 1;
      const accidentalPrefix = !hasAccidental && carriedAccidentals.has(accidentalKey) ? '=' : '';
      if (hasAccidental) carriedAccidentals.add(accidentalKey);
      else carriedAccidentals.delete(accidentalKey);
      return `${accidentalPrefix}${noteToAbc(note, octave)}${event.duration}`;
    };
    const groups = [];
    let beatPosition = 0;
    for (let index = 0; index < bar.length;) {
      const event = bar[index];
      const next = bar[index + 1];
      if (event.duration === '' && beatPosition % 2 === 0 && next?.duration === '') {
        groups.push(`${abcForEvent(event)}${abcForEvent(next)}`);
        beatPosition += 2;
        index += 2;
      } else {
        groups.push(abcForEvent(event));
        beatPosition += event.duration === '2' ? 2 : 1;
        index += 1;
      }
    }
    return groups.join(' ');
  });

  const optionExplanations = Object.fromEntries(options.filter((option) => option !== targetKey).map((option) => {
    if (option === relativeKey) {
      return [option, `${option} shares the key signature, but the melody ends on ${formatPitchName(tonic)} after ${formatPitchName(leadingNote)} resolves upward by a semitone. That cadence centres the melody on ${targetKey}.`];
    }
    if (option === parallelKey) {
      return [option, `${option} shares the tonic, but its mode has a different third. The melody's ${isMajor ? 'major' : 'minor'} third and leading-note cadence point to ${targetKey}.`];
    }
    return [option, `${option} does not fit the melody's pitch collection and cadence. The final ${formatPitchName(leadingNote)}–${formatPitchName(tonic)} resolution identifies ${targetKey}.`];
  }));

  return {
    id: `melody-key-${targetKey}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'key-signatures',
    questionForm: 'melody-key-identification',
    answerType: 'melody-key-identification',
    grade: Math.max(CURRICULUM.questionFormGrades.melodyKeyIdentification, CURRICULUM.keyGrades[targetKey]),
    question: 'Which key is this melody in?',
    answer: targetKey,
    correct: targetKey,
    options: shuffle(options),
    optionExplanations,
    explanation: `The melody ends on ${formatPitchName(tonic)}, approached by ${formatPitchName(leadingNote)}, the leading note a semitone below it. This cadence and the other notes fit ${targetKey}. The relative key ${relativeKey} shares its key signature, so use the melody's tonal centre—not the signature alone—to tell them apart.`,
    image: null,
    notation: {
      abc: `X:1\nM:4/4\nL:1/8\nK:C\nV:1 clef=${clef}\n${abcBars.join('|')}||`,
      alt: `Two-bar melody in ${clef} clef, without a key signature`,
    },
    userAnswer: null,
  };
}

function makeScaleDegreeQuestion() {
  const template = randomFrom(SCALE_TEMPLATES);
  const [keyName, key, notes] = template.major;
  const degreeNames = ['Tonic', 'Supertonic', 'Mediant', 'Subdominant', 'Dominant', 'Submediant', 'Leading note'];
  const degree = Math.floor(Math.random() * 7);
  const note = notes[degree];
  const options = shuffle([degreeNames[degree], ...shuffle(degreeNames.filter((name) => name !== degreeNames[degree])).slice(0, 3)]);
  const optionExplanations = Object.fromEntries(options.filter((option) => option !== degreeNames[degree]).map((option) => {
    const chosenDegree = degreeNames.indexOf(option);
    return [option, `${option} is scale degree ${chosenDegree + 1} (${formatPitchName(notes[chosenDegree])}) in ${keyName}; the note shown is ${formatPitchName(note)}, scale degree ${degree + 1}, the ${degreeNames[degree].toLowerCase()}.`];
  }));
  const clef = randomFrom(['treble', 'alto', 'bass']);
  const octave = randomFrom(SAFE_ROOT_OCTAVES[clef][note[0]]);
  return {
    id: `scale-degree-${key}-${degree}-${Math.random().toString(36).slice(2, 8)}`,
    category: 'key-signatures',
    grade: Math.max(CURRICULUM.questionFormGrades.scaleDegree, CURRICULUM.keyGrades[keyName]),
    questionForm: 'scale-degree',
    question: `What is the technical name of this note in ${keyName}?`,
    answer: degreeNames[degree],
    correct: degreeNames[degree],
    options,
    optionExplanations,
    explanation: `Read the note as ${formatPitchName(note)} using the clef and key signature, then count scale notes from the tonic of ${keyName}: ${notes.map(formatPitchName).join(' – ')}. ${formatPitchName(note)} is degree ${degree + 1}, the ${degreeNames[degree].toLowerCase()}. A common mistake is counting from the note shown instead of from the tonic.`,
    image: null,
    notation: { abc: `X:1\nM:none\nL:1/4\nK:${key}\nV:1 clef=${clef}\n${noteToAbc(scaleNoteWithAccidental(note, true, notes.filter((scaleNote) => scaleNote.length > 1).map((scaleNote) => scaleNote[0])), octave)}4`, alt: `Single note in ${clef} clef with the key signature of ${keyName}` },
    userAnswer: null,
  };
}

function makeChromaticScaleQuestion() {
  const chromaticNotes = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B', 'C'];
  const notationNotes = chromaticNotes.map((note, index) => `${noteToAbc(note, index === chromaticNotes.length - 1 ? 5 : 4)}2`);
  const correct = 'Chromatic scale';
  const options = shuffle([correct, 'C major scale', 'C harmonic minor scale', 'C melodic minor scale']);
  const optionExplanations = Object.fromEntries(options.filter((option) => option !== correct).map((option) => [
    option,
    `${option} is diatonic and uses a scale pattern with whole-tone steps. This passage moves by semitone through all 12 pitch steps, so it is a chromatic scale.`,
  ]));
  return {
    id: `chromatic-scale-${Math.random().toString(36).slice(2, 8)}`,
    category: 'key-signatures',
    grade: CURRICULUM.questionFormGrades.chromaticScale,
    questionForm: 'chromatic-scale',
    question: 'Identify this scale.',
    answer: correct,
    correct,
    options,
    optionExplanations,
    explanation: 'Read from the first C to the next C: each of the 12 steps moves by one semitone and uses each pitch in order. A common mistake is skipping a natural half-step between E–F or B–C; these still occupy separate steps in the chromatic scale.',
    image: null,
    notation: { abc: `X:1\nM:none\nL:1/8\nK:C\nV:1 clef=treble\n${notationNotes.join(' ')}`, alt: 'A sequence of notes spanning one octave' },
    userAnswer: null,
  };
}

function sampleQuestions(questions, count) {
  return shuffle(uniqueQuestions(questions)).slice(0, count).map((question) => ({ ...question }));
}

// Ignore answer choices and runtime metadata when identifying a question. This
// prevents the same prompt/notation from being selected twice, even when it
// was generated in different grade pools.
function questionIdentity(question) {
  return stableQuestionSnapshot(question);
}

function uniqueQuestions(questions) {
  const seen = new Set();
  return questions.filter((question) => {
    const identity = questionIdentity(question);
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

function selectQuestionsByGrade(candidates, questionCount, maximumGrade, diversityKey = null) {
  return selectBalancedQuestionsByGrade(candidates, questionCount, maximumGrade, diversityKey);
}

function selectBalancedQuestionsByGrade(candidates, questionCount, maximumGrade, diversityKey = null) {
  const eligible = candidates.map(ensureQuestionMetadata).filter((question) => question.grade <= maximumGrade);
  if (!eligible.length) return [];
  const focusGrade = eligible.some((question) => question.grade === maximumGrade)
    ? maximumGrade
    : Math.max(...eligible.map((question) => question.grade));
  const focusPool = uniqueQuestions(eligible.filter((question) => question.grade === focusGrade));
  const lowerPool = uniqueQuestions(eligible.filter((question) => question.grade < focusGrade));
  const focusCount = lowerPool.length ? Math.ceil(questionCount / 2) : questionCount;
  const selectedIdentities = new Set();
  const diversityCounts = new Map();
  const selectBand = (pool, count) => {
    const selected = [];
    const formCounts = new Map();
    while (selected.length < count) {
      let availablePool = pool.filter((question) => !selectedIdentities.has(questionIdentity(question)));
      if (!availablePool.length) break;
      if (diversityKey) {
        // Keep Perfect Unison available, but never repeat it within one test.
        // For the other intervals, draw from the least-used interval type first.
        const withoutRepeatedUnisons = availablePool.filter((question) => (
          diversityKey(question) !== 'P1' || (diversityCounts.get('P1') || 0) === 0
        ));
        if (withoutRepeatedUnisons.length) availablePool = withoutRepeatedUnisons;
        const leastUsedIntervalCount = Math.min(...availablePool.map((question) => diversityCounts.get(diversityKey(question)) || 0));
        availablePool = availablePool.filter((question) => (diversityCounts.get(diversityKey(question)) || 0) === leastUsedIntervalCount);
      }
      const availableForms = [...new Set(availablePool.map((question) => question.questionForm || 'default'))];
      const leastUsed = Math.min(...availableForms.map((form) => formCounts.get(form) || 0));
      const forms = availableForms.filter((form) => (formCounts.get(form) || 0) === leastUsed);
      const choice = randomFrom(availablePool.filter((question) => forms.includes(question.questionForm || 'default')));
      selected.push({ ...choice });
      selectedIdentities.add(questionIdentity(choice));
      const form = choice.questionForm || 'default';
      formCounts.set(form, (formCounts.get(form) || 0) + 1);
      if (diversityKey) {
        const key = diversityKey(choice);
        diversityCounts.set(key, (diversityCounts.get(key) || 0) + 1);
      }
    }
    return selected;
  };
  const selected = [
    ...selectBand(focusPool, focusCount),
    ...selectBand(lowerPool, questionCount - focusCount),
  ];
  // If one grade band has fewer unique questions than its target, top up from
  // the other eligible questions without ever reusing a question identity.
  const remaining = uniqueQuestions(eligible).filter((question) => !selectedIdentities.has(questionIdentity(question)));
  selected.push(...selectBand(remaining, questionCount - selected.length));
  return shuffle(selected).slice(0, questionCount);
}

function runtimeQuestionPool(makeQuestion, count) {
  return Array.from({ length: Math.max(80, count * 16) }, makeQuestion);
}

function createMusicInContextTest(questionCount, maximumGrade, recentQuestionIds = []) {
  const sets = musicInContextSets().filter((set) => set[0].grade <= maximumGrade);
  const grades = [...new Set(sets.map((set) => set[0].grade))].sort((a, b) => b - a);
  const selected = [];
  const seen = new Set();
  const recent = new Set(recentQuestionIds);
  let remaining = questionCount;
  const take = (pool, count) => {
    let taken = 0;
    const blocks = shuffle(pool).map((set) => ({
      questions: shuffle(set).sort((a, b) => Number(recent.has(ensureQuestionMetadata(a).questionId))
        - Number(recent.has(ensureQuestionMetadata(b).questionId))),
      selected: [],
    }));
    // Spread observations across extracts before returning to the same score.
    for (let round = 0; blocks.some((block) => round < block.questions.length) && taken < count; round += 1) {
      const candidates = blocks.filter((block) => block.questions[round]);
      candidates.sort((a, b) => Number(recent.has(ensureQuestionMetadata(a.questions[round]).questionId))
        - Number(recent.has(ensureQuestionMetadata(b.questions[round]).questionId)));
      for (const block of candidates) {
        if (taken >= count) break;
        const question = block.questions[round];
        if (!question) continue;
        const identity = questionIdentity(question);
        if (seen.has(identity)) continue;
        seen.add(identity);
        block.selected.push(question);
        taken += 1;
      }
    }
    selected.push(...blocks.filter((block) => block.selected.length).map((block) => block.selected));
    return taken;
  };
  grades.forEach((grade, index) => {
    const lowerGrades = grades.length - index - 1;
    const target = lowerGrades === 0 ? remaining
      : Math.max(0, Math.min(Math.ceil(remaining / 2), remaining - Math.min(lowerGrades, remaining)));
    remaining -= take(sets.filter((set) => set[0].grade === grade), target);
  });
  if (remaining > 0) take(sets, remaining);
  // Keep questions about the same extract together.
  return shuffle(selected).flat().map((question) => ensureQuestionMetadata({
    ...question,
    options: shuffle(question.options),
  }));
}

function createTermsTest(questionCount, maximumGrade) {
  const candidates = Object.keys(BANK).map(Number).flatMap((grade) => BANK[grade].map((entry) => makeQuestion(grade, entry)));
  if (maximumGrade >= 5) candidates.push(...ornamentQuestions(shuffle));
  return selectQuestionsByGrade(candidates, questionCount, maximumGrade);
}

function createIntervalsTest(questionCount, maximumGrade) {
  const syllabus = syllabusIntervalCandidates();
  const numberCandidates = syllabus.filter(({ numberGrade }) => numberGrade && numberGrade <= maximumGrade);
  const eligible = syllabus.filter(({ grade }) => grade <= maximumGrade);
  const candidates = numberCandidates.flatMap((candidate) => [
    makeNumberIntervalQuestion(candidate),
    makeNumberIntervalQuestion(candidate),
  ]);
  if (maximumGrade >= 3) {
    candidates.push(...eligible.flatMap((candidate) => [
      makeIntervalRecognitionQuestion(candidate),
      makeIntervalQuestion(candidate.root, candidate.interval, candidate.grade, {
        ...intervalStaff(candidate.root, candidate.upper, candidate.interval.steps, candidate.grade),
        key: candidate.key,
      }),
    ]));
  }
  if (maximumGrade >= 5) {
    const freeIntervals = intervalRootCandidates().flatMap(({ note: root }) => window.ABRSM_INTERVALS
      .filter((interval) => interval.grade === 5 && !['aug1', 'dim2'].includes(interval.id))
      .map((interval) => ({ root, interval, upper: spellIntervalAbove(root, interval), grade: 5 }))
      .filter(({ upper }) => upper));
    candidates.push(
      ...runtimeQuestionPool(() => makeIntervalRecognitionQuestion(randomFrom(freeIntervals)), questionCount),
      ...runtimeQuestionPool(() => {
        const { root, interval } = randomFrom(freeIntervals);
        return makeIntervalQuestion(root, interval, 5);
      }, questionCount),
      ...runtimeQuestionPool(makeCompoundIntervalRecognitionQuestion, questionCount),
    );
  }
  return selectQuestionsByGrade(candidates, questionCount, maximumGrade, (question) => (
    `${question.questionForm === 'compound-interval-identification' ? 'compound-' : ''}${question.questionForm === 'interval-number' ? question.interval.number : question.interval.id}`
  ));
}

function createPitchesTest(questionCount, maximumGrade) {
  const makers = [makePitchQuestion, makePitchQuestion, makeEnharmonicQuestion, makeInstrumentTranspositionQuestion,
    () => makeClefTranspositionQuestion(maximumGrade)];
  const melodies = maximumGrade >= 5 ? instrumentMelodyQuestions() : [];
  return selectQuestionsByGrade([...melodies, ...runtimeQuestionPool(() => randomFrom(makers)(), questionCount)], questionCount, maximumGrade);
}

function createTonicTriadsTest(questionCount, maximumGrade) {
  const builders = SCALE_TEMPLATES.flatMap((template) => [template.major, template.minor].flatMap((scale) => {
    if (CURRICULUM.keyGrades[scale[0]] > maximumGrade) return [];
    const degrees = maximumGrade >= 5 ? [1, 2, 4, 5] : maximumGrade === 4 ? [1, 4, 5] : [1];
    return degrees.flatMap((degree) => ['treble', 'bass'].flatMap((clef) => {
      const modes = degree === 1 ? ['key-signature', 'written-accidentals'] : ['written-accidentals'];
      return modes.map((mode) => makeTonicTriadQuestion(degree, template, scale, mode, clef));
    }));
  }));
  const advanced = maximumGrade === 5
    ? [makeChordFunctionLabelingQuestion, makeTriadInversionQuestion, makeCadenceQuestion, makeCadenceChordChoiceQuestion]
      .flatMap((maker) => runtimeQuestionPool(maker, questionCount))
    : [];
  return selectQuestionsByGrade([...builders, ...advanced], questionCount, maximumGrade);
}

function createTimeSignaturesTest(questionCount, maximumGrade) {
  const makers = [makeTimeSignatureQuestion, makeRestIdentificationQuestion, makeTimeSignatureClassificationQuestion,
    makeAdvancedRhythmQuestion, makeIrregularDivisionQuestion, () => makeRhythmGroupingQuestion(maximumGrade)];
  const irregularGrouping = maximumGrade >= 5 ? irregularRhythmGroupingQuestions() : [];
  const candidates = [
    ...barlinePlacementQuestions(maximumGrade),
    ...irregularGrouping,
    ...runtimeQuestionPool(() => randomFrom(makers)(), questionCount),
  ];
  return selectQuestionsByGrade(candidates, questionCount, maximumGrade);
}

function createKeySignaturesTest(questionCount, maximumGrade) {
  const makers = [makeKeySignatureQuestion, makeScaleQuestion, makeMelodyKeyQuestion, makeScaleDegreeQuestion, makeChromaticScaleQuestion];
  const candidates = [...accidentalSelectionQuestions(), ...makers.flatMap((maker) => runtimeQuestionPool(maker, questionCount))];
  return selectBalancedQuestionsByGrade(candidates, questionCount, maximumGrade);
}

function serializeTriadSelection(signature, selections, useWrittenAccidentals) {
  const pitch = ({ letter, octave, accidental }) => octave * 12 + NATURAL_PITCH_CLASSES[letter]
    + (useWrittenAccidentals ? accidentalSemitones(letter + (accidental || '')) : 0);
  const notes = [...selections].sort((a, b) => pitch(a) - pitch(b))
    .map(({ letter, accidental }) => letter + (useWrittenAccidentals ? accidental || '' : ''));
  return JSON.stringify({ signature, notes });
}

function isCorrectTriadAnswer(selected, correct) {
  if (!selected || !correct) return false;
  try {
    const played = JSON.parse(selected);
    const expected = JSON.parse(correct);
    return played.signature === expected.signature
      && played.notes.length === expected.notes.length
      && played.notes[0] === expected.notes[0]
      && expected.notes.every((note) => played.notes.includes(note));
  } catch {
    return false;
  }
}

function formatTonicTriadAnswer(answer) {
  if (!answer) return '';
  let value;
  try { value = JSON.parse(answer); } catch (error) { return answer; }
  const signature = value.signature === 'none' ? 'No key signature' : formatKeySignatureAnswer(value.signature);
  return `${signature}; notes: ${value.notes.map(formatPitchName).join(', ')}`;
}

function formatChordFunctionAnswer(answer) {
  if (answer === null || answer === undefined || answer === '') return '';
  let labels = answer;
  if (typeof labels === 'string') {
    try { labels = JSON.parse(labels); } catch (error) { return labels; }
  }
  return Array.isArray(labels)
    ? labels.map((label, index) => `Chord ${index + 1}: ${label || '—'}`).join(' · ')
    : String(labels);
}

export {
  CURRICULUM,
  REST_DURATIONS,
  SCALE_TEMPLATES,
  makeScaleQuestion,
  createIntervalsTest,
  createKeySignaturesTest,
  createMusicInContextTest,
  createPitchesTest,
  createTermsTest,
  createTimeSignaturesTest,
  createTonicTriadsTest,
  formatChordFunctionAnswer,
  formatKeySignatureAnswer,
  formatPitchName,
  formatRestAnswers,
  formatTonicTriadAnswer,
  isCorrectTriadAnswer,
  serializeTriadSelection,
  keySignatureValue,
};
