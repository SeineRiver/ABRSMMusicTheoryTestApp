import { performanceListeningSets } from './performance-listening.js';
import { additionalContextSets } from './context-extracts.js';
import { listeningContextSets } from './listening-context.js';
import { orchestraContextSets } from './orchestra-context.js';
// Original extracts. Each item assesses one observation about the same score.
const extracts = [
  {
    grade: 1,
    keys: ['C', 'G', 'D', 'F'],
    clefs: ['treble', 'bass'],
    meter: '2/4',
    title: 'Two bars in simple time',
    bars: (pitch) => `!p!${pitch[0]} ${pitch[1]}-${pitch[1]}${pitch[2]} | ${pitch[3]}4 |]`,
    items: [
      ['articulation', 'What does the curved line between the repeated notes in bar 1 do?', 'Combines their durations', ['Makes both notes shorter', 'Makes both notes louder', 'Repeats the whole bar'], 'A tie joins two notes of the same pitch into one sound. Add the two quaver values together.'],
      ['dynamics', 'How loudly should the first bar begin?', 'Quietly', ['Loudly', 'Very loudly', 'Moderately loudly'], 'The opening p stands for piano, meaning quiet.'],
      ['duration', 'How many crotchet beats does the last note last?', 'Two', ['One', 'Three', 'Four'], 'The last note is a minim. In 2/4, a minim lasts two crotchet beats.'],
    ],
  },
  {
    grade: 2,
    keys: ['C', 'G', 'F'],
    clefs: ['treble', 'bass'],
    meter: '3/8',
    title: 'Two bars in simple triple time',
    minor: true,
    bars: (pitch, leading) => `"_fp"${pitch[0]}2 ${pitch[2]} | (3${pitch[3]}/2${pitch[2]}/2${pitch[1]}/2 ${leading} ${pitch[0]} |]`,
    items: [
      ['duration', 'What total duration does the group of three semiquavers in bar 2 occupy?', 'One quaver', ['One semiquaver', 'Three ordinary semiquavers', 'One crotchet'], 'Three triplet semiquavers occupy the time of two ordinary semiquavers, which equals one quaver.'],
      ['dynamics', 'How should the opening fp be played?', 'Loud, then immediately quiet', ['Quiet, then immediately loud', 'Gradually louder', 'Loud and sustained throughout'], 'Fortepiano calls for a loud attack followed immediately by a quiet sound.'],
      ['pulse', 'Which note in bar 1 takes up two quaver beats?', 'The first note', ['The second note', 'Both notes', 'Neither note'], 'The first note is a crotchet, which lasts two quavers. The second note is a quaver and completes the bar.'],
    ],
  },
  {
    grade: 3,
    keys: ['C', 'G', 'F'],
    clefs: ['treble', 'bass'],
    meter: '6/8',
    title: 'A short melody in 6/8',
    bars: (pitch) => `${pitch[4]} | ${pitch[0]}3 ${pitch[1]}${pitch[2]}${pitch[3]} | ${pitch[2]}3 ${pitch[1]}2 |]`,
    items: [
      ['duration', 'What is the duration of the pickup before the first barline?', 'One quaver', ['One dotted crotchet', 'One minim', 'Three quavers'], 'There is a single quaver before the first barline. The last bar is one quaver shorter than a full bar.'],
      ['meter', 'How many main beats are in the full bar?', 'Two dotted crotchet beats', ['Six crotchet beats', 'Three crotchet beats', 'Two minim beats'], '6/8 is compound duple. Each of its two main beats contains three quavers.'],
      ['grouping', 'Which notes in the full bar form the second main beat?', 'The three beamed quavers', ['The first note alone', 'The first note and the first quaver', 'The pickup and the first note'], 'The dotted crotchet fills the first main beat. The three beamed quavers fill the second.'],
    ],
  },
  {
    grade: 4,
    keys: ['C', 'G', 'F'],
    clefs: ['alto'],
    meter: '4/4',
    title: 'A single-staff extract in 4/4',
    bars: (pitch) => `"^pizz."${pitch[0]}2 ${pitch[1]}2 ${pitch[2]}2 ${pitch[3]}2 | !uppermordent!${pitch[2]}4 ${pitch[0]}4 |]`,
    items: [
      ['clef', 'Which instrument typically reads the clef shown here?', 'Viola', ['Flute', 'Trumpet', 'Tuba'], 'The C clef is centred on the middle line, so this is alto clef. Viola commonly uses it.'],
      ['ornaments', 'Name the ornament on the first note of bar 2.', 'Upper mordent', ['Lower mordent', 'Turn', 'Appoggiatura'], 'The short zigzag without a vertical stroke is an upper mordent.'],
      ['duration', 'How long is the final note as written?', 'Two crotchet beats', ['One crotchet beat', 'Three crotchet beats', 'Four crotchet beats'], 'The open notehead with a stem is a minim, worth two crotchet beats.'],
    ],
  },
  {
    grade: 5,
    keys: ['G'],
    clefs: ['treble'],
    meter: '4/4',
    title: 'A two-bar extract written for a horn in F',
    bars: () => 'G2 B2 "^★"^c2 d2 | e2 d2 B2 G2 |]',
    items: [
      ['sounding-pitch', 'This part is for a horn in F. It sounds a perfect fifth below written pitch. What is the sounding pitch of the first note?', 'C', ['D', 'F', 'G'], 'The written G sounds a perfect fifth lower. Count G–F–E–D–C, inclusive.'],
      ['concert-key', 'This horn in F part is in written G major. It sounds a perfect fifth lower. What is the concert key?', 'C major', ['D major', 'F major', 'G major'], 'The written tonic G sounds as C. The interval shift preserves the major scale, giving concert C major.'],
      ['transposed-accidental', 'What accidental is needed at concert pitch for the starred note of this horn in F part? Transpose down a perfect fifth.', 'F♯', ['F♮', 'C♯', 'G♭'], 'The star marks written C♯. Move down a perfect fifth to F♯, keeping the target letter F. The concert key is C major, so write the sharp beside the F.'],
    ],
  },
  {
    grade: 5,
    keys: ['C', 'G', 'D', 'F'],
    clefs: ['treble'],
    meter: '4/4',
    title: 'A two-bar piano extract',
    bars: (p, leading, bass) => `[V:1] ${p[2]}4 ${p[3]}4 | [${p[1]}${leading}]4 [${p[0]}${p[2]}]4 |]\n[V:2] ${bass[0]}4 ${bass[3]}4 | ${bass[4]}4 ${bass[0]}4 |]`,
    items: [
      ['cadence', 'Which cadence do the last two chords form?', 'Perfect cadence', ['Plagal cadence', 'Imperfect cadence'], 'The bass moves from the dominant to the tonic, and the upper notes complete V and I. V–I forms a perfect cadence.'],
      ['inversion', 'What is the position of the penultimate chord?', 'Root position', ['First inversion', 'Second inversion'], 'The penultimate chord is V. Its root, the fifth degree of the key, is the lowest note.'],
      ['duration', 'How many crotchet beats does each of the final two chords occupy?', 'Two', ['One', 'Three', 'Four'], 'Each chord is written with minim noteheads and lasts two crotchet beats in 4/4.'],
    ],
  },
];

const letters = 'CDEFGAB';

function scalePitches(tonic, octave) {
  const start = letters.indexOf(tonic);
  return Array.from({ length: 7 }, (_, step) => {
    const index = start + step;
    const letter = letters[index % 7];
    const register = octave + Math.floor(index / 7);
    return register < 5 ? letter + ','.repeat(4 - register) : letter.toLowerCase() + "'".repeat(register - 5);
  });
}

function musicInContextSets() {
  return [...performanceListeningSets(), ...listeningContextSets(), ...orchestraContextSets(), ...additionalContextSets(), ...extracts.flatMap((extract) => extract.keys.flatMap((key) => extract.clefs.map((clef) => {
    const tonic = extract.minor ? { C: 'A', G: 'E', F: 'D' }[key] : key;
    const octave = clef === 'treble' ? (tonic === 'A' ? 3 : 4) : 3;
    const pitches = scalePitches(tonic, octave);
    const lowerLeading = scalePitches(tonic, octave - 1)[6];
    const leading = extract.minor ? `^${lowerLeading}` : lowerLeading;
    const keySignature = extract.minor ? `${tonic}m` : key;
    const grandStaff = extract.grade === 5;
    const notation = {
      abc: `X:1\nM:${extract.meter}\nL:1/8\nK:${keySignature}\n${grandStaff ? '%%score {1 2}\nV:1 clef=treble\nV:2 clef=bass\n' : `V:1 clef=${clef}\n`}${extract.bars(pitches, leading, scalePitches(tonic, 2))}`,
      alt: extract.title,
      barCount: extract.grade === 3 ? 3 : 2,
    };
    return extract.items.map(([skill, question, answer, wrong, explanation]) => ({
      category: 'music-in-context',
      grade: extract.grade,
      questionForm: `score-${skill}`,
      question,
      answer,
      correct: answer,
      options: [answer, ...wrong],
      explanation,
      optionExplanations: Object.fromEntries(wrong.map((option) => [option, `“${option}” does not match the score. ${explanation}`])),
      notation,
    }));
  })))];
}

export { musicInContextSets };
