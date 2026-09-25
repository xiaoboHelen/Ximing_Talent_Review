import type { Project } from "./model";
export function passwordError(password: string, confirmation: string) {
  if (password.length < 10) return "密码至少 10 个字符";
  if (password !== confirmation) return "两次输入的密码不一致";
  return "";
}
export function uniqueName(name: string, names: string[]) {
  const base = name.trim() || "人才盘点项目";
  let result = base,
    i = 2;
  while (names.includes(result)) result = `${base}（${i++}）`;
  return result;
}
export function validateProject(value: unknown): asserts value is Project {
  if (!value || typeof value !== "object") throw Error("项目数据无效");
  const p = value as Record<string, unknown>;
  const project = value as Project;
  if (project.firstWizardShown === undefined) project.firstWizardShown = true;
  if (project.organizationColumn === undefined) project.organizationColumn = "部门";
  if (project.evaluatorRole === undefined) project.evaluatorRole = "直接上级";
  if (project.employeeRole === undefined) project.employeeRole = "下属";
  if (project.evaluatorLevelColumn === undefined) project.evaluatorLevelColumn = "职级";
  if (project.employeeLevelColumn === undefined) project.employeeLevelColumn = "职级";
  if (project.levels === undefined) project.levels = [];
  for (const k of ["id", "name", "organization", "period", "bundleId"])
    if (typeof p[k] !== "string") throw Error("项目基本信息无效");
  for (const k of [
    "employees",
    "evaluators",
    "positions",
    "potential",
    "risk",
    "logs",
    "batches",
  ])
    if (!Array.isArray(p[k])) throw Error("项目列表数据无效");
  for (const k of [
    "raw",
    "current",
    "plans",
    "receipts",
    "performanceMap",
    "returnSecrets",
    "keys",
  ])
    if (!p[k] || typeof p[k] !== "object" || Array.isArray(p[k]))
      throw Error("项目数据结构无效");
  for (const k of ["potentialThresholds", "riskThresholds"])
    if (!Array.isArray(p[k]) || p[k].length !== 2) throw Error("项目阈值无效");
  const keys = p.keys as Project["keys"];
  if (!keys.privateKey || !keys.publicKey) throw Error("备份缺少项目密钥");
}
