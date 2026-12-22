/**
 * `work`, remembering its answer for each text it's given, for pure functions that are asked the
 * same few things over and over. Keeps at most `limit` answers, then starts afresh, so what someone
 * types one letter at a time doesn't pile up while the app stays open.
 */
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
