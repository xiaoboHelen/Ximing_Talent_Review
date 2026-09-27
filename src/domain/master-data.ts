import { randomSecret } from "../crypto/vault";
import type { Project, Employee, Level } from "./model";
export type MasterKind = "evaluators" | "employees" | "positions";
export type InputRow = Record<string, string>;
export const titles = {
  evaluators: "评估人员",
  employees: "被评估人员",
  positions: "关键岗位管理",
};
export const orgValue = (r: {
  organizationValue?: string;
  department?: string;
}) => r.organizationValue ?? r.department ?? "";
export function performanceResult(
  p: Project,
  e: Employee,
): { score: number | null; level: Level } {
  if (p.modelVersion !== 2 || !p.performanceRules)
    return { score: null, level: p.performanceMap[e.performance] ?? "未知" };
  const rules = p.performanceRules;
  let sum = 0,
    weight = 0;
  for (const [i, grade] of [
    e.performance,
    e.performancePrevious,
    e.performanceEarlier,
  ].entries()) {
    if (!grade) continue;
    const g = rules.gradeMap.find((x) => x.grade === grade);
    if (!g) return { score: null, level: "未知" };
    sum += g.score * rules.yearWeights[i];
    weight += rules.yearWeights[i];
  }
  if (!weight) return { score: null, level: "未知" };
  const value = sum / weight;
  return {
    score: value,
    level:
      value >= rules.highBoundary
        ? "高"
        : value >= rules.mediumBoundary
          ? "中"
          : "低",
  };
}
export function columns(p: Project, k: MasterKind) {
  const fixed =
    k === "evaluators"
      ? ["id", "name", "position"]
      : k === "employees"
        ? ["id", "name", "position", "evaluatorId", "evaluatorName"]
        : ["id", "name", "department", "现任负责人"];
  const dynamic = [
    p.organizationColumn ?? "部门",
    p.levelColumn ?? "职级",
  ].filter(Boolean);
  const all = [
    ...fixed,
    ...dynamic,
    ...(k === "employees"
      ? ["performance", "performancePrevious", "performanceEarlier"]
      : []),
  ];
  if (
    new Set(all).size !== all.length ||
    dynamic.some((x) =>
      [
        "__proto__",
        "constructor",
        "prototype",
        "password",
        "source",
        "level",
        "organizationValue",
        "employeeCount",
      ].includes(x),
    )
  )
    throw Error("动态列名与固定字段或其他动态列名冲突");
  return all;
}
export function validateRow(p: Project, k: MasterKind, r: InputRow) {
  for (const key of [
    "id",
    "name",
    ...(k === "positions" ? ["department"] : ["position"]),
    ...(k === "employees" ? ["evaluatorId", "performance"] : []),
  ])
    if (!r[key]?.trim()) throw Error(`${key} 必填`);
  if (["__proto__", "constructor", "prototype"].includes(r.id))
    throw Error("编号不可用");
  if (r.level && p.levels?.length && !p.levels.includes(r.level))
    throw Error("职级不在项目可选列表中");
  if (k === "employees") {
    const ev = p.evaluators.find((e) => e.id === r.evaluatorId);
    if (!ev) throw Error("评估人不存在");
    if (r.evaluatorName && r.evaluatorName !== ev.name)
      throw Error("评估人姓名与编号不匹配");
    for (const key of [
      "performance",
      "performancePrevious",
      "performanceEarlier",
    ])
      if (
        r[key] &&
        !(p.modelVersion === 2 && p.performanceRules
          ? p.performanceRules.gradeMap.some((g) => g.grade === r[key])
          : Object.hasOwn(p.performanceMap, r[key]))
      )
        throw Error(`${key} 绩效等级未映射`);
  }
}
export function mergeRows(
  p: Project,
  k: MasterKind,
  rows: InputRow[],
  source: "import" | "manual",
) {
  if (p.bundleId) throw Error("已分发项目的基础信息已冻结");
  const n = structuredClone(p);
  const changes: {
    id: string;
    type: string;
    fields: string[];
    values: Record<string, { before: unknown; after: unknown }>;
  }[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    validateRow(p, k, r);
    if (seen.has(r.id)) throw Error("编号重复");
    seen.add(r.id);
    const list = n[k] as unknown as Record<string, unknown>[];
    const index = list.findIndex((x) => x.id === r.id);
    const old = list[index];
    const allowed = [
      "id",
      "name",
      "organizationValue",
      "level",
      ...(k === "evaluators"
        ? ["position"]
        : k === "employees"
          ? [
              "position",
              "evaluatorId",
              "evaluatorName",
              "performance",
              "performancePrevious",
              "performanceEarlier",
            ]
          : ["department", "incumbent"]),
    ];
    const fields = Object.fromEntries(
      allowed
        .filter((key) => Object.hasOwn(r, key))
        .map((key) => [key, r[key]]),
    );
    const next: Record<string, unknown> = { ...old, ...fields };
    if (!old) {
      next.source = source;
      if (k === "evaluators") next.password = randomSecret();
    }
    if (k !== "positions")
      next.department = String(next.organizationValue ?? next.department ?? "");
    if (k === "employees")
      next.evaluatorName =
        n.evaluators.find((e) => e.id === r.evaluatorId)?.name ?? "";
    const diff = Object.keys(fields).filter((key) => old?.[key] !== next[key]);
    changes.push({
      id: r.id,
      type: !old ? "新增" : diff.length ? "更新" : "未变化",
      fields: diff,
      values: Object.fromEntries(
        diff.map((key) => [
          key,
          { before: old?.[key] ?? null, after: next[key] },
        ]),
      ),
    });
    if (index < 0) list.push(next);
    else list[index] = next;
  }
  if (n[k].length > 1000) throw Error("每类最多 1000 条");
  for (const e of n.employees)
    e.evaluatorName =
      n.evaluators.find((x) => x.id === e.evaluatorId)?.name ?? "";
  return { project: n, changes };
}
export function removeRow(
  p: Project,
  k: MasterKind,
  id: string,
  transferId?: string,
) {
  if (p.bundleId) throw Error("已分发项目的基础信息已冻结");
  const n = structuredClone(p);
  if (k === "evaluators") {
    if (
      transferId &&
      (transferId === id || !p.evaluators.some((e) => e.id === transferId))
    )
      throw Error("请选择有效的转交评估人");
    for (const e of n.employees)
      if (e.evaluatorId === id) {
        e.evaluatorId = transferId ?? "";
        e.evaluatorName =
          n.evaluators.find((x) => x.id === transferId)?.name ?? "";
      }
    n.evaluators = n.evaluators.filter((e) => e.id !== id);
  } else if (k === "positions") {
    if (
      [
        ...Object.values(p.raw),
        ...Object.values(p.current).map((x) => x.assessment),
      ].some((a) => a.recommendations.some((r) => r.positionId === id)) ||
      Object.values(p.successionOverrides ?? {}).some((rs) =>
        rs.some((r) => r.positionId === id),
      )
    )
      throw Error("岗位已被继任推荐引用，请先移除关联");
    n.positions = n.positions.filter((e) => e.id !== id);
  } else {
    n.employees = n.employees.filter((e) => e.id !== id);
    delete n.raw[id];
    delete n.current[id];
    if (n.successionOverrides) delete n.successionOverrides[id];
    delete n.plans[id];
  }
  return n;
}
