// Durations are in quavers. Each nested group is one beat in compound time.
const triplet = 'triplet';
const meters = [
  { signature: '2/4', grade: 1, beats: 2, beat: 'crotchet', bars: [[[3, 1]], [[2, 1, 1]], [[1, 1, 2]], [[2, 2]]] },
  { signature: '3/4', grade: 1, beats: 3, beat: 'crotchet', bars: [[[4, 2]], [[3, 1, 2]], [[2, 2, 2]], [[2, 1, 1, 2]]] },
  { signature: '4/4', grade: 1, beats: 4, beat: 'crotchet', bars: [[[4, 2, 2]], [[2, 2, 3, 1]], [[3, 1, 4]], [[2, 1, 1, 4]]] },
  { signature: '2/2', grade: 2, beats: 2, beat: 'minim', bars: [[[4, 2, triplet]], [[2, triplet, 4]], [[4, 4]], [[2, 2, 4]]] },
  { signature: '3/8', grade: 2, beats: 3, beat: 'quaver', bars: [[[2, 1]], [[1, 2]], [[triplet, 1]], [[1, triplet]]] },
  { signature: '6/8', grade: 3, beats: 2, beat: 'dotted crotchet', bars: [[[3], [2, 1]], [[2, 1], [3]], [[3], [3]]] },
  { signature: '9/8', grade: 3, beats: 3, beat: 'dotted crotchet', bars: [[[3], [3], [2, 1]], [[2, 1], [3], [3]], [[3], [3], [3]]] },
  { signature: '12/8', grade: 3, beats: 4, beat: 'dotted crotchet', bars: [[[3], [3], [2, 1], [3]], [[2, 1], [3], [3], [3]], [[3], [3], [3], [3]]] },
];

const durationName = { 1: 'quaver', 2: 'crotchet', 3: 'dotted crotchet', 4: 'minim' };

function countQuavers(group) {
  return group.reduce((sum, duration) => sum + (duration === triplet ? 2 : duration), 0);
}

function quaversText(count) {
  return `${count} quaver${count === 1 ? '' : 's'}`;
}

function makeBarlineQuestion(meter, bars, clef, pickup = 0) {
  const { signature, grade, beats, beat } = meter;
  const pitches = clef === 'treble' ? ['E', 'F', 'G', 'A'] : ['B,', 'C', 'D', 'E'];
  const durations = bars.flat(2);
  const boundaries = [bars[0].flat().length, bars.slice(0, 2).flat(2).length];
  const gaps = durations.slice(0, -1).map((_, index) => index + 1);
  const header = `X:1\nM:${signature}\nL:1/8\nK:C\nV:1 clef=${clef}\n`;

  // A triplet is a single selectable unit. Its prompt marker sits after its last note.
  let pitchIndex = 0;
  const tokens = durations.map((duration) => {
    const takePitch = () => pitches[pitchIndex++ % pitches.length];
    if (duration === triplet) return ['(3' + takePitch(), takePitch(), takePitch()];
    return [`${takePitch()}${duration}`];
  });
  const prompt = tokens.map((notes, index) => (
    notes.map((note, noteIndex) => (
      index < gaps.length && noteIndex === notes.length - 1 ? `">▿${index + 1}"${note}` : note
    )).join('')
  )).join(' ');

  let cursor = 0;
  const solution = bars.map((bar) => bar.map((group) => (
    group.map(() => tokens[cursor++].join('')).join(grade === 3 ? '' : ' ')
  )).join(' ')).join(' | ');

  const counting = bars.map((bar, index) => {
    const last = index === bars.length - 1;
    const units = countQuavers(bar.flat());
    const ingredients = bar.flat().map((duration) => duration === triplet
      ? 'three triplet quavers (worth two ordinary quavers)' : durationName[duration]).join(' + ');
    if (pickup && index === 0) return `The pickup lasts ${quaversText(pickup)}. Place the first barline at gap ${boundaries[0]}.`;
    if (pickup && last) return `The final bar has ${quaversText(units)}. Together with the pickup it fills one bar of ${signature}.`;
    const end = last ? 'The final bar is complete.' : `Place a barline at gap ${boundaries[index]}.`;
    return `Bar ${pickup ? index : index + 1}: ${ingredients} = ${beats} ${beat} beats. ${end}`;
  }).join(' ');

  const correct = JSON.stringify(boundaries);
  const pickupCue = pickup ? ` It starts with a pickup of ${quaversText(pickup)}.` : '';
  const tripletCue = durations.includes(triplet) ? ' Count each triplet as one group.' : '';
  return {
    category: 'time-signatures',
    grade,
    questionForm: 'barline-placement',
    answerType: 'barline-placement',
    question: `Where do the two missing barlines go in this ${signature} rhythm?${pickupCue}${tripletCue}`,
    correct,
    answer: correct,
    options: [],
    barlineGaps: gaps,
    explanation: counting,
    notation: { abc: `${header}${prompt} |]`, alt: 'Rhythm with numbered gaps and two missing barlines' },
    solutionNotation: { abc: `${header}${solution} |]`, alt: 'The same rhythm with the two missing barlines added', barCount: 3 },
  };
}

function barlinePlacementQuestions(maximumGrade = 3) {
  return meters.filter(({ grade }) => grade <= maximumGrade).flatMap((meter) => (
    meter.bars.flatMap((first, start) => meter.bars.flatMap((second, next) => (
      ['treble', 'bass'].flatMap((clef) => {
        const third = meter.bars[(start + next + 1) % meter.bars.length];
        const full = makeBarlineQuestion(meter, [first, second, third], clef);
        if (meter.grade !== 3 || next !== 0) return [full];
        // A one-quaver pickup leaves a final bar one quaver short.
        const ending = [...third.slice(0, -1), [2]];
        return [full, makeBarlineQuestion(meter, [[[1]], first, ending], clef, 1)];
      })
    )))
  ));
}

export { barlinePlacementQuestions };
