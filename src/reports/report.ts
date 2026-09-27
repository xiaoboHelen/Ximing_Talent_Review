import { boxFor, recommendations } from "../domain/calibration";
import { mobilityLabels, displayName, type Project } from "../domain/model";
export const escapeHtml = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function report(p: Project) {
  const rows = p.employees
    .map((e) => {
      const c = p.current[e.id],
        raw = p.raw[e.id],
        plan = p.plans[e.id],
        development = c?.assessment ?? raw;
      return `<tr><td>${escapeHtml(displayName(e))}</td><td>${escapeHtml(c ? `${boxFor(p, e.id)?.name ?? "未落位"}（${c.performance}绩效 × ${c.potential}潜力）` : "未回收")}</td><td>${escapeHtml(c?.risk ?? "未知")}</td><td>${escapeHtml(c?.assessment.mobility.map((v, i) => `${p.mobilityQuestions?.[i]?.text ?? mobilityLabels[i] ?? "意愿"}：${v}${v === "有条件" ? `（${c.assessment.mobilityConditions?.[i] ?? "未记录条件"}）` : ""}`).join("\n"))}</td><td>${escapeHtml(
        recommendations(p, e.id)
          .map(
            (r) =>
              `${p.positions.find((k) => k.id === r.positionId)?.name}：${r.readiness}`,
          )
          .join("\n"),
      )}</td><td>${escapeHtml(development ? `优势：${development.strengths}\n待提升：${development.needs}\n建议：${development.advice}` : "未回收")}</td><td>${escapeHtml(plan ? `目标：${plan.goals}\n行动：${plan.actions}\n导师：${plan.mentor}\n标准：${plan.measures}\n备注：${plan.notes}` : "")}</td></tr>`;
    })
    .join("");
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${escapeHtml(p.name)} 校准后报告</title><style>body{font:14px system-ui;padding:32px;color:#162235}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccd5df;padding:10px;text-align:left;white-space:pre-wrap;vertical-align:top}th{background:#e8f4f1}h1{font-size:26px}@media print{body{padding:0}}</style><h1>${escapeHtml(p.name)} · 校准后报告</h1><p>${escapeHtml(p.organization)} · ${escapeHtml(p.period)} · ${escapeHtml(new Date().toLocaleString())}</p><p>人数 ${p.employees.length}；已回收 ${Object.keys(p.raw).length}。离职风险和跨团队意愿仅供参考；本报告为当前时点只读快照。</p><table><thead><tr>${["员工", "九宫格当前落位", "风险参考", "跨团队意愿及条件说明", "继任计划", "当前发展信息", "HR 发展计划"].map((s) => `<th>${s}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></html>`;
}
