import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';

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

const { parseOnly } = createRequire(import.meta.url)('../vendor/abcjs-basic-min.js');

test('orchestra scenarios have distinct prompts and coherent choices at every grade', async () => {
  const { orchestraContextSets } = await import('../js/orchestra-context.js');
  const questions = orchestraContextSets().flat();
  assert.equal(questions.length, 30);
  assert.equal(new Set(questions.map((question) => question.question)).size, 30);
  for (let grade = 1; grade <= 5; grade += 1) {
    assert.equal(questions.filter((question) => question.grade === grade).length, 6);
  }
  for (const question of questions) {
    assert.equal(new Set(question.options).size, 4);
    assert.ok(question.options.includes(question.correct));
    assert.equal(Object.keys(question.optionExplanations).length, 3);
  }
});

test('Music in Context includes distinct scores and prefers unseen questions', async () => {
  const { musicInContextSets } = await import('../js/music-in-context.js');
  const sets = musicInContextSets();
  for (let grade = 1; grade <= 5; grade += 1) {
    const scores = sets.filter((set) => set[0].grade === grade && set[0].notation).map((set) => set[0].notation.abc);
    assert.ok(new Set(scores).size >= 6, `Grade ${grade} needs more distinct scores`);
    for (const abc of scores) assert.equal(parseOnly(abc)[0].warnings?.length || 0, 0, abc);
  }
  const first = withSeed(12, () => engine.createMusicInContextTest(5, 5));
  const recent = first.map((question) => question.questionId);
  const next = withSeed(12, () => engine.createMusicInContextTest(5, 5, recent));
  assert.ok(next.every((question) => !recent.includes(question.questionId)));
});

test('Music in Context distributes questions across descending grades', () => {
  const expected = {
    1: [15],
    2: [7, 8],
    3: [3, 4, 8],
    4: [1, 2, 4, 8],
    5: [1, 1, 1, 4, 8],
  };
  for (let grade = 1; grade <= 5; grade += 1) {
    for (let seed = 1; seed <= 10; seed += 1) {
      const questions = withSeed(seed, () => engine.createMusicInContextTest(15, grade));
      assert.equal(questions.length, 15);
      assert.deepEqual(Array.from({ length: grade }, (_, i) => questions.filter((q) => q.grade === i + 1).length), expected[grade]);
      assert.equal(new Set(questions.map((q) => q.questionId)).size, 15);
    }
  }
});

test('minor scale notation cancels flats and preserves double sharps in every register', () => {
  for (const [key, letter, accidental] of [
    ['G♯ minor', 'F', 'dblsharp'],
    ['D♯ minor', 'C', 'dblsharp'],
    ['C minor', 'B', 'natural'],
    ['E♭ minor', 'D', 'natural'],
  ]) {
    const base = engine.SCALE_TEMPLATES.find(({ minor }) => minor[0] === key);
    for (const direction of ['ascending', 'descending']) {
      for (const clef of ['bass', 'treble']) {
        const question = engine.makeScaleQuestion({ base, type: 'harmonic-minor', direction, clef, useKeySignature: true });
        const notes = parseOnly(question.notation.abc)[0].lines[0].staff[0].voices[0]
          .filter((event) => event.el_type === 'note');
        const leadingNote = notes[direction === 'ascending' ? 6 : 1].pitches[0];
        assert.ok(leadingNote.name.toUpperCase().includes(letter), key);
        assert.equal(leadingNote.accidental, accidental, key);
      }
    }
  }
});

test('tests do not repeat a musical prompt when answer options are shuffled', () => {
  for (const [generate, grade, seed] of [
    [engine.createKeySignaturesTest, 1, 1],
    [engine.createTimeSignaturesTest, 5, 1],
    [engine.createTonicTriadsTest, 5, 22],
  ]) {
    const test = withSeed(seed, () => generate(15, grade));
    const prompts = test.map((q) => JSON.stringify([q.question, q.notation?.abc, q.timeSignaturePrompt?.label, q.image]));
    assert.equal(new Set(prompts).size, test.length);
  }
});

test('cadence chord choices use two complete bars and identify a unique imperfect cadence chord', () => {
  const questions = Array.from({ length: 12 }, (_, index) => withSeed(index + 1, () => engine.createTonicTriadsTest(15, 5)))
    .flat().filter((q) => q.questionForm === 'cadence-chord-choice');
  assert.ok(questions.some((q) => q.question.includes('an imperfect cadence')));
  for (const q of questions) {
    const events = parseOnly(q.notation.abc)[0].lines[0].staff[0].voices[0];
    const bars = [];
    let duration = 0;
    for (const event of events) {
      if (event.el_type === 'note') duration += event.duration;
      if (event.el_type === 'bar') {
        bars.push(duration);
        duration = 0;
      }
    }
    assert.deepEqual(bars, [1, 1]);
    if (q.question.includes('an imperfect cadence')) {
      const noteName = events.filter((event) => event.el_type === 'note').at(-2).pitches[0].name[0].toUpperCase();
      const possible = q.options.filter((option) => !option.startsWith('Dominant') &&
        option.split(': ')[1].split(', ').some((note) => note[0] === noteName));
      assert.deepEqual(possible, [q.correct]);
    }
  }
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

test('written ornaments have four distinct signs and valid complete notation', async () => {
  const { ornamentQuestions } = await import('../js/ornament-questions.js');
  const questions = ornamentQuestions((items) => [...items].reverse());
  assert.equal(questions.length, 40);
  for (const question of questions) {
    assert.equal(question.grade, 5);
    assert.equal(question.options.length, 4);
    assert.ok(question.options.includes(question.correct));
    assert.equal(Object.keys(question.optionExplanations).length, 3);
    const scores = [question.notation, question.solutionNotation, ...Object.values(question.optionNotations)];
    for (const score of scores) {
      const parsed = parseOnly(score.abc);
      assert.ok(parsed[0]?.lines?.length, score.abc);
      assert.equal(parsed[0].warnings?.length || 0, 0, score.abc);
    }
    const signs = Object.values(question.optionNotations).map(({ abc }) => /!([^!]+)!/.exec(abc)?.[1]);
    assert.equal(new Set(signs).size, 4);
  }
});
