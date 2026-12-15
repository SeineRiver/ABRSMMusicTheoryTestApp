const signatures = [
  { key: 'G', accidentals: { F: '♯' }, pattern: ['G', 'F', 'F', 'E', 'F', 'G', 'A', 'G'] },
  { key: 'D', accidentals: { F: '♯', C: '♯' }, pattern: ['D', 'C', 'C', 'F', 'F', 'E', 'C', 'D'] },
  { key: 'F', accidentals: { B: '♭' }, pattern: ['A', 'B', 'B', 'C', 'B', 'A', 'G', 'F'] },
];
const clefs = ['treble', 'bass'];
const rhythms = [['', '', '', ''], ['', '', '1/2', '3/2'], ['1/2', '3/2', '', '']];
const rotations = [0, 1, 2, 3];

function accidentalSelectionQuestions() {
  return signatures.flatMap(({ key, accidentals, pattern }) => clefs.flatMap((clef) => rhythms.flatMap((rhythm) => rotations.map((rotation) => {
    const notes = [];
    const bars = [0, 4].map((offset) => {
      const carried = new Set();
      const bar = pattern.slice(offset, offset + 4);
      return Array.from({ length: 4 }, (_, index) => {
        const letter = bar[(index + rotation) % 4];
        const accidental = accidentals[letter] || '';
        const written = accidental && !carried.has(letter) ? accidental : '';
        if (written) carried.add(letter);
        const number = offset + index + 1;
        notes.push({ number, letter, accidental, written });
        const pitch = clef === 'bass' ? letter + ',' : letter;
        return `"^${number}"${pitch}${rhythm[index]}`;
      }).join(' ');
    });
    const required = notes.filter((note) => note.written);
    const answer = JSON.stringify(required.map((note) => note.number));
    const placement = required.map(({ number, letter, written }) => `note ${number} (${letter}${written})`).join(', ');
    const carriedNotes = notes.filter(({ accidental, written }) => accidental && !written);
    const carry = carriedNotes.map(({ number, letter, accidental }) => (
      `Note ${number} is already ${letter}${accidental} because the earlier accidental carries through that bar at the same pitch.`
    )).join(' ');
    return {
      category: 'key-signatures',
      grade: 1,
      questionForm: 'accidental-selection',
      answerType: 'accidental-selection',
      question: `Which numbered notes need a written accidental to put this melody in ${key} major?`,
      answer,
      correct: answer,
      options: [],
      accidentalNotes: notes,
      explanation: `Write an accidental at ${placement}. ${carry} An accidental resets at the barline, so write it again the next time that pitch appears in a new bar.`,
      notation: {
        abc: `X:1\nM:2/4\nL:1/8\nK:C\nV:1 clef=${clef}\n${bars.join(' | ')} |]`,
        alt: `Two bars in ${clef} clef with eight numbered notes and no key signature`,
        barCount: 2,
      },
    };
  }))));
}

export { accidentalSelectionQuestions };
