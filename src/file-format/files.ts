import Papa from "papaparse";
import type { Project, EvaluatorData, Submission } from "../domain/model";
import { complete, validateAssessment } from "../domain/model";
import { validateConfiguration } from "../domain/configuration";
import { seal, verify, type Sealed } from "../crypto/vault";
export type Bundle = {
  format: "talent-evaluator";
  version: 1;
  projectId: string;
  bundleId: string;
  entries: { id: string; name: string; data: Sealed }[];
};
export const embedded = (): Bundle | null => {
  const el = document.getElementById("talent-bundle");
  return el?.textContent ? JSON.parse(el.textContent) : null;
};
export function download(
  name: string,
  value: string,
  mime = "text/plain;charset=utf-8",
) {
  const url = URL.createObjectURL(new Blob([value], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/[<>:"/\\|?*]/g, "_");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function csv(name: string, rows: Record<string, unknown>[]) {
  const safe = rows.map((r) =>
    Object.fromEntries(
      Object.entries(r).map(([k, v]) => [
        k,
        typeof v === "string" && /^[=+@\-\t\r]/.test(v) ? `'${v}` : v,
      ]),
    ),
  );
  download(name, "\ufeff" + Papa.unparse(safe), "text/csv;charset=utf-8");
}
export function templatesFor(p: Project) {
  const org = p.organizationColumn || "部门";
  const evLevel = p.evaluatorLevelColumn || "职级";
  const empLevel = p.employeeLevelColumn || "职级";
  return {
  evaluators: [{ id: "R001", name: "示例评估人", password: "example-password", [org]: "示例部门", [evLevel]: "", 评估人员数量: 1 }],
  employees: [
    {
      id: "E001",
      name: "示例员工",
      position: "示例岗位",
      evaluatorId: "R001",
      evaluatorName: "示例评估人",
      [org]: "示例部门",
      [empLevel]: "",
      performance: "A",
      performancePrevious: "B",
      performanceEarlier: "B",
    },
  ],
  positions: [{ id: "K001", name: "示例关键岗位", department: "示例部门" }],
  };
}
export const templates = {
  evaluators: [{ id: "R001", name: "示例评估人", department: "示例部门" }],
  employees: [{ id: "E001", name: "示例员工", department: "示例部门", position: "示例岗位", evaluatorId: "R001", performance: "A", performancePrevious: "B", performanceEarlier: "B" }],
  positions: [{ id: "K001", name: "示例关键岗位", department: "示例部门" }],
};
export type ImportKind = keyof typeof templates;
let importedEvaluatorCounts: Record<string, number> = {};
export async function parseCsv(
  file: File,
  kind: ImportKind,
  p: Project,
): Promise<Record<string, string>[]> {
  if (file.size > 5_000_000) throw Error("CSV 不得超过 5 MB");
  const result = Papa.parse<Record<string, string>>(await file.text(), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.replace(/^\ufeff/, "").trim(),
    transform: (v) => v.trim(),
  });
  const errors = result.errors.map(
    (e) => `第 ${(e.row ?? 0) + 2} 行：${e.message}`,
  );
  const configured = templatesFor(p)[kind];
  const optional =
    kind === "employees" ? ["performancePrevious", "performanceEarlier"] : [];
  const configuredRequired = Object.keys(configured[0]).filter(
    (k) => !optional.includes(k),
  );
  const legacyHeaders = kind === "employees" && !result.meta.fields?.includes("evaluatorName") && !result.meta.fields?.includes(p.organizationColumn || "部门");
  const required = legacyHeaders ? Object.keys(templates[kind][0]).filter(k => !optional.includes(k)) : configuredRequired;
  for (const k of required)
    if (!result.meta.fields?.includes(k)) errors.push(`缺少列 ${k}`);
  const ids = new Set<string>();
  result.data.forEach((r, i) => {
    for (const k of required)
      if (!r[k]) errors.push(`第 ${i + 2} 行：${k} 必填`);
    if (ids.has(r.id)) errors.push(`第 ${i + 2} 行：编号重复`);
    ids.add(r.id);
    if (["__proto__", "constructor", "prototype"].includes(r.id))
      errors.push(`第 ${i + 2} 行：编号不可用`);
    if (kind === "employees") {
      if (!p.evaluators.some((e) => e.id === r.evaluatorId))
        errors.push(`第 ${i + 2} 行：评估人不存在`);
      if (!Object.hasOwn(p.performanceMap, r.performance))
        errors.push(`第 ${i + 2} 行：绩效等级未映射`);
      for (const key of optional)
        if (
          r[key] &&
          !(p.modelVersion === 2
            ? p.performanceRules?.gradeMap.some((g) => g.grade === r[key])
            : Object.hasOwn(p.performanceMap, r[key]))
        )
          errors.push(`第 ${i + 2} 行：${key} 绩效等级未映射`);
      if (p.levels?.length && r[p.employeeLevelColumn || "职级"] && !p.levels.includes(r[p.employeeLevelColumn || "职级"])) errors.push(`第 ${i+2} 行：职级不在项目可选列表中`);
      if (r.evaluatorName && p.evaluators.find(e=>e.id===r.evaluatorId)?.name !== r.evaluatorName) errors.push(`第 ${i+2} 行：评估人姓名与编号不匹配`);
    }
    if (kind === "evaluators") {
      if (p.levels?.length && r[p.evaluatorLevelColumn || "职级"] && !p.levels.includes(r[p.evaluatorLevelColumn || "职级"])) errors.push(`第 ${i+2} 行：职级不在项目可选列表中`);
      if (r["评估人员数量"] === undefined || !/^\\d+$/.test(r["评估人员数量"])) errors.push(`第 ${i+2} 行：评估人员数量必须是非负整数`);
    }
  });
  if (!result.data.length) errors.push("文件没有数据");
  if (result.data.length > 1000) errors.push("首版每类最多 1000 条");
  if (errors.length) throw Error(errors.join("\n"));
  const mapped = result.data.map((r) =>
    Object.fromEntries(
      [...required, ...optional.filter((k) => r[k])].map((k) => [k, r[k]]),
    ),
  );
  if (kind === "evaluators") importedEvaluatorCounts = Object.fromEntries(mapped.map(r => [r.id, Number(r["评估人员数量"])]));
  if (kind === "employees") {
    const actual = mapped.reduce<Record<string,number>>((a,r)=>(a[r.evaluatorId]=(a[r.evaluatorId]??0)+1,a),{});
    for (const [id, expected] of Object.entries(importedEvaluatorCounts)) if (actual[id] !== expected) throw Error(`评估人 ${id}：评估人员数量期望 ${expected}，实际 ${actual[id] ?? 0}`);
  }
  return mapped;
}
export async function buildBundle(p: Project): Promise<Bundle> {
  if (p.modelVersion === 2) {
    if (!p.configurationComplete) throw Error("请先完成配置向导");
    validateConfiguration(p);
  }
  const entries: Bundle["entries"] = [];
  for (const evaluator of p.evaluators) {
    const subset = structuredClone(p);
    subset.employees = p.employees.filter(
      (e) => e.evaluatorId === evaluator.id,
    );
    subset.evaluators = [];
    subset.raw = {};
    subset.current = {};
    subset.plans = {};
    subset.logs = [];
    subset.batches = [];
    subset.receipts = {};
    subset.returnSecrets = {};
    subset.keys.privateKey = {};
    const payload: EvaluatorData = {
      project: subset,
      evaluatorId: evaluator.id,
      secret: p.returnSecrets[evaluator.id],
      drafts: {},
      revision: 0,
    };
    entries.push({
      id: evaluator.id,
      name: evaluator.name,
      data: await seal(payload, evaluator.password),
    });
  }
  return {
    format: "talent-evaluator",
    version: 1,
    projectId: p.id,
    bundleId: p.bundleId,
    entries,
  };
}
export async function exportBundle(bundle: Bundle, suppliedHtml?: string) {
  // Single-file build keeps its script/style nodes in the document. Dev mode requires the built HTML template.
  const built = !document.querySelector("script[src]");
  if (!built && !suppliedHtml)
    throw Error("开发预览请先选择 dist/index.html 模板；正式单文件无需选择");
  const doc = new DOMParser().parseFromString(
    suppliedHtml ?? document.documentElement.outerHTML,
    "text/html",
  );
  if (doc.querySelector("script[src]"))
    throw Error("请选择单文件构建的 dist/index.html");
  doc.getElementById("root")?.replaceChildren();
  doc.getElementById("talent-bundle")?.remove();
  const el = doc.createElement("script");
  el.id = "talent-bundle";
  el.type = "application/json";
  el.textContent = JSON.stringify(bundle).replace(/</g, "\\u003c");
  doc.head.append(el);
  download(
    "人才评估.html",
    "<!doctype html>\n" + doc.documentElement.outerHTML,
    "text/html;charset=utf-8",
  );
}
export async function checkSubmission(p: Project, s: Submission) {
  if (
    !s ||
    s.format !== "talent-return" ||
    s.projectId !== p.id ||
    s.bundleId !== p.bundleId ||
    !Number.isInteger(s.revision) ||
    s.revision < 1 ||
    typeof s.exportId !== "string"
  )
    throw Error("回收文件项目或分发版本不匹配");
  const secret = p.returnSecrets[s.evaluatorId];
  if (!secret) throw Error("未知评估人");
  const { signature, ...body } = s;
  if (!(await verify(JSON.stringify(body), signature, secret)))
    throw Error("评估人身份校验失败");
  const assigned = p.employees.filter((e) => e.evaluatorId === s.evaluatorId);
  if (!s.assessments || Object.keys(s.assessments).length !== assigned.length)
    throw Error("回收人员范围不完整");
  for (const e of assigned) {
    validateAssessment(p, s.assessments[e.id]);
    if (!complete(p, s.assessments[e.id])) throw Error("含未完成评估");
  }
}
