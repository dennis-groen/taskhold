export function remember<Answer>(
  work: (text: string) => Answer,
  limit: number,
): (text: string) => Answer {
  const answers = new Map<string, { answer: Answer }>();
  return (text) => {
    const known = answers.get(text);
    if (known) return known.answer;
    const answer = work(text);
    if (answers.size >= limit) answers.clear();
    answers.set(text, { answer });
    return answer;
  };
}
