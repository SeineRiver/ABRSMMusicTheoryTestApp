import { buildExplanation, ensureQuestionMetadata } from './question-bank.js';
import { formatKeySignatureAnswer, formatRestAnswers, formatTonicTriadAnswer } from './quiz-engine.js';
import { renderNotation, renderTimeSignaturePrompt } from './notation.js';

function categoryLabel(category) {
  return {
    intervals: 'Intervals',
    pitches: 'Pitch',
    'tonic-triads': 'Tonic triads',
    'key-signatures': 'Key signatures',
    'time-signatures': 'Time signatures',
    terms: 'Terms & signs',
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
  switch (item?.questionForm) {
    case 'clef-transposition': {
      const shift = item.optionShifts?.[String(selectedValue)];
      const range = shift === undefined ? 'an incorrect pitch range' : shift === 0 ? 'the same octave' : `${Math.abs(shift)} octave${Math.abs(shift) === 1 ? '' : 's'} ${shift > 0 ? 'higher' : 'lower'}`;
      return `This option places the melody in ${range}. The task asks for ${item.transpositionDirection} in ${item.targetClef || 'the target'} clef; check the clef and the register together.`;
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
      return `The interval name must match both its number and quality. Count letter steps for the number, then semitones and accidentals for the quality. ${item.explanation || ''}`.trim();
    case 'note-naming':
      return `Start from the clef's reference line, count staff steps to the notehead, then apply the key signature. ${item.explanation || ''}`.trim();
    case 'scale-identification':
      return `Compare the half-step pattern and the altered scale degrees; minor forms differ in how they treat the sixth and seventh. ${item.explanation || ''}`.trim();
    case 'scale-degree':
      return `Count scale notes from the tonic, not from the note shown. ${item.explanation || ''}`.trim();
    case 'time-signature-identification':
      return `Count the beats in each bar and the value that receives one beat, then match the notation to the signature. ${item.explanation || ''}`.trim();
    case 'time-signature-classification':
      return `Check how each beat subdivides: two parts indicate simple time, three indicate compound time, and unequal beat groups indicate irregular time. ${item.explanation || ''}`.trim();
    case 'rhythm-value':
    case 'irregular-division':
      return `Count the note or rest value, or the number of equal subdivisions shown. ${item.explanation || ''}`.trim();
    case 'triad-builder':
      return `Check the root, third, and fifth in order. Apply written accidentals to the correct note, or place them in the key signature when the question asks for one. ${item.explanation || ''}`.trim();
    case 'triad-inversion':
      return `Identify the lowest note first; the bass note tells you whether the triad is in root position, first inversion, or second inversion. ${item.explanation || ''}`.trim();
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

function questionFromHistoryAttempt(attempt) {
  const snapshot = historySnapshotForAttempt(attempt);
  const correct = deserializeHistoryValue(attempt?.correctAnswer);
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
    restCount: snapshot.restCount ?? (Array.isArray(correct) ? correct.length : undefined),
  };
  if (!item.explanation) {
    item.explanation = typeof correct === 'string'
      ? buildExplanation(question, correct)
      : `The correct answer is “${formatHistoryAnswer(item, correct)}”.`;
  }
  return ensureQuestionMetadata(item);
}

function historyLabelForItem(item) {
  return item.grade ? `Grade ${item.grade} · ${categoryLabel(item.category)}` : categoryLabel(item.category);
}

function appendHistoryVisual(card, item) {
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
  appendHistoryParagraph(card, 'Your answer', formatHistoryAnswer(item, deserializeHistoryValue(attempt.selectedAnswer)));
  appendHistoryParagraph(card, 'Correct answer', formatHistoryAnswer(item, item.correct));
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

export { categoryLabel, deserializeHistoryValue, formatHistoryAnswer, buildWrongAnswerExplanation, questionFromHistoryAttempt, appendHistoryAttempt };
