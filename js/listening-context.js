// University of Iowa Electronic Music Studios, Musical Instrument Samples.
// Recordings are freely available for unrestricted project use. See assets/listening/SOURCES.md.
const extraClips = ['violin-pizz', 'cello-pizz', 'cello-arco', 'trumpet-muted-demo', 'cello-tremolo-demo'];
const instruments = {
  flute: ['Flute', 'Woodwind'], oboe: ['Oboe', 'Woodwind'], clarinet: ['Clarinet', 'Woodwind'],
  bassoon: ['Bassoon', 'Woodwind'], violin: ['Violin', 'Strings'], viola: ['Viola', 'Strings'],
  cello: ['Cello', 'Strings'], 'double-bass': ['Double bass', 'Strings'],
  horn: ['French horn', 'Brass'], trumpet: ['Trumpet', 'Brass'],
  trombone: ['Trombone', 'Brass'], tuba: ['Tuba', 'Brass'],
};

const timbres = {
  flute: 'a clear, airy tone', oboe: 'a focused, reedy tone', clarinet: 'a rounded tone with a single-reed sound',
  bassoon: 'a low, buzzy double-reed tone', violin: 'a bright, singing bowed tone',
  viola: 'a darker, mellow bowed tone', cello: 'a warm, resonant bowed tone',
  'double-bass': 'a deep, resonant bowed tone', horn: 'a mellow, rounded brass tone',
  trumpet: 'a bright, penetrating brass tone', trombone: 'a broad, direct brass tone', tuba: 'a deep, rounded brass tone',
};

const groups = [
  [1, ['flute', 'violin', 'trumpet']],
  [1, ['oboe', 'cello', 'tuba']],
  [1, ['clarinet', 'viola', 'horn']],
  [1, ['bassoon', 'double-bass', 'trombone']],
  [2, ['flute', 'oboe', 'clarinet', 'bassoon']],
  [2, ['violin', 'viola', 'cello', 'double-bass']],
  [2, ['trumpet', 'horn', 'trombone', 'tuba']],
  [3, ['oboe', 'clarinet']],
  [3, ['violin', 'viola']],
  [3, ['trumpet', 'horn']],
  [3, ['cello', 'double-bass']],
  [4, ['flute', 'oboe', 'bassoon']],
  [4, ['horn', 'trombone', 'tuba']],
  [4, ['violin', 'viola', 'cello']],
  [5, ['oboe', 'clarinet', 'bassoon']],
  [5, ['trumpet', 'horn', 'trombone']],
  [5, ['violin', 'viola', 'cello', 'double-bass']],
];

function listeningContextSets() {
  const sets = groups.map(([grade, ids]) => {
    if (grade === 1) return ids.map((id) => {
      const [, family] = instruments[id];
      return {
        category: 'music-in-context', grade, questionForm: 'listening-family',
        question: 'Which orchestral family does this instrument belong to?',
        audioClips: [id], correct: family, answer: family,
        options: ['Woodwind', 'Strings', 'Brass', 'Percussion'],
        explanation: `The recording is of a ${instruments[id][0].toLowerCase()}, a member of the ${family.toLowerCase()} family.`,
        optionExplanations: Object.fromEntries(['Woodwind', 'Strings', 'Brass', 'Percussion']
          .filter((option) => option !== family).map((option) => [option, `The sound is a ${instruments[id][0].toLowerCase()}, which belongs to ${family.toLowerCase()}.`])),
      };
    });
    const names = ids.map((id) => instruments[id][0]);
    if (grade >= 3) {
      // Compare two recordings from the same family in a specified order.
      return ids.flatMap((first) => ids.filter((second) => second !== first).map((second) => {
        const correct = `${instruments[first][0]}, then ${instruments[second][0]}`;
        const wrong = [...new Set([
          `${instruments[second][0]}, then ${instruments[first][0]}`,
          ...ids.filter((id) => id !== first && id !== second).map((id) => `${instruments[first][0]}, then ${instruments[id][0]}`),
          ...Object.values(instruments).filter(([name, family]) => family === instruments[first][1] && name !== instruments[first][0] && name !== instruments[second][0])
            .map(([name]) => `${name}, then ${instruments[second][0]}`),
          ...ids.filter((id) => id !== first && id !== second).map((id) => `${instruments[id][0]}, then ${instruments[second][0]}`),
        ])].slice(0, 3);
        const explanation = `Clip 1 is ${instruments[first][0]}; clip 2 is ${instruments[second][0]}. Listen for ${timbres[first]} in clip 1 and ${timbres[second]} in clip 2.`;
        return {
          category: 'music-in-context', grade, questionForm: 'listening-comparison',
          question: 'Listen to both clips. Which instruments play in this order?',
          audioClips: [first, second], correct, answer: correct, options: [correct, ...wrong], explanation,
          optionExplanations: Object.fromEntries(wrong.map((option) => [option, `This order does not match the clips. ${explanation}`])),
        };
      }));
    }
    return ids.map((id) => {
      const correct = instruments[id][0];
      const wrong = names.filter((name) => name !== correct);
      // Two-instrument comparisons include related instruments from the same family.
      const family = instruments[id][1];
      const options = [...new Set([correct, ...wrong, ...Object.values(instruments)
        .filter(([name, group]) => group === family && name !== correct).map(([name]) => name)])].slice(0, 4);
      const explanation = `This is a ${correct.toLowerCase()}. Listen for ${timbres[id]}. Compare that sound with the other ${family.toLowerCase()} instruments.`;
      return {
        category: 'music-in-context', grade, questionForm: 'listening-instrument',
        question: 'Which instrument is playing in this recording?',
        audioClips: [id], correct, answer: correct, options, explanation,
        optionExplanations: Object.fromEntries(options.filter((option) => option !== correct)
          .map((option) => [option, `${option} is a different instrument. ${explanation}`])),
      };
    });
  });
  const seen = new Set();
  return sets.map((set) => set.filter((question) => {
    const id = `listening-${question.grade}-${question.questionForm}-${question.audioClips.join('-')}`;
    if (seen.has(id)) return false;
    seen.add(id);
    question.questionId = id;
    return true;
  })).filter((set) => set.length);
}

function listeningClipPath(id) {
  return (Object.hasOwn(instruments, id) || extraClips.includes(id)) ? `assets/listening/${id}.wav` : null;
}

export { listeningContextSets, listeningClipPath };
