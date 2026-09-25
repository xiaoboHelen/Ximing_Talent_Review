import type { Project } from "./model";
export function validateConfiguration(p: Project) {
  if (![p.name, p.organization, p.period].every((x) => x.trim()))
    throw Error("请填写项目名称、组织/团队名称和周期");
  if (p.modelVersion !== 2) {
    const qs = [...p.potential, ...p.risk];
    if (
      !p.potential.length ||
      !p.risk.length ||
      new Set(qs.map((q) => q.id)).size !== qs.length ||
      qs.some(
        (q) => !q.text.trim() || !Number.isFinite(q.weight ?? 1) || (q.weight ?? 1) <= 0,
      )
    )
      throw Error("题库不能为空，题目编号须唯一且权重须为正数");
    for (const t of [p.potentialThresholds, p.riskThresholds])
      if (!(t[0] >= 1 && t[0] < t[1] && t[1] <= 6)) throw Error("评分分界无效");
    return;
  }
  const fixed = new Set(["id", "name", "password", "department", "position", "evaluatorId", "evaluatorName", "performance", "performancePrevious", "performanceEarlier", "employeeCount"]);
  for (const k of [p.organizationColumn, p.evaluatorLevelColumn, p.employeeLevelColumn]) {
    if (k && fixed.has(k)) throw Error(`动态列名“${k}”与固定字段冲突`);
  }
  if (p.organizationColumn && p.evaluatorLevelColumn && p.organizationColumn === p.evaluatorLevelColumn) throw Error("组织归属列名与职级列名不能相同");
  const levels = (p.levels ?? []).map(x => x.trim()).filter(Boolean);
  if (new Set(levels).size !== levels.length) throw Error("可选职级不能重复或为空");
  const r = p.performanceRules;
  if (
    !r ||
    !r.gradeMap.length ||
    r.gradeMap.some((g) => !g.grade.trim() || !Number.isFinite(g.score)) ||
    new Set(r.gradeMap.map((g) => g.grade.trim())).size !== r.gradeMap.length
  )
    throw Error("绩效等级不能为空或重复，分数必须有效");
  if (
    r.yearWeights.length !== 3 ||
    r.yearWeights.some((w) => !Number.isFinite(w) || w < 0) ||
    Math.abs(r.yearWeights.reduce((a, b) => a + b, 0) - 1) > 0.000001
  )
    throw Error("三年权重须为非负数且合计 100%");
  if (
    !Number.isFinite(r.mediumBoundary) ||
    !Number.isFinite(r.highBoundary) ||
    r.mediumBoundary >= r.highBoundary
  )
    throw Error("高绩效分界必须大于中绩效分界");
  if (
    !p.dimensions?.length ||
    p.dimensions.some(
      (d) =>
        !d.name.trim() ||
        !p.potential.some((q) => q.dimension === d.id),
    )
  )
    throw Error("潜力维度（至少一个；旧版五个维度）必须填写名称且各至少有一道题");
  if (new Set(p.dimensions.map(d=>d.name.trim())).size !== p.dimensions.length) throw Error("潜力维度名称不能重复");
  const ids = new Set<string>();
  for (const q of [...p.potential, ...p.risk]) {
    if (
      !q.id ||
      ids.has(q.id) ||
      !q.text.trim() ||
      (p.modelVersion !== 2 && (!Number.isFinite(q.weight ?? 0) || (q.weight ?? 0) <= 0 || typeof q.reverse !== "boolean"))
    )
      throw Error("题目不能为空、编号须唯一、权重须大于零");
    ids.add(q.id);
  }
  if (p.potential.some((q) => !p.dimensions?.some((d) => d.id === q.dimension)))
    throw Error("潜力题必须归属有效维度");
  if (
    !p.risk.length ||
    !p.mobilityQuestions?.length ||
    p.mobilityQuestions.some((q) => !q.text.trim()) ||
    new Set(p.mobilityQuestions.map((q) => q.id)).size !==
      p.mobilityQuestions.length
  )
    throw Error("风险和意愿题库不能为空，意愿编号须唯一");
  for (const t of [p.potentialThresholds, p.riskThresholds])
    if (!(t[0] >= 1 && t[0] < t[1] && t[1] <= 6))
      throw Error("评分分界须满足 1 ≤ 低中分界 < 中高分界 ≤ 6");
  for (const e of p.employees)
    for (const grade of [
      e.performance,
      e.performancePrevious,
      e.performanceEarlier,
    ])
      if (grade && !r.gradeMap.some((g) => g.grade === grade))
        throw Error(`员工 ${e.id} 的绩效等级 ${grade} 尚未映射`);
}
