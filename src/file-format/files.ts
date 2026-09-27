import { columns, validateRow, type MasterKind } from "../domain/master-data";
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
  entries: {
    id: string;
    name: string;
    position?: string;
    organizationValue?: string;
    data: Sealed;
  }[];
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
export type ImportKind = MasterKind;
export const templates = { evaluators: [], employees: [], positions: [] };
export function templatesFor(
  p: Project,
): Record<ImportKind, Record<string, unknown>[]> {
  const make = (k: ImportKind) => {
    const sample: Record<string, string> = {
      id: k === "employees" ? "E001" : k === "evaluators" ? "R001" : "K001",
      name: k === "evaluators" ? "示例评估人" : "示例名称",
      position: "示例岗位",
      department: "示例部门",
      现任负责人: "示例负责人",
      evaluatorId: "R001",
      evaluatorName: "示例评估人",
      performance:
        p.performanceRules?.gradeMap[0]?.grade ??
        Object.keys(p.performanceMap)[0] ??
        "A",
      performancePrevious: "",
      performanceEarlier: "",
    };
    return [
      Object.fromEntries(
        columns(p, k).map((key) => [
          key,
          sample[key] ?? (key === p.levelColumn ? (p.levels?.[0] ?? "") : ""),
        ]),
      ),
    ];
  };
  return {
    evaluators: make("evaluators"),
    employees: make("employees"),
    positions: make("positions"),
  };
}
export async function parseCsv(
  file: File,
  kind: ImportKind,
  p: Project,
): Promise<Record<string, string>[]> {
  if (file.size > 5_000_000) throw Error("CSV 不得超过 5 MB");
  const text = await file.text();
  columns(p, kind);
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.replace(/^\ufeff/, "").trim(),
    transform: (v) => v.trim(),
  });
  const errors = result.errors.map(
      (e) => `第 ${(e.row ?? 0) + 2} 行：${e.message}`,
    ),
    headers = result.meta.fields ?? [];
  const rawHeaders =
    Papa.parse<string[]>(text, { preview: 1 }).data[0]?.map((x) =>
      x.replace(/^\ufeff/, "").trim(),
    ) ?? [];
  if (new Set(rawHeaders).size !== rawHeaders.length)
    errors.push("CSV 表头重复");
  const org = p.organizationColumn ?? "部门",
    level = p.levelColumn ?? "职级";
  // Only the original department-based templates are eligible for legacy aliases.
  const legacy =
    org === "部门" && headers.includes("department") && !headers.includes(org);
  const required = [
    "id",
    "name",
    ...(kind === "positions" ? ["department"] : ["position"]),
    ...(kind === "employees" ? ["evaluatorId", "performance"] : []),
  ];
  if (legacy && kind === "evaluators")
    required.splice(required.indexOf("position"), 1);
  if (org && !legacy) required.push(org);
  if (level && p.levels?.length) required.push(level);
  if (!legacy) {
    if (kind === "employees") required.push("evaluatorName");
    if (kind === "positions") required.push("现任负责人");
  }
  for (const key of required)
    if (!headers.includes(key)) errors.push(`缺少列 ${key}`);
  const ids = new Set<string>();
  const rows = result.data.map((r, i) => {
    const fields = [
      "id",
      "name",
      ...(kind === "positions" ? ["department"] : ["position"]),
      ...(kind === "employees"
        ? [
            "evaluatorId",
            "evaluatorName",
            "performance",
            "performancePrevious",
            "performanceEarlier",
          ]
        : []),
    ];
    const n: Record<string, string> = Object.fromEntries(
      fields
        .filter((key) => headers.includes(key))
        .map((key) => [key, r[key] ?? ""]),
    );
    if (legacy && kind === "evaluators" && !n.position)
      n.position =
        p.evaluators.find((e) => e.id === n.id)?.position ?? "未填写";
    n.organizationValue = org ? (r[legacy ? "department" : org] ?? "") : "";
    if (level && headers.includes(level)) n.level = r[level] ?? "";
    if (kind === "positions" && headers.includes("现任负责人"))
      n.incumbent = r["现任负责人"] ?? "";
    if (ids.has(n.id)) errors.push(`第 ${i + 2} 行：编号重复`);
    ids.add(n.id);
    try {
      validateRow(p, kind, n);
    } catch (e) {
      errors.push(`第 ${i + 2} 行：${(e as Error).message}`);
    }
    return n;
  });
  if (!rows.length) errors.push("文件没有数据");
  if (rows.length > 1000) errors.push("每类最多 1000 条");
  if (errors.length) throw Error(errors.join("\n"));
  return rows;
}
export async function buildBundle(p: Project): Promise<Bundle> {
  if (
    p.employees.some((e) => !p.evaluators.some((v) => v.id === e.evaluatorId))
  )
    throw Error("存在待分配评估人的人员，请先重新分配");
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
    delete subset.calibration;
    delete subset.successionOverrides;
    delete subset.mobilityColumns;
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
      position: evaluator.position,
      organizationValue: evaluator.organizationValue ?? evaluator.department,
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
