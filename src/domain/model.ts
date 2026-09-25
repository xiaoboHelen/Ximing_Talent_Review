import { defaultQuestions } from "./default-questions";
export type Level = "低" | "中" | "高" | "未知";
export type Readiness = "Ready Now" | "1–3 Yrs" | "3+ Yrs";
export type Question = {
  id: string;
  text: string;
  reverse?: boolean;
  weight?: number;
  dimension?: string;
};
export type PerformanceRule = {
  grade: string;
  score: number;
  label: string;
};
export type PerformanceRules = {
  gradeMap: PerformanceRule[];
  yearWeights: [number, number, number];
  highBoundary: number;
  mediumBoundary: number;
};
export type Evaluator = {
  id: string;
  name: string;
  department: string;
  password: string;
  level?: string;
  organizationValue?: string;
  employeeCount?: number;
};
export type Employee = {
  id: string;
  name: string;
  department: string;
  position: string;
  evaluatorId: string;
  performance: string;
  performancePrevious?: string;
  performanceEarlier?: string;
  level?: string;
  organizationValue?: string;
  evaluatorName?: string;
};
export type Position = { id: string; name: string; department: string };
export type Recommendation = { positionId: string; readiness: Readiness };
export type Assessment = {
  answers: Record<string, number | null>;
  strengths: string;
  needs: string;
  advice: string;
  mobility: string[];
  mobilityConditions?: string[];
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
  modelVersion?: 2;
  configurationComplete?: boolean;
  firstWizardShown?: boolean;
  departmentScope?: string;
  organizationColumn?: string;
  evaluatorRole?: string;
  employeeRole?: string;
  evaluatorLevelColumn?: string;
  employeeLevelColumn?: string;
  levels?: string[];
  evaluatorLevel?: string;
  employeeLevel?: string;
  dimensions?: { id: string; name: string; definition?: string }[];
  mobilityQuestions?: { id: string; text: string; requireCondition: boolean }[];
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
  performanceRules?: PerformanceRules;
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
  const dimensions = [
    ...new Set(questions.map((q) => q.dimension).filter(Boolean)),
  ] as string[];
  if (dimensions.length > 1) {
    const means = dimensions
      .map((d) => {
        let s = 0,
          w = 0;
        for (const q of questions.filter((x) => x.dimension === d)) {
          const n = answers[q.id];
          if (typeof n === "number" && n >= 1 && n <= 6) {
            s += (q.reverse ? 7 - n : n) * (q.weight ?? 1);
            w += q.weight ?? 1;
          }
        }
        return w ? s / w : null;
      })
      .filter((x): x is number => x !== null);
    if (!means.length) return "未知";
    const mean = means.reduce((a, b) => a + b, 0) / means.length;
    return mean < thresholds[0] ? "低" : mean < thresholds[1] ? "中" : "高";
  }
  let sum = 0,
    weight = 0;
  for (const q of questions) {
    const n = answers[q.id];
    if (typeof n === "number" && n >= 1 && n <= 6) {
      sum += (q.reverse ? 7 - n : n) * (q.weight ?? 1);
      weight += q.weight ?? 1;
    }
  }
  if (!weight) return "未知";
  const mean = sum / weight;
  return mean < thresholds[0] ? "低" : mean < thresholds[1] ? "中" : "高";
}
export function complete(p: Project, a?: Assessment): boolean {
  return (
    !!a &&
    [...p.potential, ...p.risk].every((q) =>
      p.modelVersion === 2
        ? Number.isInteger(a.answers[q.id]) &&
          Number(a.answers[q.id]) >= 1 &&
          Number(a.answers[q.id]) <= 6
        : Object.hasOwn(a.answers, q.id),
    ) &&
    !!a.strengths.trim() &&
    !!a.needs.trim() &&
    !!a.advice.trim() &&
    a.mobility.length === (p.mobilityQuestions?.length ?? 4) &&
    a.mobility.every((v) =>
      ["愿意", "有条件", "不愿意", "不了解"].includes(v),
    ) &&
    (p.modelVersion !== 2 ||
      a.mobility.every(
        (v, i) =>
          v !== "有条件" ||
          (typeof a.mobilityConditions?.[i] === "string" &&
            !!a.mobilityConditions[i].trim()),
      ))
  );
}
export function baseline(
  p: Project,
  employee: Employee,
  a: Assessment,
): Current {
  return {
    performance: performanceLevel(p, employee),
    potential:
      p.modelVersion === 2 &&
      p.potential.some(
        (q) =>
          !Number.isInteger(a.answers[q.id]) ||
          Number(a.answers[q.id]) < 1 ||
          Number(a.answers[q.id]) > 6,
      )
        ? "未知"
        : score(p.modelVersion === 2 ? p.potential.map(q => ({...q, weight: 1, reverse: false})) : p.potential, a.answers, p.potentialThresholds),
    risk:
      p.modelVersion === 2 &&
      p.risk.some(
        (q) =>
          !Number.isInteger(a.answers[q.id]) ||
          Number(a.answers[q.id]) < 1 ||
          Number(a.answers[q.id]) > 6,
      )
        ? "未知"
        : score(p.modelVersion === 2 ? p.risk.map(q => ({...q, weight: 1, reverse: false})) : p.risk, a.answers, p.riskThresholds),
    assessment: structuredClone(a),
    dirty: false,
  };
}
export function performanceLevel(p: Project, e: Employee): Level {
  if (p.modelVersion !== 2 || !p.performanceRules)
    return p.performanceMap[e.performance] ?? "未知";
  const r = p.performanceRules;
  let total = 0,
    weight = 0;
  for (const [i, grade] of [
    e.performance,
    e.performancePrevious,
    e.performanceEarlier,
  ].entries()) {
    if (!grade) continue;
    const mapped = r.gradeMap.find((g) => g.grade === grade);
    if (!mapped) return "未知";
    total += mapped.score * r.yearWeights[i];
    weight += r.yearWeights[i];
  }
  if (!weight) return "未知";
  const mean = total / weight;
  return mean >= r.highBoundary ? "高" : mean >= r.mediumBoundary ? "中" : "低";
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
    firstWizardShown: false,
    organizationColumn: "部门",
    evaluatorRole: "直接上级",
    employeeRole: "下属",
    evaluatorLevelColumn: "职级",
    employeeLevelColumn: "职级",
    levels: [],
    performanceRules: {
      gradeMap: [
        { grade: "A", score: 5, label: "高" },
        { grade: "B", score: 4, label: "中" },
        { grade: "C", score: 3, label: "低" },
      ],
      yearWeights: [0.5, 0.3, 0.2],
      highBoundary: 4.5,
      mediumBoundary: 3.5,
    },
    modelVersion: 2,
    configurationComplete: false,
    departmentScope: "",
    evaluatorLevel: "",
    employeeLevel: "",
    dimensions: structuredClone(defaultQuestions.dimensions),
    mobilityQuestions: structuredClone(defaultQuestions.mobility),
    potential: structuredClone(defaultQuestions.potential),
    risk: structuredClone(defaultQuestions.risk),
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
