import type { Project, Plan, Assessment } from "./model";
import { developmentReasons } from "./selectors";
import { boxFor } from "./calibration";
import { performanceResult, orgValue } from "./master-data";
export type PlanStatus = "待填写" | "待完善" | "已填写";
export const planFields = [
  "strengths",
  "needs",
  "advice",
  "goals",
  "actions",
  "mentor",
  "measures",
  "notes",
] as const;
export function currentDevelopment(p: Project, id: string) {
  const raw = p.raw[id],
    cur = p.current[id]?.assessment;
  const a = cur ?? raw;
  const plan = p.plans[id] ?? ({} as Plan);
  return {
    strengths: a?.strengths ?? "",
    needs: a?.needs ?? "",
    advice: a?.advice ?? "",
    goals: plan.goals ?? "",
    actions: plan.actions ?? "",
    mentor: plan.mentor ?? "",
    measures: plan.measures ?? "",
    notes: plan.notes ?? "",
  };
}
export function planStatus(p: Project, id: string): PlanStatus {
  const d = currentDevelopment(p, id);
  const raw = p.raw[id];
  const touched =
    ["strengths", "needs", "advice"].some(
      (k) =>
        d[k as keyof typeof d] !==
        ((raw?.[k as keyof Assessment] as string) ?? ""),
    ) ||
    ["goals", "actions", "mentor", "measures", "notes"].some((k) =>
      d[k as keyof typeof d].trim(),
    );
  if (!touched) return "待填写";
  return planFields.every((k) => d[k].trim()) ? "已填写" : "待完善";
}
export function idpPeople(p: Project) {
  return p.employees.filter((e) => developmentReasons(p, e.id).length > 0);
}
export function idpRows(p: Project) {
  return idpPeople(p).map((e) => {
    const b = boxFor(p, e.id),
      pr = performanceResult(p, e),
      d = currentDevelopment(p, e.id);
    return {
      employee: e,
      box: b,
      performance: pr,
      data: d,
      status: planStatus(p, e.id),
    };
  });
}
const esc = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function developmentPlanReport(p: Project) {
  const rows = idpRows(p);
  const cards = rows
    .map(({ employee: e, box: b, performance: pr, data: d, status }) => {
      const cells = [
        ["优势", d.strengths],
        ["待提升", d.needs],
        ["发展建议", d.advice],
        ["发展目标（6-12个月）", d.goals],
        ["具体行动措施与时间节点", d.actions],
        ["导师 / 辅导人", d.mentor],
        ["成功衡量标准", d.measures],
        ["备注", d.notes],
      ];
      const mini = [6,8,9,3,5,7,1,2,4].map((id) => {
        const x = b?.id === id ? " active" : "";
        return `<i class="mini m${id}${x}"></i>`;
      }).join("");
      return `<article class="card"><aside><h2>${esc(e.name)}</h2><p>${esc(e.id)} · ${esc(e.position)}</p><p>${esc(p.organizationColumn || "组织/团队归属")}：${esc(orgValue(e) || "未填写")}</p><p>${esc(p.levelColumn || "职级")}：${esc(e.level || "未填写")}</p><p>绩效：${pr.score === null ? "未记录" : pr.score.toFixed(2)} / ${esc(pr.level)}</p><strong class="badge" style="background:${b?.color ?? "#eef0f2"}">${esc(b?.name ?? "未落位")}</strong><div class="mini-grid">${mini}</div></aside><main><div class="card-title"><h1>个人发展计划</h1><strong class="status ${status === "已填写" ? "done" : status === "待完善" ? "progress" : "todo"}">${status}</strong></div><div class="fields">${cells.map(([k, v]) => `<section class="field"><h3>${esc(k)}</h3><p>${esc(v || "待填写")}</p></section>`).join("")}</div></main></article>`;
    })
    .join("");
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${esc(p.name)} · 发展计划</title><style>@page{size:320mm 180mm;margin:0}*{box-sizing:border-box}body{margin:0;background:#eef2f6;font:14px system-ui;color:#162235}.card{width:min(1200px,94vw);aspect-ratio:16/9;margin:28px auto;background:#fff;border:1px solid #dce5ed;border-radius:14px;display:grid;grid-template-columns:30% 70%;overflow:hidden;break-inside:avoid;print-color-adjust:exact;-webkit-print-color-adjust:exact}.card aside{background:#f5f8fb;padding:28px}.card aside h2{margin:0 0 16px}.card aside p{color:#607089;line-height:1.6}.badge{display:inline-block;color:#fff;padding:8px 12px;border-radius:8px;margin:12px 0}.mini-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:18px}.mini{aspect-ratio:1;background:#b9c3c8;border:1px solid #fff}.m1{background:#d45c62}.m2{background:#99a8b0}.m3{background:#99a8b0}.m4{background:#b9c3c8}.m5{background:#70b7d0}.m6{background:#b9c3c8}.m7,.m8{background:#0075bd}.m9{background:#1c4f80}.mini.active{outline:3px solid #d59b29;outline-offset:1px}.card main{padding:28px}.card-title{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e5eaf0;margin-bottom:14px}.card-title h1{font-size:21px}.status{padding:6px 12px;border-radius:99px}.status.todo{background:#edf0f4}.status.progress{background:#fff3cd}.status.done{background:#e1f4e6}.fields{display:grid;grid-template-columns:1fr 1fr;gap:12px}.field{border:1px solid #e3e8ee;border-radius:8px;padding:10px;min-height:68px}.field:nth-child(3){grid-column:1/-1}.field h3{font-size:13px;margin:0 0 5px;color:#53657a}.field p{margin:0;white-space:pre-wrap;line-height:1.45;max-height:78px;overflow:auto}@media print{body{background:#fff}.card{width:320mm;height:180mm;margin:0;border:0;border-radius:0;page-break-after:always}.card:last-child{page-break-after:auto}}@media(max-width:800px){.card{aspect-ratio:auto;grid-template-columns:1fr}.card aside{padding:18px}.card main{padding:18px}.fields{grid-template-columns:1fr}.field:nth-child(3){grid-column:auto}}</style>${cards}</html>`;
}
