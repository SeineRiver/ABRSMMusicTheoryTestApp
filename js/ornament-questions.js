
const ornaments = [
  {
    name: 'Turn', sign: 'turn', steps: [1, 0, -1, 0], lengths: [1, 1, 1, 1],
    contrast: 'A turn uses both neighbours in order: above, main, below, main.',
  },
  {
    name: 'Upper mordent', sign: 'uppermordent', steps: [0, 1, 0], lengths: [1, 1, 2],
    contrast: 'An upper mordent makes one quick visit to the note above the main note.',
  },
  {
    name: 'Lower mordent', sign: 'lowermordent', steps: [0, -1, 0], lengths: [1, 1, 2],
    contrast: 'A lower mordent makes one quick visit to the note below the main note.',
  },
  {
    name: 'Trill', sign: 'trill', steps: [0, 1, 0, 1, 0, 1, 0, 1], lengths: [1, 1, 1, 1, 1, 1, 1, 1],
    contrast: 'A trill alternates repeatedly between the main note and its upper neighbour.',
  },
];

const labels = ['A', 'B', 'C', 'D'];
const staffPitches = {
  treble: ['D', 'E', 'F', 'G', 'A', 'B', 'c'],
  bass: ['G,', 'A,', 'B,', 'C', 'D', 'E', 'F'],
};
const roles = { '-1': 'Below', 0: 'Main', 1: 'Above' };

function ornamentQuestions(shuffle) {
  return Object.entries(staffPitches).flatMap(([clef, pitches]) => (
    [1, 2, 3, 4, 5].flatMap((index) => ornaments.map((ornament) => {
      const main = pitches[index];
      const mainName = main[0].toUpperCase();
      const header = `X:1\nM:2/4\nL:1/16\nK:C\nV:1 clef=${clef}\n`;
      const expanded = (annotated) => {
        const notes = ornament.steps.map((step, i) => (
          (annotated ? `"^${roles[step]}"` : '') + pitches[index + step] + ornament.lengths[i]
        ));
        return notes.length === 8
          ? `${notes.slice(0, 4).join('')} ${notes.slice(4).join('')}`
          : `${notes.join('')} ${main}4`;
      };
      const candidates = shuffle(ornaments);
      const correct = labels[candidates.indexOf(ornament)];
      const sequence = ornament.steps.map((step) => pitches[index + step][0].toUpperCase()).join('–');
      return {
        category: 'terms',
        grade: 5,
        questionForm: 'written-ornament',
        answerType: 'notation-choice',
        question: `Which ornament sign on ${mainName} matches the written-out figure?`,
        answer: correct,
        correct,
        options: labels,
        notation: { abc: `${header}${expanded(false)} |]`, alt: 'Written-out ornament in a single bar' },
        optionNotations: Object.fromEntries(candidates.map(({ sign }, i) => [
          labels[i], { abc: `${header}!${sign}!${main}8 |]`, alt: `Ornament sign option ${labels[i]}` },
        ])),
        optionExplanations: Object.fromEntries(candidates.flatMap((candidate, i) => candidate === ornament
          ? [] : [[labels[i], `${candidate.contrast} The notes here are ${sequence}, which match the ${ornament.name.toLowerCase()}.`]])),
        explanation: `The main note is ${mainName}. Read the quick notes in order: ${sequence}. ${ornament.contrast}`,
        solutionNotation: {
          abc: `${header}${expanded(true)} |]`,
          alt: 'Written-out figure labelled Main, Above and Below',
          highlightNotes: ornament.steps.flatMap((step, i) => step === 0 ? [i] : []),
        },
      };
    }))
  ));
}

export { ornamentQuestions };
