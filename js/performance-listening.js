// Original listening exercises. Pitches are concert MIDI numbers; durations are crotchet beats.
const melodies = [
  { grade: 1, notes: [60, 62, 64, 65, 67], answer: 'Ascending', wrong: ['Descending', 'Repeated notes', 'Alternating up and down'] },
  { grade: 1, notes: [67, 65, 64, 62, 60], answer: 'Descending', wrong: ['Ascending', 'Repeated notes', 'Alternating up and down'] },
  { grade: 1, notes: [64, 64, 64, 64, 64], answer: 'Repeated notes', wrong: ['Ascending', 'Descending', 'Alternating up and down'] },
  { grade: 2, notes: [60, 64, 62, 65, 64], answer: 'Alternating up and down', wrong: ['Ascending', 'Descending', 'Repeated notes'] },
  { grade: 2, notes: [60, 64, 67, 72], answer: 'Ascending leaps', wrong: ['Descending leaps', 'Ascending steps', 'Repeated notes'] },
  { grade: 2, notes: [72, 67, 64, 60], answer: 'Descending leaps', wrong: ['Ascending leaps', 'Descending steps', 'Repeated notes'] },
  { grade: 3, notes: [60, 62, 64, 67, 65], answer: 'Step, step, leap up, step down', wrong: ['Step, step, step, step', 'Leap up, step down, leap up, step down', 'Step down, step down, leap down, step up'] },
  { grade: 4, notes: [60, 67, 65, 72, 67], answer: 'Leap up, step down, leap up, leap down', wrong: ['Step up, leap down, step up, step down', 'Leap down, step up, leap down, leap up', 'Step up, step up, step up, step up'] },
  { grade: 5, notes: [72, 67, 69, 64, 67, 60], answer: 'Leap down, step up, leap down, leap up, leap down', wrong: ['Step down, step up, step down, step up, step down', 'Leap up, step down, leap up, leap down, leap up', 'Leap down, leap down, step up, step down, leap down'] },
  { grade: 3, notes: [67, 65, 62, 64, 65], answer: 'Step down, leap down, step up, step up', wrong: ['Step up, step up, leap up, step down', 'Step down, step down, step up, step up', 'Leap down, step up, leap down, step down'] },
];
const rhythms = [
  { grade: 2, durations: [1, 1, 1, 1], wrong: [[2, 1, 1], [1, 1, 2], [0.5, 0.5, 1, 2]] },
  { grade: 2, durations: [2, 1, 1], wrong: [[1, 1, 2], [1, 2, 1], [1, 1, 1, 1]] },
  { grade: 3, durations: [1, 0.5, 0.5, 2], wrong: [[0.5, 0.5, 1, 2], [2, 1, 0.5, 0.5], [1, 1, 2]] },
  { grade: 3, durations: [1.5, 0.5, 1, 1], wrong: [[1, 0.5, 0.5, 2], [1, 1, 1, 1], [0.5, 1.5, 1, 1]] },
  { grade: 4, durations: [0.5, 0.5, 0.5, 0.5, 1, 1], wrong: [[1, 1, 0.5, 0.5, 1], [0.5, 0.5, 1, 1, 1], [1, 0.5, 0.5, 0.5, 0.5, 1]] },
  { grade: 5, durations: [0.75, 0.25, 1, 1.5, 0.5], wrong: [[0.5, 0.5, 1, 1.5, 0.5], [0.75, 0.25, 1, 1, 1], [1, 1, 0.75, 0.25, 1]] },
];
const abcPitches = { 60: 'C', 62: 'D', 64: 'E', 65: 'F', 67: 'G', 69: 'A', 71: 'B', 72: 'c', 74: 'd', 76: 'e', 77: 'f', 79: 'g' };
const abcDuration = { 0.25: '/2', 0.5: '', 0.75: '3/2', 1: '2', 1.5: '3', 2: '4', 3: '6', 4: '8' };
// ABC unit is a quaver.
function scoreFor(notes, durations) {
  let beats = 0;
  const tokens = notes.map((pitch, i) => {
    const token = abcPitches[pitch] + abcDuration[durations[i]];
    beats += durations[i];
    return token + (beats === 4 && i < notes.length - 1 ? ' |' : '');
  });
  return { abc: `X:1\nM:4/4\nL:1/8\nK:C\nV:1 clef=treble\n${tokens.join(' ')} |]`, alt: 'A short melody in treble clef' };
}
function eventsFor(notes, durations) {
  let time = 0;
  return notes.map((midi, index) => {
    const event = { midi, time, duration: durations[index], index };
    time += durations[index];
    return event;
  });
}
function rhythmLabel(durations) {
  const names = { 0.25: 'semiquaver', 0.5: 'quaver', 0.75: 'dotted quaver', 1: 'crotchet', 1.5: 'dotted crotchet', 2: 'minim' };
  return durations.map((d) => names[d]).join(' · ');
}
function makeQuestion(grade, form, key, question, correct, wrong, explanation, extras) {
  return {
    category: 'music-in-context', grade, questionForm: form, questionId: `performance-${form}-${key}`,
    question, correct, answer: correct, options: [correct, ...wrong], explanation, ...extras,
    optionExplanations: Object.fromEntries(wrong.map((option) => [option, `“${option}” does not match the recording. ${explanation}`])),
  };
}
function performanceListeningSets() {
  const sets = [];
  for (const [index, melody] of melodies.entries()) {
    // Complete bars for the score-following version by holding the final note.
    const durations = melody.notes.map(() => 1);
    durations[durations.length - 1] += (4 - durations.length % 4) % 4;
    const events = eventsFor(melody.notes, durations);
    sets.push([makeQuestion(melody.grade, 'melodic-listening', index,
      'Listen to the melody. How do the pitches move?', melody.answer, melody.wrong,
      `The pitches are ${melody.notes.map((n) => Object.entries(abcPitches).find(([m]) => Number(m) === n)[1]).join(' – ')}. ${melody.answer} describes their movement. A step moves to the next letter; a leap skips a letter.`,
      { listeningEvents: events })]);
    sets.push([makeQuestion(Math.max(3, melody.grade), 'score-following', index,
      'Follow the highlighted notes as you listen. How do the pitches move?', melody.answer, melody.wrong,
      `Read the noteheads from left to right. ${melody.answer} describes the movement. Steps move to the next letter; leaps skip a letter.`,
      { notation: scoreFor(melody.notes, durations), listeningEvents: events, followScore: true })]);
  }
  for (const [index, rhythm] of rhythms.entries()) {
    const correct = rhythmLabel(rhythm.durations);
    const wrong = rhythm.wrong.map(rhythmLabel);
    const notes = rhythm.durations.map(() => 60);
    sets.push([makeQuestion(rhythm.grade, 'rhythm-listening', index,
      'Listen to the rhythm. Which sequence of note values matches?', correct, wrong,
      `Count in crotchet beats. The durations are ${correct}; each sequence totals four beats, so check the order and subdivisions.`,
      {
        listeningEvents: eventsFor(notes, rhythm.durations),
        answerType: 'notation-choice',
        optionNotations: Object.fromEntries([rhythm.durations, ...rhythm.wrong].map((durations) => [
          rhythmLabel(durations), { ...scoreFor(durations.map(() => 60), durations), alt: `Rhythm: ${rhythmLabel(durations)}` },
        ])),
      })]);
  }
  for (const [index, instrument] of ['violin', 'cello'].entries()) {
    const bowed = instrument === 'violin' ? 'violin' : 'cello-arco';
    const plucked = `${instrument}-pizz`;
    for (const [order, clips] of [[bowed, plucked], [plucked, bowed]].entries()) {
      const correct = order ? 'Pizzicato, then arco' : 'Arco, then pizzicato';
      sets.push([makeQuestion(index ? 3 : 2, 'technique-listening', `${instrument}-${order}`,
        'Which string-playing techniques do you hear, in order?', correct,
        [order ? 'Arco, then pizzicato' : 'Pizzicato, then arco', 'Arco in both clips', 'Pizzicato in both clips'],
        `Clip ${order ? 1 : 2} has a short plucked attack (pizzicato). Clip ${order ? 2 : 1} has a sustained bowed sound (arco).`,
        { audioClips: clips })]);
    }
  }
  for (const [key, grade, clips, labels, explanation] of [
    ['brass-mute', 4, ['trumpet', 'trumpet-muted-demo'], ['Open, then muted', 'Muted, then open'],
      'The second sound has a filtered, more nasal tone. It is an electronic approximation of muted brass.'],
    ['bow-tremolo', 4, ['cello-arco', 'cello-tremolo-demo'], ['Sustained, then tremolo', 'Tremolo, then sustained'],
      'The second sound has rapid repeated pulses, illustrating bowed tremolo. The pulses are electronically simulated.'],
  ]) {
    for (let order = 0; order < 2; order++) {
      const correct = labels[order];
      const first = labels[0].split(',')[0].toLowerCase();
      const second = labels[1].split(',')[0].toLowerCase();
      sets.push([makeQuestion(grade, 'technique-listening', `${key}-${order}`,
        'Listen to both clips. Which sound comes first, and which comes second?', correct,
        [labels[1 - order], `${first} in both clips`, `${second} in both clips`],
        order ? explanation.replace('The second sound', 'The first sound') : explanation,
        { audioClips: order ? [...clips].reverse() : clips })]);
    }
  }
  return sets;
}
export { performanceListeningSets, scoreFor, eventsFor, rhythmLabel };
