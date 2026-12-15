import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { rhythmEvents, rhythmAccents } from '../js/rhythm-playback.js';
import { barlinePlacementQuestions } from '../js/barline-placement.js';

const { parseOnly } = createRequire(import.meta.url)('../vendor/abcjs-basic-min.js');
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

test('playback preserves triplet duration, rests and selected downbeats', () => {
  const events = rhythmEvents('X:1\nM:4/4\nL:1/8\nK:C\n(3CDE z2 F2 G2|', parseOnly);
  assert.equal(events.length, 6);
  close(events[3].time, 0.25);
  assert.equal(events[3].rest, true);
  assert.deepEqual(events.map((event) => event.unit), [0, 0, 0, 1, 2, 3]);
  assert.deepEqual(rhythmAccents(events, [2, 3]).filter((event) => event.accent).map((event) => event.index), [0, 4, 5]);
});

test('all barline scores retain their duration in playback', () => {
  for (const question of barlinePlacementQuestions(3)) {
    const events = rhythmEvents(question.notation.abc, parseOnly);
    const solution = rhythmEvents(question.solutionNotation.abc, parseOnly);
    assert.equal(events.length, solution.length);
    close(events.at(-1).time + events.at(-1).duration, solution.at(-1).time + solution.at(-1).duration);
    const accents = rhythmAccents(events, JSON.parse(question.correct));
    assert.equal(accents.filter((event) => event.accent).length, 3);
  }
});
