import test from 'node:test';
import assert from 'node:assert/strict';
import { barlineFeedback } from '../js/barline-feedback.js';

test('barline feedback distinguishes chosen, missed and misplaced gaps', () => {
  const feedback = barlineFeedback('[1,3]', '[2,3]');
  assert.deepEqual(feedback(1), { visible: true, correct: false, missed: false, wrong: true });
  assert.deepEqual(feedback(2), { visible: true, correct: false, missed: true, wrong: false });
  assert.deepEqual(feedback(3), { visible: true, correct: true, missed: false, wrong: false });
  assert.deepEqual(feedback(4), { visible: false, correct: false, missed: false, wrong: false });
});

test('a timeout or invalid response still shows the correct placements', () => {
  for (const answer of [null, '', 'invalid', '{}']) {
    assert.equal(barlineFeedback(answer, '[2,4]')(2).missed, true);
  }
});
