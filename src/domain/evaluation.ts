import {
  complete,
  type Assessment,
  type Project,
} from "./model";
import { orgValue, performanceResult } from "./master-data";
import { questionResult } from "./scoring";
export { questionResult } from "./scoring";
function stable(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object")
    return (
      "{" +
      Object.keys(v)
        .sort()
        .map(
          (k) =>
            JSON.stringify(k) + ":" + stable((v as Record<string, unknown>)[k]),
        )
        .join(",") +
      "}"
    );
  return JSON.stringify(v);
}
export function savedAssessment(
  p: Project,
  next: Assessment,
  previous?: Assessment,
  now = new Date().toISOString(),
): Assessment {
  const result = structuredClone(next);
  delete result.completedAt;
  if (!complete(p, result)) return result;
  const before = previous ? structuredClone(previous) : undefined;
  if (before) delete before.completedAt;
  if (!before || stable(before) !== stable(result)) result.completedAt = now;
  else if (previous?.completedAt) result.completedAt = previous.completedAt;
  return result;
}
export function teamRows(p: Project, drafts: Record<string, Assessment>) {
  return p.employees.map((e) => {
    const a = drafts[e.id];
    const pot = questionResult(
      p.potential,
      a?.answers ?? {},
      p.potentialThresholds,
      p.modelVersion === 2,
    );
    const risk = questionResult(
      p.risk,
      a?.answers ?? {},
      p.riskThresholds,
      p.modelVersion === 2,
    );
    const perf = performanceResult(p, e);
    return {
      姓名: e.name,
      职位: e.position,
      [p.organizationColumn || "组织/团队归属"]: orgValue(e) || "未填写",
      绩效等级: perf.level === "未知" ? "未知" : perf.level + "绩效",
      潜力分: pot.mean === null ? "待完成" : pot.mean.toFixed(2),
      离职风险: risk.mean === null ? "待完成" : risk.level + "风险",
      接班岗位:
        a?.recommendations
          .map(
            (r) =>
              `${p.positions.find((k) => k.id === r.positionId)?.name ?? r.positionId}（${r.readiness}）`,
          )
          .join("\n") || "—",
      完成时间: !complete(p, a)
        ? "待完成"
        : a?.completedAt
          ? new Date(a.completedAt).toLocaleString()
          : "未记录",
    };
  });
}
