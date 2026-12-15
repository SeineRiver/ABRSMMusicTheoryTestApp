import { appendPerformanceControls } from './performance-playback.js';
import { appendListeningControls } from './listening-playback.js';
import { buildExplanation, ensureQuestionMetadata } from './question-bank.js';
import { formatChordFunctionAnswer, formatKeySignatureAnswer, formatPitchName, formatRestAnswers, formatTonicTriadAnswer } from './quiz-engine.js';
import { renderNotation, renderTimeSignaturePrompt } from './notation.js';

function categoryLabel(category) {
  return {
    intervals: 'Intervals',
    pitches: 'Pitch & Transposition',
    'tonic-triads': 'Triads & Chords',
    'key-signatures': 'Keys & Scales',
    'time-signatures': 'Rhythm',
    'music-in-context': 'Music in Context',
    'adaptive-practice': 'Adaptive practice',
    terms: 'Terms, Signs & Instruments',
  }[category] || 'Music theory';
}

function deserializeHistoryValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch (error) { return value; }
}

function formatHistoryAnswer(item, value) {
  if (value === null || value === undefined || value === '') return '';
  if (item?.answerType === 'key-signature') return formatKeySignatureAnswer(typeof value === 'string' ? value : JSON.stringify(value));
  if (item?.answerType === 'rest-identification') return formatRestAnswers(typeof value === 'string' ? value : JSON.stringify(value));
  if (item?.answerType === 'tonic-triad') return formatTonicTriadAnswer(typeof value === 'string' ? value : JSON.stringify(value));
  if (item?.answerType === 'barline-placement') {
    const gaps = deserializeHistoryValue(value);
    return Array.isArray(gaps) ? gaps.map((gap) => `Gap ${gap}`).join(', ') : '';
  }
  if (item?.answerType === 'accidental-selection') {
    const numbers = deserializeHistoryValue(value);
    if (!Array.isArray(numbers)) return '';
    const expected = value === item.correct;
    return numbers.map((number) => {
      const note = item.accidentalNotes?.find((candidate) => candidate.number === number);
      return expected && note?.written ? `Note ${number} (${note.letter}${note.written})` : `Note ${number}`;
    }).join(', ');
  }
  if (item?.answerType === 'chord-function-labeling') return formatChordFunctionAnswer(value);
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function buildWrongAnswerExplanation(item, selectedValue) {
  if (selectedValue === null || selectedValue === undefined || selectedValue === '') {
    return 'No answer was submitted. Use the key clue in the question and compare it with the explanation before trying this skill again.';
  }
  const selected = formatHistoryAnswer(item, selectedValue);
  const correct = formatHistoryAnswer(item, item?.correct);
  const optionExplanation = item?.optionExplanations?.[String(selectedValue)];
  if (typeof optionExplanation === 'string' && optionExplanation.trim()) return optionExplanation;
  if (item?.answerType === 'barline-placement') {
    const chosen = deserializeHistoryValue(selectedValue);
    const expected = deserializeHistoryValue(item.correct);
    if (Array.isArray(chosen) && Array.isArray(expected)) {
      return [
        ...chosen.filter((gap) => !expected.includes(gap)).map((gap) => `Gap ${gap} is not a bar boundary in this rhythm.`),
        ...expected.filter((gap) => !chosen.includes(gap)).map((gap) => `Place a barline at gap ${gap}.`),
      ].join(' ');
    }
  }
  if (item?.answerType === 'accidental-selection') {
    const numbers = deserializeHistoryValue(selectedValue);
    if (Array.isArray(numbers)) {
      return (item.accidentalNotes || []).flatMap(({ number, letter, accidental, written }) => {
        if (written && !numbers.includes(number)) return [`Note ${number} needs ${letter}${written} because it is the first occurrence of that pitch in the bar.`];
        if (!written && numbers.includes(number)) {
          return [accidental
            ? `Note ${number} is already ${letter}${accidental} from earlier in the bar.`
            : `Note ${number} is ${letter} natural in this key.`];
        }
        return [];
      }).join(' ');
    }
  }
  if (item?.answerType === 'key-signature') {
    const parse = (value) => {
      if (!value || value === 'none') return { accidental: 'none', notes: [] };
      const [accidental, noteList = ''] = String(value).split(':');
      return { accidental, notes: noteList ? noteList.split(',') : [] };
    };
    const chosen = parse(selectedValue);
    const expected = parse(item.correct);
    if (chosen.accidental !== expected.accidental) {
      return `You chose ${chosen.accidental === 'none' ? 'no accidentals' : `${chosen.accidental}s`}; this key needs ${expected.accidental === 'none' ? 'no accidentals' : `${expected.accidental}s`}. Start with the key's correct accidental type, then enter its notes in standard order.`;
    }
    const mismatch = expected.notes.findIndex((note, index) => chosen.notes[index] !== note);
    if (mismatch >= 0) {
      const symbol = expected.accidental === 'sharp' ? '♯' : '♭';
      const chosenNote = chosen.notes[mismatch];
      return `In the standard ${expected.accidental} order, position ${mismatch + 1} is ${expected.notes[mismatch]}${symbol}; you entered ${chosenNote ? `${chosenNote}${symbol}` : 'nothing'} there. A key signature must keep the accidentals in that order.`;
    }
    if (chosen.notes.length !== expected.notes.length) {
      return `You entered ${chosen.notes.length} accidental${chosen.notes.length === 1 ? '' : 's'}; this key needs ${expected.notes.length}. Stop after the required number in standard order.`;
    }
  }
  if (item?.answerType === 'rest-identification') {
    const parse = (value) => {
      try { return typeof value === 'string' ? JSON.parse(value) : value; } catch (error) { return null; }
    };
    const chosen = parse(selectedValue);
    const expected = parse(item.correct);
    if (Array.isArray(chosen) && Array.isArray(expected)) {
      const labels = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];
      const mismatch = expected.findIndex((rest, index) => !chosen[index] || rest.units !== chosen[index].units || Boolean(rest.dotted) !== Boolean(chosen[index].dotted));
      if (mismatch >= 0) {
        const expectedLabel = formatHistoryAnswer(item, JSON.stringify([expected[mismatch]])).replace(/^Rest 1: /, '');
        const chosenLabel = chosen[mismatch] ? formatHistoryAnswer(item, JSON.stringify([chosen[mismatch]])).replace(/^Rest 1: /, '') : 'no value';
        return `Your ${labels[mismatch] || `${mismatch + 1}th`} rest is ${chosenLabel}; it should be ${expectedLabel}. Count that blank inside its beat group and include any dot in its duration.`;
      }
      if (chosen.length !== expected.length) return `You entered ${chosen.length} rest value${chosen.length === 1 ? '' : 's'}, but the score has ${expected.length} blanks. Add one value for each numbered blank.`;
    }
  }
  if (item?.answerType === 'tonic-triad') {
    const parse = (value) => {
      try { return typeof value === 'string' ? JSON.parse(value) : value; } catch (error) { return null; }
    };
    const chosen = parse(selectedValue);
    const expected = parse(item.correct);
    if (chosen && expected && Array.isArray(chosen.notes) && Array.isArray(expected.notes)) {
      if (chosen.signature !== expected.signature) {
        const wanted = formatKeySignatureAnswer(expected.signature);
        const got = formatKeySignatureAnswer(chosen.signature);
        return `Your key signature is ${got}; this question requires ${wanted}. Check both the accidental type and the number and order of notes in the signature zone.`;
      }
      if (chosen.notes.length !== expected.notes.length) return `You entered ${chosen.notes.length} notes. This question needs exactly three: the root, third, and fifth.`;
      const showNote = (note) => formatPitchName(note);
      const missing = expected.notes.filter((note) => !chosen.notes.includes(note));
      if (missing.length) return `This triad is missing ${missing.map(showNote).join(', ')}. Check the root, third, fifth, and their accidentals.`;
      if (chosen.notes[0] !== expected.notes[0]) return `The root, ${showNote(expected.notes[0])}, must be the lowest note for root position. Your lowest note was ${showNote(chosen.notes[0])}.`;
    }
  }
  if (item?.answerType === 'chord-function-labeling') {
    const parse = (value) => {
      try { return Array.isArray(value) ? value : JSON.parse(value); } catch (error) { return null; }
    };
    const chosen = parse(selectedValue);
    const expected = parse(item.correct);
    if (Array.isArray(chosen) && Array.isArray(expected)) {
      const mismatch = expected.findIndex((roman, index) => chosen[index] !== roman);
      if (mismatch >= 0) {
        const chord = item.chordFunctions?.[mismatch];
        const notes = chord?.notes?.length ? ` Its notes are ${chord.notes.join(', ')}.` : '';
        return `Chord ${mismatch + 1} is labeled ${chosen[mismatch] || 'not labeled'}; it should be ${expected[mismatch]}${chord?.name ? ` (${chord.name})` : ''}.${notes} Compare the chord root with the key's scale degrees: I is tonic, IV is subdominant, and V is dominant. ${item.explanation || ''}`.trim();
      }
      if (chosen.length !== expected.length) return `You labeled ${chosen.length} chords, but this progression has ${expected.length}. Assign one Roman numeral to each chord.`;
    }
  }
  switch (item?.questionForm) {
    case 'clef-transposition': {
      const shift = item.optionShifts?.[String(selectedValue)];
      const range = shift === undefined ? 'an incorrect pitch range' : shift === 0 ? 'the same octave' : `${Math.abs(shift)} octave${Math.abs(shift) === 1 ? '' : 's'} ${shift > 0 ? 'higher' : 'lower'}`;
      const correctShift = item.optionShifts?.[String(item.correct)];
      const correctRange = correctShift === undefined ? item.transpositionDirection : correctShift === 0 ? 'the same octave' : `${Math.abs(correctShift)} octave${Math.abs(correctShift) === 1 ? '' : 's'} ${correctShift > 0 ? 'higher' : 'lower'}`;
      return `Your choice moves the melody ${range}; this task requires it ${correctRange} in ${item.targetClef || 'the target'} clef. Change the clef, then move every note by the required register.`;
    }
    case 'rhythm-grouping':
      return `Your choice groups the notes as ${selected}; the score shows ${correct}. Other groupings can be used in this meter, but they do not match the beams or accents shown.`;
    case 'cadence-identification': {
      const descriptions = {
        'Perfect cadence': 'moves from V to I',
        'Plagal cadence': 'moves from IV to I',
        'Imperfect cadence': 'ends on V and sounds unresolved',
        'Interrupted cadence': 'moves from V to a substitute tonic chord, often vi',
      };
      return `${selected} ${descriptions[selected] ? descriptions[selected] + ';' : 'has a different chord pattern;'} the shown progression is ${correct}. ${item.explanation || ''}`.trim();
    }
    case 'cadence-chord-choice': {
      const selectedFunction = String(selectedValue).split(':')[0];
      const requiredFunction = String(item.correct).split(':')[0];
      return `${selectedFunction} is not the chord function required here; this cadence needs ${requiredFunction}. ${item.explanation || ''}`.trim();
    }
    case 'interval-identification':
    case 'compound-interval-identification':
      return `You chose ${selected}; the notes shown form ${correct}. Count letter steps for the interval number, then semitones and accidentals for its quality. ${item.explanation || ''}`.trim();
    case 'note-naming':
      return `${selected} does not match the notehead's staff position and key signature; the note is ${correct}. Start from the clef's reference line, count line/space steps, then apply the signature. ${item.explanation || ''}`.trim();
    case 'enharmonic-equivalence':
      return `${selected} does not sound at the same pitch as the written note; the matching enharmonic spelling is ${correct}. Enharmonic notes use different spellings for the same pitch. ${item.explanation || ''}`.trim();
    case 'instrument-transposition':
      return `You chose ${selected}, but the instrument's transposition is ${item.question.match(/sounds ([^.]+)\./)?.[1] || 'not the one required'}; this gives ${correct}. ${item.explanation || ''}`.trim();
    case 'scale-identification':
      return `${selected} does not match the scale's half-step pattern or altered degrees; the notes shown form ${correct}. Check whether the sixth or seventh is raised, and whether the passage is ascending or descending. ${item.explanation || ''}`.trim();
    case 'melody-key-identification':
      return `${selected} does not fit the melody's tonal centre. Follow the final leading note into the tonic, then use the written accidentals and other notes as supporting clues; the melody is in ${correct}. ${item.explanation || ''}`.trim();
    case 'scale-degree':
      return `${selected} is not the technical name of this note. Read its pitch from the clef and key signature, then count its position from the tonic. The note is ${correct}. ${item.explanation || ''}`.trim();
    case 'time-signature-identification':
      return `${selected} would use a different beat count or beat unit from the bar shown; the signature is ${correct}. Count the groups in each bar, then match the denominator's note value. ${item.explanation || ''}`.trim();
    case 'time-signature-classification':
      return `${selected} describes a different beat subdivision from the signature shown; it is ${correct}. Simple beats divide into two, compound beats into three, and irregular meters group beats in twos and threes. ${item.explanation || ''}`.trim();
    case 'rhythm-value':
    case 'irregular-division':
      return `${selected} does not match the note/rest value or the number of equal subdivisions shown; the answer is ${correct}. Count the written duration or the number inside the tuplet bracket. ${item.explanation || ''}`.trim();
    case 'chromatic-scale':
      return `${selected} does not include every consecutive semitone from the starting note to the octave. The passage is a ${correct}; check the half steps between E–F and B–C as well. ${item.explanation || ''}`.trim();
    case 'triad-builder':
      return `Check the root, third, and fifth, with the root lowest. Apply written accidentals to the correct note, or place them in the key signature when the question asks for one. ${item.explanation || ''}`.trim();
    case 'triad-inversion':
      return `${selected} would put a different chord tone in the bass. Identify the lowest note first; the shown triad is ${correct}. ${item.explanation || ''}`.trim();
    case 'missing-rest':
      return `Add the written values across the bar and check that they equal the time signature. ${item.explanation || ''}`.trim();
    default:
      return `Your choice (${selected}) does not match the notation. ${item.explanation || `The correct answer is ${correct}.`}`.trim();
  }
}

function historySnapshotForAttempt(attempt) {
  const snapshot = deserializeHistoryValue(attempt?.questionSnapshot);
  return snapshot && typeof snapshot === 'object' ? snapshot : {};
}

function restoreClefOptions(item) {
  const melody = item.notation?.abc?.split('\n').at(-1);
  const validClefs = ['treble', 'bass', 'alto', 'tenor'];
  if (!melody || !validClefs.includes(item.targetClef) || !item.options?.length) return null;
  const tokens = melody.trim().split(/\s+/).map((token) => /^([_^=]*)([A-Ga-g])([,']*)4$/.exec(token));
  if (tokens.some((token) => !token)) return null;
  const choices = {};
  for (const label of item.options) {
    const shift = item.optionShifts?.[label];
    if (!Number.isInteger(shift) || Math.abs(shift) > 2 || !/^[A-D]$/.test(label)) return null;
    const notes = tokens.map(([, accidental, letter, marks]) => {
      const octave = (letter === letter.toUpperCase() ? 4 : 5)
        + [...marks].reduce((sum, mark) => sum + (mark === "'" ? 1 : -1), shift);
      const pitch = octave <= 4 ? letter.toUpperCase() + ','.repeat(4 - octave)
        : letter.toLowerCase() + "'".repeat(octave - 5);
      return `${accidental}${pitch}4`;
    });
    choices[label] = {
      abc: `X:1\nM:none\nL:1/4\nK:C\nV:1 clef=${item.targetClef}\n${notes.join(' ')}`,
      alt: `Melody in ${item.targetClef} clef`,
    };
  }
  return choices;
}

function questionFromHistoryAttempt(attempt) {
  const snapshot = historySnapshotForAttempt(attempt);
  const decoded = deserializeHistoryValue(attempt?.correctAnswer);
  const builder = ['tonic-triad', 'rest-identification', 'chord-function-labeling', 'accidental-selection', 'barline-placement'].includes(snapshot.answerType);
  const correct = builder && decoded && typeof decoded === 'object'
    ? JSON.stringify(decoded) : attempt?.correctAnswer ?? null;
  const category = snapshot.category || attempt?.category || 'terms';
  const question = snapshot.question || `${categoryLabel(category)} question`;
  const questionForm = snapshot.questionForm || attempt?.questionForm || 'history-review';
  const item = {
    ...snapshot,
    category,
    questionForm,
    grade: Number(snapshot.grade ?? attempt?.grade) || undefined,
    question,
    correct,
    answer: correct,
    userAnswer: null,
    restCount: snapshot.restCount ?? (Array.isArray(decoded) ? decoded.length : undefined),
  };
  if (item.answerType === 'notation-choice' && !item.optionNotations) item.optionNotations = restoreClefOptions(item);
  if (item.questionForm === 'named-interval' && !item.interval) {
    item.interval = globalThis.window?.ABRSM_INTERVALS?.find(({ name }) => item.question.startsWith(`What is the ${name} above`));
  }
  if (!item.explanation) {
    item.explanation = typeof correct === 'string'
      ? buildExplanation(question, correct)
      : `The correct answer is “${formatHistoryAnswer(item, correct)}”.`;
  }
  return ensureQuestionMetadata(item);
}

function isReplayableQuestion(item) {
  if (!item.question || item.correct === null) return false;
  // Old cadence prompts did not specify enough harmony to grade a replay.
  if (item.questionForm === 'cadence-chord-choice' && item.question.startsWith('Which chord would form ')) return false;
  if (item.answerType === 'notation-choice') {
    return Boolean(item.options?.length && item.options.every((option) => item.optionNotations?.[option]?.abc));
  }
  if (item.answerType === 'tonic-triad') return Boolean(item.triad);
  if (item.answerType === 'rest-identification') return item.restCount > 0;
  if (item.answerType === 'accidental-selection') return Boolean(item.accidentalNotes?.length);
  if (item.answerType === 'barline-placement') return Boolean(item.barlineGaps?.length);
  if (item.questionForm === 'named-interval') return Boolean(item.interval && item.notation?.root && item.options?.length);
  if (['key-signature', 'chord-function-labeling'].includes(item.answerType)) return true;
  return Boolean(item.options?.length);
}

function historyLabelForItem(item) {
  return item.grade ? `Grade ${item.grade} · ${categoryLabel(item.category)}` : categoryLabel(item.category);
}

function appendHistoryVisual(card, item) {
  if (item.listeningEvents?.length && !item.notation) appendPerformanceControls(card, item);
  if (item.audioClips?.length) appendListeningControls(card, item.audioClips);
  if (item.timeSignaturePrompt) {
    const notation = document.createElement('div');
    notation.className = 'review-notation';
    card.appendChild(notation);
    renderTimeSignaturePrompt(notation, item.timeSignaturePrompt);
  } else if (item.notation) {
    const notation = document.createElement('div');
    notation.className = 'review-notation history-notation';
    notation.setAttribute('role', 'img');
    card.appendChild(notation);
    renderNotation(notation, item.notation, 320);
    if (item.listeningEvents?.length) appendPerformanceControls(card, item, item.followScore ? notation : null);
  } else if (item.image) {
    const image = document.createElement('img');
    image.className = 'review-image';
    image.src = item.image;
    image.alt = 'Musical notation for the question';
    card.appendChild(image);
  }
}

function appendHistoryParagraph(card, label, value) {
  const paragraph = document.createElement('p');
  const strong = document.createElement('strong');
  strong.textContent = `${label}:`;
  paragraph.append(strong, document.createTextNode(` ${value || 'No answer'}`));
  card.appendChild(paragraph);
  return paragraph;
}

function appendReviewedAnswer(card, item, label, value) {
  appendHistoryParagraph(card, label, formatHistoryAnswer(item, value));
  const scores = [item.optionNotations?.[value]];
  if (String(value) === item.correct && label === 'Correct answer') scores.push(item.solutionNotation);
  scores.filter(Boolean).forEach((notation) => {
    const score = document.createElement('div');
    score.className = 'review-notation';
    score.setAttribute('role', 'img');
    card.appendChild(score);
    renderNotation(score, notation, 320);
  });
}

function appendHistoryAttempt(parent, attempt) {
  const item = questionFromHistoryAttempt(attempt);
  const card = document.createElement('article');
  card.className = 'review-item history-card';
  const heading = document.createElement('h3');
  heading.textContent = `${historyLabelForItem(item)} · ${item.question}`;
  card.appendChild(heading);
  parent.appendChild(card);
  appendHistoryVisual(card, item);
  appendReviewedAnswer(card, item, 'Your answer', deserializeHistoryValue(attempt.selectedAnswer));
  appendReviewedAnswer(card, item, 'Correct answer', item.correct);
  const explanation = document.createElement('p');
  explanation.className = 'review-explanation';
  const explanationLabel = document.createElement('strong');
  explanationLabel.textContent = 'Explanation:';
  explanation.append(explanationLabel, document.createTextNode(` ${item.explanation}`));
  card.appendChild(explanation);
  if (!attempt.wasCorrect) {
    const wrongReason = document.createElement('p');
    wrongReason.className = 'review-wrong-explanation';
    const wrongLabel = document.createElement('strong');
    wrongLabel.textContent = attempt.timedOut ? 'Review:' : 'Why that answer was wrong:';
    wrongReason.append(wrongLabel, document.createTextNode(` ${buildWrongAnswerExplanation(item, deserializeHistoryValue(attempt.selectedAnswer))}`));
    card.appendChild(wrongReason);
  }
  if (attempt.timedOut) {
    const timedOut = document.createElement('span');
    timedOut.className = 'history-tag';
    timedOut.textContent = 'Timed out';
    card.appendChild(timedOut);
  }
  return card;
}

export {
  categoryLabel, deserializeHistoryValue, formatHistoryAnswer, buildWrongAnswerExplanation,
  questionFromHistoryAttempt, isReplayableQuestion, appendHistoryAttempt,
  appendHistoryVisual, appendHistoryParagraph, appendReviewedAnswer,
};
