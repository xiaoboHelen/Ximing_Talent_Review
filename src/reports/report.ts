import {
  boxes,
  boxFor,
  recommendations,
  mobilityQuestions,
  mobilityMapping,
  readiness,
} from "../domain/calibration";
import type { Project } from "../domain/model";
import { idpPeople, currentDevelopment } from "../domain/development";
import { orgValue } from "../domain/master-data";
import { questionResult } from "../domain/scoring";
import { reportStyles, paginationScript } from "./report-layout";
import { dashboardGroups, dashboardInsights } from "../domain/dashboard";
export const escapeHtml = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const h = escapeHtml;
export function report(p: Project) {
  const now = new Date(),
    date = `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`;
  const heading = (n: number, title: string) =>
    `<h2><b>${n}</b>${h(title)}</h2>`;
  const footer = `<footer>本报告由 Talent Review 人才盘点平台自动生成 - ${date}</footer>`;
  const badge = (id: string) => {
    const b = boxFor(p, id);
    return b
      ? `<span class="badge" style="background:${b.color}">${b.id}</span>`
      : "—";
  };
  const score = (id: string, risk = false) => {
    if (!p.raw[id]) return "未回收";
    const v = questionResult(
      risk ? p.risk : p.potential,
      p.raw[id].answers,
      risk ? p.riskThresholds : p.potentialThresholds,
      p.modelVersion === 2,
    ).mean;
    return v === null ? "未知" : v.toFixed(2);
  };
  const table = (
    n: number,
    title: string,
    headers: string[],
    rows: string[][],
    widths: number[],
    note = "",
    empty = "暂无记录",
  ) =>
    `<section class="source-table" data-number="${n}" data-title="${h(title)}"><div class="table-note">${h(note)}</div><table><colgroup>${widths.map((w) => `<col style="width:${w}%">`).join("")}</colgroup><thead><tr>${headers.map((x) => `<th>${h(x)}</th>`).join("")}</tr></thead><tbody>${rows.length ? rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${headers.length}">${h(empty)}</td></tr>`}</tbody></table></section>`;
  const total = p.employees.length,
    n9 = p.employees.filter((e) => boxFor(p, e.id)?.id === 9).length,
    n78 = p.employees.filter((e) =>
      [7, 8].includes(boxFor(p, e.id)?.id ?? 0),
    ).length;
  const covered = p.employees.filter((e) =>
    recommendations(p, e.id).some((r) =>
      p.positions.some((k) => k.id === r.positionId),
    ),
  ).length;
  const metrics = [
    ["盘点总人数", total, "", "green"],
    [
      "卓越领导人才",
      n9,
      `${total ? ((100 * n9) / total).toFixed(1) : "0.0"}% · 9号格`,
      "navy",
    ],
    [
      "高绩或高潜人才",
      n78,
      `${total ? ((100 * n78) / total).toFixed(1) : "0.0"}% · 8+7号格`,
      "blue",
    ],
    ["关键岗位", p.positions.length, `已覆盖 ${covered} 人继任计划`, "purple"],
    [
      "高风险",
      p.employees.filter((e) => p.current[e.id]?.risk === "高").length,
      "高离职风险（参考）",
      "red",
    ],
  ];
  const cover = `<section class="slide"><div class="page-content"><div class="cover"><h1>${h(p.name)}</h1><p>人才盘点校准后报告</p><span>${date} - 含校准调整</span></div>${heading(1, "盘点关键指标")}<div class="metrics">${metrics.map(([label, value, note, color]) => `<div class="metric ${color}"><strong>${value}</strong><h3>${label}</h3><small>${note}</small></div>`).join("")}</div></div>${footer}</section>`;
  const rules =
    p.modelVersion === 2 && p.performanceRules
      ? `绩效按等级映射与年份权重 ${p.performanceRules.yearWeights.map((w) => (w * 100).toFixed(0) + "%").join(" / ")} 计算；中绩效 ≥ ${p.performanceRules.mediumBoundary}，高绩效 ≥ ${p.performanceRules.highBoundary}。`
      : `绩效按原项目等级映射计算（${Object.entries(p.performanceMap)
          .map(([k, v]) => `${k}→${v}`)
          .join("、")}）；潜力沿用原项目权重、反向题及未知处理规则。`;
  const nine = `<section id="nine-source"><div class="nine-grid">${["高", "中", "低"].map((v, i) => `<label class="axis" style="grid-row:${i + 1};grid-column:1">${v}绩效</label>`).join("")}${boxes
    .map(
      (b, i) =>
        `<div class="nine-box" style="background:${b.color};grid-row:${Math.floor(i / 3) + 1};grid-column:${(i % 3) + 2}"><h3>${b.id} ${b.name}（${p.employees.filter((e) => boxFor(p, e.id)?.id === b.id).length}人）</h3><div class="names">${p.employees
          .filter((e) => boxFor(p, e.id)?.id === b.id)
          .map((e) => `<span>${h(e.name)}</span>`)
          .join("")}</div></div>`,
    )
    .join(
      "",
    )}${["低", "中", "高"].map((v, i) => `<label class="axis" style="grid-row:4;grid-column:${i + 2}">${v}潜力</label>`).join("")}</div><p class="nine-note">横轴：潜力；纵轴：绩效。${h(rules)}${p.modelVersion === 2 ? "潜力按维度内均分、维度间等权平均计算。" : ""}潜力中分数线 ≥ ${p.potentialThresholds[0]}，高分数线 ≥ ${p.potentialThresholds[1]}。展示包含 HR 校准。尚未落位 ${p.employees.filter((e) => !boxFor(p, e.id)).length} 人。</p></section>`;
  const succession = table(
    3,
    "继任计划",
    ["岗位", "现任负责人", "Ready Now", "1–3年", "3年以上"],
    p.positions.map((pos) => [
      h(pos.name),
      h(pos.incumbent || "未填写"),
      ...readiness.map(
        (t) =>
          p.employees
            .filter((e) =>
              recommendations(p, e.id).some(
                (r) => r.positionId === pos.id && r.readiness === t,
              ),
            )
            .map((e) => h(e.name))
            .join("\n") || "—",
      ),
    ]),
    [22, 18, 20, 20, 20],
  );
  const people = idpPeople(p);
  const idp = table(
    4,
    "潜力人才发展计划（IDP）",
    ["姓名", "落位", "潜力", "优势", "待提升", "发展建议"],
    people.map((e) => {
      const d = currentDevelopment(p, e.id);
      return [
        h(e.name),
        badge(e.id),
        score(e.id),
        h(d.strengths || "未回收"),
        h(d.needs || "未回收"),
        h(d.advice || "未回收"),
      ];
    }),
    [10, 6, 7, 24, 24, 29],
  );
  const plans = table(
    4,
    "HR 发展计划明细",
    [
      "姓名",
      "发展目标（6–12个月）",
      "具体行动措施与时间节点",
      "导师／辅导人",
      "成功衡量标准",
      "备注",
    ],
    people.map((e) => {
      const d = currentDevelopment(p, e.id);
      return [
        h(e.name),
        ...[d.goals, d.actions, d.mentor, d.measures, d.notes].map((v) =>
          h(v || "待填写"),
        ),
      ];
    }),
    [10, 22, 26, 12, 18, 12],
  );
  const risk = table(
    5,
    "离职风险清单（中／高风险）",
    [
      "姓名",
      "岗位",
      p.organizationColumn || "组织/团队归属",
      "风险分",
      "风险等级",
    ],
    p.employees
      .filter((e) => ["高", "中"].includes(p.current[e.id]?.risk))
      .sort(
        (a, b) =>
          Number(p.current[b.id].risk === "高") -
          Number(p.current[a.id].risk === "高"),
      )
      .map((e) => [
        h(e.name),
        h(e.position),
        h(orgValue(e) || "未填写"),
        score(e.id, true),
        `<span class="risk ${p.current[e.id].risk === "高" ? "high" : "medium"}">${p.current[e.id].risk}风险</span>`,
      ]),
    [16, 25, 29, 12, 18],
    "风险分来自问卷，等级包含 HR 校准；离职风险仅供参考。",
    "暂无中／高风险人员",
  );
  const qs = mobilityQuestions(p),
    mapping = mobilityMapping(p);
  const wishes = table(
    6,
    "跨团队意愿清单",
    [
      "姓名",
      "岗位",
      p.organizationColumn || "组织/团队归属",
      "跨区域",
      "跨职能",
      "PM线",
      "落位",
      "备注",
    ],
    p.employees.map((e) => {
      const a = p.current[e.id]?.assessment ?? p.raw[e.id];
      const notes: string[] = [];
      if (!p.raw[e.id]) notes.push("未回收");
      mapping.forEach((id, i) => {
        if (!qs.some((q) => q.id === id))
          notes.push(`${["跨区域", "跨职能", "PM线"][i]}：未配置`);
      });
      qs.forEach((q, i) => {
        const v = a?.mobility[i];
        if (!mapping.includes(q.id))
          notes.push(`${q.text}：${v || (!p.raw[e.id] ? "未回收" : "未回答")}`);
        if (v === "有条件")
          notes.push(
            `${q.text}—条件：${a?.mobilityConditions?.[i] || "未记录"}`,
          );
      });
      if (a?.mobilityNote) notes.push(`适合哪些跨团队岗位？${a.mobilityNote}`);
      return [
        h(e.name),
        h(e.position),
        h(orgValue(e) || "未填写"),
        ...mapping.map((id) => {
          const i = qs.findIndex((q) => q.id === id);
          return p.raw[e.id] && i >= 0
            ? ((
                { 愿意: "✅", 有条件: "🈶", 不愿意: "⛔" } as Record<
                  string,
                  string
                >
              )[a?.mobility[i] ?? ""] ?? "")
            : "";
        }),
        badge(e.id),
        h(notes.join("\n")),
      ];
    }),
    [9, 13, 14, 7, 7, 7, 6, 37],
    "✅ 愿意　🈶 有条件　⛔ 不愿意；空白包括不了解、未回收、未回答或未配置。",
  );
  const dg = dashboardGroups(p, "nine"), dr = dashboardGroups(p, "risk"), di = dashboardInsights(p);
  const chart = (groups: typeof dg, mode: "percent"|"count"|"pie") => groups.map((g, index) => `<div class="report-dash-group${index === 0 ? " overall" : ""}"><h3>${h(g.name)}（共${g.total}人）</h3><small class="report-dash-mode">${mode === "percent" ? "百分比堆积分布条" : mode === "count" ? "人数堆积分布条" : "饼状分布图"}</small>${mode === "pie" ? `<div class="report-dash-pie" style="background:conic-gradient(${g.items.map((x,j)=>`${x.color} ${g.total?g.items.slice(0,j).reduce((a,y)=>a+y.count,0)/g.total*100:0}% ${g.total?g.items.slice(0,j+1).reduce((a,y)=>a+y.count,0)/g.total*100:0}%`).join(",")})"></div>` : `<div class="report-dash-bar">${g.items.map(x=>`<i style="background:${x.color};width:${(mode === "count" ? x.count/Math.max(...groups.map(v=>v.total),1) : x.count/(g.total||1))*100}%" title="${h(x.label)}：${x.count}人"></i>`).join("")}</div>`}<div class="report-dash-legend">${g.items.map(x=>`<span><i style="background:${x.color}"></i>${h(x.label)}（${x.count}人${g.total ? `，${(x.count/g.total*100).toFixed(1)}%` : ""}）</span>`).join("")}</div></div>`).join("");
  const dashboard = `<section class="dashboard-source" data-number="7" data-title="人才分布与部门对比"><h2>人才分布与部门对比</h2><h3>九宫格分布</h3>${chart(dg, p.dashboardPreferences?.potential || "percent")}<div class="report-insight"><h3>人才关键洞察</h3><p>${h(di.insight)}</p></div><div class="report-density"><h3>人才密度分析</h3><p>${h(di.density)}</p></div><h3>离职风险分布</h3>${chart(dr, p.dashboardPreferences?.risk || "percent")}</section>`;
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(p.name)} 校准后报告</title><style>${reportStyles}</style></head><body><div class="toolbar"><button id="print" disabled>打印 / 保存 PDF</button><span id="status" role="status">正在分页…</span></div><div id="pages">${cover}</div><div id="sources">${nine}${succession}${idp}${plans}${risk}${wishes}${dashboard}</div><template id="footer">${footer}</template><noscript>请启用浏览器 JavaScript 以生成分页报告。</noscript><script>${paginationScript}</script></body></html>`;
}
