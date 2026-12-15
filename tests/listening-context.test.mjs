import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listeningContextSets, listeningClipPath } from '../js/listening-context.js';
import { ensureQuestionMetadata } from '../js/question-bank.js';

test('listening questions have valid distinct options, audio and stable identities at each grade', () => {
  const questions = listeningContextSets().flat();
  const ids = new Set();
  for (const question of questions) {
    const { options, correct, audioClips, optionExplanations } = question;
    assert.equal(options.length, 4, question.questionForm);
    assert.equal(new Set(options).size, 4);
    assert.ok(options.includes(correct));
    assert.equal(Object.keys(optionExplanations).length, 3);
    for (const clip of audioClips) {
      const path = listeningClipPath(clip);
      const bytes = readFileSync(new URL('../' + path, import.meta.url));
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
      assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
      assert.ok(bytes.length > 10000);
    }
    const { questionId } = ensureQuestionMetadata(question);
    assert.ok(!ids.has(questionId), questionId);
    ids.add(questionId);
  }
  for (let grade = 1; grade <= 5; grade++) assert.ok(questions.some((q) => q.grade === grade));
  assert.equal(listeningClipPath('../secret'), null);
});
