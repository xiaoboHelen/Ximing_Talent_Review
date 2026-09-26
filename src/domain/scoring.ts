import type { Assessment, Question, Level } from "./model";
export function questionResult(
  questions: Question[],
  answers: Assessment["answers"],
  thresholds: [number, number],
  strict = false,
): { mean: number | null; level: Level } {
  const valid = (q: Question) =>
    typeof answers[q.id] === "number" &&
    Number(answers[q.id]) >= 1 &&
    Number(answers[q.id]) <= 6;
  if (
    strict &&
    questions.some((q) => !valid(q) || !Number.isInteger(answers[q.id]))
  )
    return { mean: null, level: "未知" };
  const dimensions = [
    ...new Set(questions.map((q) => q.dimension).filter(Boolean)),
  ];
  const groups =
    dimensions.length > 1
      ? dimensions.map((d) => questions.filter((q) => q.dimension === d))
      : [questions];
  const means = groups
    .map((g) => {
      let sum = 0,
        w = 0;
      for (const q of g) {
        if (!valid(q)) continue;
        const n = Number(answers[q.id]);
        const weight = strict ? 1 : (q.weight ?? 1);
        sum += (strict ? n : q.reverse ? 7 - n : n) * weight;
        w += weight;
      }
      return w ? sum / w : null;
    })
    .filter((v): v is number => v !== null);
  if (!means.length) return { mean: null, level: "未知" };
  const mean = means.reduce((a, b) => a + b, 0) / means.length;
  return {
    mean,
    level: mean < thresholds[0] ? "低" : mean < thresholds[1] ? "中" : "高",
  };
}
