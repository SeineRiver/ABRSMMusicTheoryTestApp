import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { performanceListeningSets, eventsFor } from '../js/performance-listening.js';
import { listeningClipPath } from '../js/listening-context.js';
import { ensureQuestionMetadata } from '../js/question-bank.js';
import { existsSync } from 'node:fs';
const { parseOnly } = createRequire(import.meta.url)('../vendor/abcjs-basic-min.js');

test('performance questions have unique identities, valid answers and playable examples', () => {
  const questions = performanceListeningSets().flat();
  assert.equal(new Set(questions.map((q) => ensureQuestionMetadata(q).questionId)).size, questions.length);
  for (const q of questions) {
    assert.ok(q.grade >= 1 && q.grade <= 5);
    assert.equal(q.options.length, 4);
    assert.equal(new Set(q.options).size, 4);
    assert.ok(q.options.includes(q.correct));
    assert.equal(Object.keys(q.optionExplanations).length, 3);
    if (q.audioClips) for (const id of q.audioClips) {
      const path = listeningClipPath(id);
      assert.ok(path && existsSync(new URL('../' + path, import.meta.url)));
    }
    if (q.listeningEvents) {
      assert.ok(q.listeningEvents.every((e, i, a) => e.index === i && e.duration > 0 && (i === 0 || e.time === a[i-1].time + a[i-1].duration)));
      const last = q.listeningEvents.at(-1);
      assert.equal((last.time + last.duration) % 4, 0);
    }
    if (q.followScore) {
      const parsed = parseOnly(q.notation.abc)[0];
      assert.equal(parsed.warnings?.length || 0, 0, q.notation.abc);
      const notes = parsed.lines.flatMap((line) => line.staff.flatMap((staff) => staff.voices[0].filter((n) => n.el_type === 'note')));
      assert.equal(notes.length, q.listeningEvents.length);
      let time = 0;
      notes.forEach((note, i) => {
        assert.equal(time, q.listeningEvents[i].time);
        assert.equal(note.duration * 4, q.listeningEvents[i].duration);
        time += note.duration * 4;
      });
    }
  }
  for (const form of ['technique-listening', 'melodic-listening', 'rhythm-listening', 'score-following']) {
    assert.ok(questions.some((q) => q.questionForm === form), form);
  }
});

test('event times use crotchet beats including subdivisions', () => {
  assert.deepEqual(eventsFor([60, 62, 64], [0.5, 0.5, 2]).map((e) => e.time), [0, 0.5, 1]);
});
