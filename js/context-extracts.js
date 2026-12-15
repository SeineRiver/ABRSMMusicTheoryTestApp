// Original short scores. Each prompt refers to a feature of the printed extract.
const extracts = [
  [1, '2/4', 'treble', 'C', '!f!G2 E2 | D2 C2 |]', [
    ['dynamics', 'What dynamic opens the extract?', 'Loud', ['Quiet', 'Very quiet', 'Moderately loud'], 'The f at the start means forte, or loud.'],
    ['pitch', 'What is the final note?', 'C', ['D', 'E', 'G'], 'The final note is middle C, on the ledger line below the treble staff.'],
    ['duration', 'How many crotchets are in bar 2?', 'Two', ['One', 'Three', 'Four'], 'D and C are both crotchets, making two beats.'],
  ]],
  [1, '3/4', 'bass', 'C', 'G,2 B,2 D2 | C2 B,4 |]', [
    ['pitch', 'What is the first note in bar 2?', 'C', ['B', 'D', 'E'], 'In bass clef, the second space from the top is E and the middle space is C.'],
    ['duration', 'How long does the last note last?', 'Two crotchet beats', ['One crotchet beat', 'Three crotchet beats', 'One quaver'], 'The final note is a minim, worth two crotchet beats.'],
    ['meter', 'How many crotchet beats fit in each bar?', 'Three', ['Two', 'Four', 'Six'], 'The 3 in 3/4 means three crotchet beats per bar.'],
  ]],
  [1, '4/4', 'treble', 'G', '!p!G2 A2 B2 d2 | c4 z4 |]', [
    ['duration', 'How many crotchet beats does the rest occupy?', 'Two', ['One', 'Three', 'Four'], 'The minim rest occupies two crotchet beats.'],
    ['pitch', 'What is the highest note in bar 1?', 'D', ['B', 'C', 'E'], 'The high d is on the fourth line of treble clef.'],
    ['dynamics', 'How should bar 1 be played?', 'Quietly', ['Loudly', 'Very loudly', 'Gradually louder'], 'Piano (p) means quietly.'],
  ]],
  [2, '2/2', 'treble', 'G', 'G4 B4 | d2 c2 B4 |]', [
    ['meter', 'What is the beat unit in this extract?', 'Minim', ['Crotchet', 'Quaver', 'Semibreve'], 'The lower 2 in 2/2 indicates a minim beat.'],
    ['duration', 'How many minim beats does bar 1 contain?', 'Two', ['One', 'Three', 'Four'], 'Two minims fill a bar of 2/2.'],
    ['pitch', 'What is the last note of bar 2?', 'B', ['A', 'C', 'D'], 'The final B lies on the middle line of treble clef.'],
  ]],
  [2, '3/8', 'bass', 'F', '!mf!F,2 A, | C2 B, |]', [
    ['dynamics', 'What does the opening mf indicate?', 'Moderately loud', ['Very loud', 'Quiet', 'Very quiet'], 'Mezzo forte means moderately loud.'],
    ['duration', 'How many quavers make up bar 2?', 'Three', ['Two', 'Four', 'Six'], 'The crotchet C lasts two quavers and B lasts one.'],
    ['pitch', 'What is the first note in bar 2?', 'C', ['A', 'B', 'D'], 'The C is in the second space from the bottom of the bass staff.'],
  ]],
  [2, '2/4', 'treble', 'D', 'D2 F2 | A>B A2 |]', [
    ['duration', 'Which note in bar 2 is shorter?', 'The second note', ['The first note', 'The last note', 'All are equal'], 'The dotted rhythm A>B makes A longer and B shorter.'],
    ['pitch', 'Which accidental is supplied by the key signature for F?', 'Sharp', ['Flat', 'Natural', 'Double sharp'], 'D major has F♯ and C♯ in its key signature.'],
    ['meter', 'What is the total duration of bar 1 in crotchet beats?', 'Two', ['One', 'Three', 'Four'], 'Two crotchets fill a bar of 2/4.'],
  ]],
  [3, '6/8', 'bass', 'G', 'G,3 B,2 D | E3 D3 |]', [
    ['grouping', 'Which rhythm fills the second main beat of bar 1?', 'A crotchet and a quaver', ['A dotted crotchet', 'Two crotchets', 'Three crotchets'], 'B lasts two quavers and D lasts one, making three quavers.'],
    ['meter', 'How many main beats are in bar 2?', 'Two', ['Three', 'Six', 'One'], 'Each dotted crotchet is one of the two main beats in 6/8.'],
    ['duration', 'How long is the first note of bar 2?', 'Three quavers', ['One quaver', 'Two quavers', 'Four quavers'], 'The dot adds one quaver to the crotchet E.'],
  ]],
  [3, '9/8', 'treble', 'F', 'F3 GAB c3 | B3 A3 F3 |]', [
    ['meter', 'How many main beats fill bar 1?', 'Three', ['Two', 'Four', 'Nine'], '9/8 has three main beats, each lasting three quavers.'],
    ['grouping', 'How many quavers are beamed together in the middle group of bar 1?', 'Three', ['Two', 'Four', 'Six'], 'The middle group G–A–B contains three quavers.'],
    ['pitch', 'What is the last note of bar 2?', 'F', ['G', 'A', 'B'], 'The final F is on the top line in treble clef.'],
  ]],
  [3, '12/8', 'treble', 'E', 'E3 GAB B3 e3 | d3 B3 A3 E3 |]', [
    ['meter', 'How many main beats are in each bar?', 'Four', ['Three', 'Six', 'Twelve'], '12/8 has four dotted crotchet beats.'],
    ['grouping', 'Which group occupies the second main beat of bar 1?', 'G–A–B', ['E alone', 'B alone', 'The final e'], 'The three quavers G–A–B occupy the second dotted crotchet beat.'],
    ['pitch', 'Which note in bar 2 returns to the opening pitch?', 'E', ['D', 'A', 'B'], 'The final E matches the opening E.'],
  ]],
  [4, '4/4', 'alto', 'D', '!pp!D2 F2 A2 c2 | !lowermordent!A4 D4 |]', [
    ['dynamics', 'How softly should the extract begin?', 'Very quietly', ['Quietly', 'Loudly', 'Very loudly'], 'Pianissimo (pp) means very quietly.'],
    ['ornaments', 'Which ornament is on the first note of bar 2?', 'Lower mordent', ['Upper mordent', 'Turn', 'Trill'], 'The vertical stroke through the mordent indicates the lower neighbour.'],
    ['clef', 'Which instrument commonly reads this clef?', 'Viola', ['Flute', 'Trumpet', 'Tuba'], 'The alto clef places middle C on the middle line and is commonly used for viola.'],
  ]],
  [4, '6/4', 'bass', 'Bbm', 'B,2 D2 F2 G2 A2 F2 | !>!B,4 z2 F6 |]', [
    ['meter', 'How many crotchet beats fill bar 1?', 'Six', ['Three', 'Four', 'Nine'], 'The numerator of 6/4 gives six crotchet beats.'],
    ['articulation', 'What does the mark above the first note of bar 2 indicate?', 'An accent', ['A staccato', 'A trill', 'A fermata'], 'The > mark is an accent, giving the note extra emphasis.'],
    ['duration', 'How long is the rest in bar 2?', 'One crotchet beat', ['Two crotchet beats', 'Three crotchet beats', 'One quaver'], 'The crotchet rest lasts one crotchet beat.'],
  ]],
  [4, '9/4', 'alto', 'Db', 'D2 F2 A2 c2 B2 A2 F2 E2 D2 | D8 z2 F8 |]', [
    ['meter', 'How many crotchet beats fill the first bar?', 'Nine', ['Six', 'Eight', 'Twelve'], 'The numerator of 9/4 gives nine crotchet beats.'],
    ['duration', 'How long is the first note of bar 2?', 'Four crotchet beats', ['Two crotchet beats', 'Three crotchet beats', 'Eight crotchet beats'], 'The note is a semibreve, worth four crotchet beats.'],
    ['key', 'How many flats are in the key signature?', 'Five', ['Two', 'Three', 'Four'], 'D♭ major has five flats, in the order B–E–A–D–G.'],
  ]],
  [5, '5/8', 'tenor', 'C', '!accent!C D !accent!E F G | !accent!A B !accent!c B G |]', [
    ['grouping', 'How are the accented groups divided in bar 1?', '2 + 3 quavers', ['3 + 2 quavers', '2 + 2 quavers', '5 + 2 quavers'], 'The accents fall on the first and third quavers, giving 2 + 3.'],
    ['clef', 'What pitch lies on the fourth line from the bottom in tenor clef?', 'C', ['E', 'G', 'A'], 'Tenor C clef places middle C on the fourth line from the bottom.'],
    ['meter', 'How many quavers fill bar 2?', 'Five', ['Three', 'Four', 'Seven'], 'The numerator of 5/8 gives five quavers per bar.'],
  ]],
  [5, '7/8', 'treble', 'D', '!accent!D E !accent!F G !accent!A B c | d7 |]', [
    ['grouping', 'What is the accented grouping in bar 1?', '2 + 2 + 3 quavers', ['3 + 2 + 2 quavers', '2 + 3 + 2 quavers', '3 + 3 quavers'], 'Accents on quavers 1, 3 and 5 divide the bar into 2 + 2 + 3.'],
    ['pitch', 'What pitch does the final note of bar 2 have?', 'D', ['C', 'E', 'F'], 'The last note is D, on the fourth treble line.'],
    ['duration', 'How many quavers does the final note last?', 'Seven', ['Three', 'Four', 'Six'], 'The double-dotted minim lasts four plus two plus one quavers.'],
  ]],
  [5, '4/4', 'treble', 'G', '%%score {1 2}\nV:1 clef=treble\nV:2 clef=bass\n[V:1] [GB]4 [AD]4 | [DFA]4 [GBd]4 |]\n[V:2] G,4 D,4 | D,4 G,4 |]', [
    ['cadence', 'What cadence ends the extract?', 'Perfect cadence', ['Plagal cadence', 'Imperfect cadence', 'Interrupted cadence'], 'The last two chords are D–F♯–A and G–B–D, V–I in G major.'],
    ['inversion', 'What is the position of the final chord?', 'Root position', ['First inversion', 'Second inversion', 'Third inversion'], 'The bass is G, the root of the final G major chord.'],
    ['duration', 'How long does each chord in bar 2 last?', 'Two crotchet beats', ['One crotchet beat', 'Three crotchet beats', 'Four crotchet beats'], 'Each chord is written as a minim.'],
  ]],
];

function additionalContextSets() {
  return extracts.map(([grade, meter, clef, key, notes, items]) => {
    const grandStaff = notes.startsWith('%%score');
    const notation = {
      abc: grandStaff
        ? `X:1\nM:${meter}\nL:1/8\nK:${key}\n${notes}`
        : `X:1\nM:${meter}\nL:1/8\nK:${key}\nV:1 clef=${clef}\n${notes}`,
      alt: `A ${meter} extract in ${grandStaff ? 'grand staff' : clef + ' clef'}`,
      barCount: 2,
    };
    return items.map(([skill, question, correct, wrong, explanation]) => ({
      category: 'music-in-context', grade, questionForm: `score-${skill}`,
      question, correct, answer: correct, options: [correct, ...wrong], explanation, notation,
      optionExplanations: Object.fromEntries(wrong.map((option) => [option, `“${option}” does not match the score. ${explanation}`])),
    }));
  });
}

export { additionalContextSets };
