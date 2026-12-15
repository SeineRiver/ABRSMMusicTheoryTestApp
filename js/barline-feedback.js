function barlineFeedback(answer, correct) {
  const parse = (value) => {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  };
  const chosen = parse(answer);
  const expected = parse(correct);
  return (gap) => {
    const isCorrect = expected.includes(gap);
    const wasChosen = chosen.includes(gap);
    return {
      visible: isCorrect || wasChosen,
      correct: isCorrect && wasChosen,
      missed: isCorrect && !wasChosen,
      wrong: wasChosen && !isCorrect,
    };
  };
}

export { barlineFeedback };
