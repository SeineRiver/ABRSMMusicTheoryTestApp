import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

globalThis.window = {};
await import('../interval-matrix.js');
const engine = await import('../js/quiz-engine.js');

const generators = {
  terms: engine.createTermsTest,
  intervals: engine.createIntervalsTest,
  pitches: engine.createPitchesTest,
  'tonic-triads': engine.createTonicTriadsTest,
  'time-signatures': engine.createTimeSignaturesTest,
  'key-signatures': engine.createKeySignaturesTest,
};

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function withSeed(seed, callback) {
  const originalRandom = Math.random;
  Math.random = seededRandom(seed);
  try { return callback(); } finally { Math.random = originalRandom; }
}

test('all question categories stay within the selected grade and have coherent answer data', () => {
  for (const [category, generate] of Object.entries(generators)) {
    for (let grade = 1; grade <= 5; grade += 1) {
      const questions = withSeed(grade * 100 + category.length, () => generate(15, grade));
      for (const question of questions) {
        assert.ok(question.grade >= 1 && question.grade <= grade,
          `${category}: Grade ${question.grade} question leaked into Grade ${grade}`);
        assert.equal(question.correct, question.answer,
          `${category}/${question.questionForm}: answer and correct fields differ`);
        if (question.options?.length) {
          assert.ok(question.options.includes(question.correct),
            `${category}/${question.questionForm}: correct answer missing from options`);
        } else {
          assert.ok(question.answerType, `${category}/${question.questionForm}: no options or interactive answer type`);
        }
        if (question.notation) {
          assert.match(question.notation.abc, /^X:1\n/,
            `${category}/${question.questionForm}: notation is missing its ABC header`);
          assert.ok(question.notation.alt?.trim(),
            `${category}/${question.questionForm}: notation is missing alternative text`);
        }
        if (question.image) {
          assert.ok(existsSync(new URL(`../${question.image}`, import.meta.url)),
            `${category}/${question.questionForm}: missing image ${question.image}`);
        }
      }
    }
  }
});

test('Grade 5 key-signature questions include raised double-sharp minor scale notation', () => {
  const questions = [];
  for (let seed = 1; seed <= 30; seed += 1) {
    questions.push(...withSeed(seed, () => engine.createKeySignaturesTest(15, 5)));
  }
  const scales = questions.filter((question) => question.questionForm === 'scale-identification');
  assert.ok(scales.length > 0, 'generator produced no scale identification questions');
  assert.ok(scales.some((question) => /\^\^F/.test(question.notation.abc)),
    'G♯ harmonic minor should spell its raised seventh as F double sharp');
  assert.ok(scales.some((question) => /\^\^C/.test(question.notation.abc)),
    'D♯ harmonic minor should spell its raised seventh as C double sharp');
});

test('Grade 4 interval questions exclude chromatic qualities introduced at Grade 5', () => {
  const gradeFour = withSeed(404, () => engine.createIntervalsTest(15, 4));
  const gradeFive = withSeed(505, () => engine.createIntervalsTest(15, 5));
  const gradeFiveOnly = new Set(['aug1', 'dim2', 'aug3', 'dim3', 'aug6', 'dim6', 'aug7', 'aug8', 'dim8']);
  assert.ok(gradeFour.length > 0, 'Grade 4 interval pool should not be empty');
  assert.ok(gradeFour.every((question) => !gradeFiveOnly.has(question.interval?.id)),
    'Grade 4 interval set contains a Grade 5 chromatic interval');
  assert.ok(gradeFive.some((question) => gradeFiveOnly.has(question.interval?.id)),
    'Grade 5 interval pool should include Grade 5 chromatic qualities');
});

test('applied clef, rhythm-grouping, and cadence-chord question types are generated at the intended grades', () => {
  const collect = (generate, grade) => Array.from({ length: 24 }, (_, index) =>
    withSeed(grade * 1000 + index, () => generate(15, grade))).flat();
  const clefQuestions = collect(engine.createPitchesTest, 3).filter((question) => question.questionForm === 'clef-transposition');
  const rhythmQuestions = [3, 4, 5].flatMap((grade) => collect(engine.createTimeSignaturesTest, grade)
    .filter((question) => question.questionForm === 'rhythm-grouping'));
  const chordQuestions = collect(engine.createTonicTriadsTest, 5)
    .filter((question) => question.questionForm === 'cadence-chord-choice');

  assert.ok(clefQuestions.length, 'Grade 3 pitch tests should include clef transposition');
  assert.ok(new Set(clefQuestions.map((question) => question.correct)).size > 1,
    'clef transposition should not always put the correct notation in option A');
  assert.ok(rhythmQuestions.some((question) => question.grade === 3));
  assert.ok(rhythmQuestions.some((question) => question.grade === 4));
  assert.ok(rhythmQuestions.some((question) => question.grade === 5));
  assert.ok(chordQuestions.length, 'Grade 5 triad tests should include chord choices in a melody');
  for (const question of [...clefQuestions, ...rhythmQuestions, ...chordQuestions]) {
    assert.ok(question.explanation.length > 40);
    assert.ok(question.notation?.abc);
    assert.ok(question.options.includes(question.correct));
    if (question.questionForm === 'clef-transposition') {
      assert.equal(Object.keys(question.optionNotations).length, 4);
      assert.ok(question.options.every((option) => question.optionNotations[option]?.abc));
    }
  }
});

test('each full test includes its grade-appropriate applied question types', () => {
  for (const grade of [3, 4, 5]) {
    for (let seed = 1; seed <= 12; seed += 1) {
      const pitches = withSeed(grade * 10000 + seed, () => engine.createPitchesTest(15, grade));
      assert.ok(pitches.some((question) => question.questionForm === 'clef-transposition'),
        `Grade ${grade} pitch test ${seed} is missing clef transposition`);

      const rhythms = withSeed(grade * 20000 + seed, () => engine.createTimeSignaturesTest(15, grade));
      assert.ok(rhythms.some((question) => question.questionForm === 'rhythm-grouping'),
        `Grade ${grade} time-signature test ${seed} is missing rhythm grouping`);
    }
    if (grade === 5) {
      for (let seed = 1; seed <= 12; seed += 1) {
        const triads = withSeed(grade * 30000 + seed, () => engine.createTonicTriadsTest(15, grade));
        assert.ok(triads.some((question) => question.questionForm === 'cadence-chord-choice'),
          `Grade 5 triad test ${seed} is missing cadence chord choice`);
      }
    }
  }
});

test('clef transposition feedback names the actual shuffled correct option', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const testQuestions = withSeed(seed, () => engine.createPitchesTest(15, 3));
    testQuestions.filter((question) => question.questionForm === 'clef-transposition').forEach((question) => {
      assert.match(question.explanation, new RegExp(`option ${question.correct}\\b`));
      assert.equal(question.optionShifts[question.correct], question.transpositionShift);
    });
  }
});

test('generated multiple-choice distractors carry a reason tied to the chosen option', () => {
  const categories = [
    [engine.createTermsTest, 5],
    [engine.createIntervalsTest, 5],
    [engine.createPitchesTest, 5],
    [engine.createTonicTriadsTest, 5],
    [engine.createTimeSignaturesTest, 5],
    [engine.createKeySignaturesTest, 5],
  ];
  for (const [generate, grade] of categories) {
    const questions = withSeed(90210 + grade + generate.name.length, () => generate(80, grade));
    questions.filter((question) => question.options?.length > 0).forEach((question) => {
      question.options.filter((option) => option !== question.correct).forEach((option) => {
        const reason = question.optionExplanations?.[String(option)];
        const hasStructuredReason = question.questionForm === 'clef-transposition' && question.optionShifts?.[String(option)] !== undefined;
        assert.ok(reason || hasStructuredReason,
          `${question.category}/${question.questionForm} is missing feedback for ${String(option)}`);
        if (reason) assert.ok(reason.length > 24, `${question.questionForm} feedback is too short for ${String(option)}`);
      });
    });
  }
});
