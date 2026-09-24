export type Level = "低" | "中" | "高" | "未知";
export type Readiness = "Ready Now" | "1–3 Yrs" | "3+ Yrs";
export type Question = {
  id: string;
  text: string;
  reverse: boolean;
  weight: number;
};
export type Evaluator = {
  id: string;
  name: string;
  department: string;
  password: string;
};
export type Employee = {
  id: string;
  name: string;
  department: string;
  position: string;
  evaluatorId: string;
  performance: string;
};
export type Position = { id: string; name: string; department: string };
export type Recommendation = { positionId: string; readiness: Readiness };
export type Assessment = {
  answers: Record<string, number | null>;
  strengths: string;
  needs: string;
  advice: string;
  mobility: string[];
  mobilityNote: string;
  recommendations: Recommendation[];
};
export type Current = {
  performance: Level;
  potential: Level;
  risk: Level;
  assessment: Assessment;
  dirty: boolean;
};
export type Plan = {
  goals: string;
  actions: string;
  mentor: string;
  measures: string;
  notes: string;
};
export type Submission = {
  format: "talent-return";
  projectId: string;
  bundleId: string;
  evaluatorId: string;
  revision: number;
  exportId: string;
  exportedAt: string;
  assessments: Record<string, Assessment>;
  signature: string;
};
export type Log = { id: string; at: string; action: string; detail: string };
export type Project = {
  id: string;
  name: string;
  organization: string;
  period: string;
  bundleId: string;
  potential: Question[];
  risk: Question[];
  potentialThresholds: [number, number];
  riskThresholds: [number, number];
  performanceMap: Record<string, Level>;
  evaluators: Evaluator[];
  employees: Employee[];
  positions: Position[];
  raw: Record<string, Assessment>;
  current: Record<string, Current>;
  plans: Record<string, Plan>;
  receipts: Record<string, Submission>;
  logs: Log[];
  batches: { id: string; name: string; at: string; html: string }[];
  keys: { publicKey: JsonWebKey; privateKey: JsonWebKey };
  returnSecrets: Record<string, string>;
};
export type ProjectStatus = "未配置" | "配置中" | "评估中" | "已完成";
export type ProjectMetadata = {
  projectId: string;
  name: string;
  organization: string;
  period: string;
  lastOpenedAt?: string;
  status: ProjectStatus;
};
export type EvaluatorData = {
  project: Project;
  evaluatorId: string;
  secret: string;
  drafts: Record<string, Assessment>;
  revision: number;
};
export const labels = [
  "完全不同意",
  "不同意",
  "略有异议",
  "略微同意",
  "同意",
  "完全同意",
];
export const mobilityLabels = [
  "跨区域 / 更换 base 地意愿",
  "个人及家庭安排支持异地调动",
  "跨职能发展意愿",
  "专业线转管理线意愿",
];
export const emptyAssessment = (): Assessment => ({
  answers: {},
  strengths: "",
  needs: "",
  advice: "",
  mobility: ["", "", "", ""],
  mobilityNote: "",
  recommendations: [],
});
export const emptyPlan = (): Plan => ({
  goals: "",
  actions: "",
  mentor: "",
  measures: "",
  notes: "",
});
export const displayName = (e: Employee) =>
  `${e.name} - ${e.department} - ${e.position}`;
export function score(
  questions: Question[],
  answers: Assessment["answers"],
  thresholds: [number, number],
): Level {
  let sum = 0,
    weight = 0;
  for (const q of questions) {
    const n = answers[q.id];
    if (typeof n === "number" && n >= 1 && n <= 6) {
      sum += (q.reverse ? 7 - n : n) * q.weight;
      weight += q.weight;
    }
  }
  if (!weight) return "未知";
  const mean = sum / weight;
  return mean < thresholds[0] ? "低" : mean < thresholds[1] ? "中" : "高";
}
export function complete(p: Project, a?: Assessment): boolean {
  return (
    !!a &&
    [...p.potential, ...p.risk].every((q) => Object.hasOwn(a.answers, q.id)) &&
    !!a.strengths.trim() &&
    !!a.needs.trim() &&
    !!a.advice.trim() &&
    a.mobility.length === 4 &&
    a.mobility.every(Boolean)
  );
}
export function baseline(
  p: Project,
  employee: Employee,
  a: Assessment,
): Current {
  return {
    performance: p.performanceMap[employee.performance] ?? "未知",
    potential: score(p.potential, a.answers, p.potentialThresholds),
    risk: score(p.risk, a.answers, p.riskThresholds),
    assessment: structuredClone(a),
    dirty: false,
  };
}
export function audit(p: Project, action: string, detail: string) {
  p.logs.push({
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    action,
    detail,
  });
}
export function newProject(keys: Project["keys"]): Project {
  return {
    id: crypto.randomUUID(),
    name: "人才盘点项目",
    organization: "",
    period: new Date().getFullYear().toString(),
    bundleId: "",
    potential: [
      "能够快速学习并应用新知识",
      "能够处理复杂问题",
      "能够协作并影响他人",
      "愿意承担更大职责",
    ].map((text, i) => ({ id: `p${i}`, text, reverse: false, weight: 1 })),
    risk: [
      "近期表达了离职或外部求职意向",
      "近期对工作或发展机会明显不满",
      "近期出现持续投入下降的迹象",
    ].map((text, i) => ({ id: `r${i}`, text, reverse: false, weight: 1 })),
    potentialThresholds: [3, 4.5],
    riskThresholds: [3, 4.5],
    performanceMap: { A: "高", B: "中", C: "低" },
    evaluators: [],
    employees: [],
    positions: [],
    raw: {},
    current: {},
    plans: {},
    receipts: {},
    logs: [],
    batches: [],
    keys,
    returnSecrets: {},
  };
}
export function projectStatus(p: Project): ProjectStatus {
  if (
    !p.organization ||
    !p.name ||
    !p.period ||
    !p.potential.length ||
    !p.risk.length
  )
    return "未配置";
  if (!p.evaluators.length || !p.employees.length || !p.bundleId)
    return "配置中";
  if (p.employees.some((e) => !p.raw[e.id])) return "评估中";
  return p.batches.length ? "已完成" : "评估中";
}
export function projectMetadata(
  p: Project,
  lastOpenedAt?: string,
): ProjectMetadata {
  return {
    projectId: p.id,
    name: p.name,
    organization: p.organization,
    period: p.period,
    lastOpenedAt,
    status: projectStatus(p),
  };
}
export function validateAssessment(p: Project, value: Assessment): void {
  if (
    !value ||
    typeof value !== "object" ||
    !value.answers ||
    !Array.isArray(value.mobility) ||
    !Array.isArray(value.recommendations)
  )
    throw Error("评估数据结构无效");
  for (const k of ["strengths", "needs", "advice", "mobilityNote"] as const)
    if (typeof value[k] !== "string") throw Error("评估文本字段无效");
  for (const q of [...p.potential, ...p.risk]) {
    const n = value.answers[q.id];
    if (n !== null && (!Number.isInteger(n) || Number(n) < 1 || Number(n) > 6))
      throw Error("题目答案无效");
  }
  if (!complete(p, value)) throw Error("回收文件含未完成的必填项");
  if (
    value.mobility.some(
      (v) => !["愿意", "不愿意", "有条件", "不了解"].includes(v),
    )
  )
    throw Error("意愿选项无效");
  const seen = new Set<string>();
  for (const r of value.recommendations) {
    if (
      !p.positions.some((pos) => pos.id === r.positionId) ||
      !["Ready Now", "1–3 Yrs", "3+ Yrs"].includes(r.readiness) ||
      seen.has(r.positionId)
    )
      throw Error("接班岗位无效或重复");
    seen.add(r.positionId);
  }
}
