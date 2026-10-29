import { it, expect } from "vitest";
import { newProject, emptyAssessment, baseline } from "../src/domain/model";
import { report } from "../src/reports/report";
it("六章内容复用当前校准结果、覆盖继任去重、完整发展内容与意愿映射", () => {
  const p = newProject({ publicKey: {}, privateKey: {} });
  p.name = "<报告项目>";
  p.positions = [{ id: "k", name: "关键岗位", department: "部门" }];
  p.employees = [
    {
      id: "e",
      name: "示例",
      position: "岗位",
      department: "团队",
      evaluatorId: "r",
      performance: "A",
    },
  ];
  const a = emptyAssessment();
  [...p.potential, ...p.risk].forEach((q) => (a.answers[q.id] = 5));
  Object.assign(a, {
    strengths: "旧优势",
    needs: "待提升",
    advice: "旧建议",
    mobility: ["愿意", "有条件", "不愿意", "不了解"],
    mobilityConditions: ["", "仅限同城", "", ""],
    mobilityNote: "专业岗位",
    recommendations: [{ positionId: "k", readiness: "Ready Now" }],
  });
  p.raw.e = a;
  p.current.e = baseline(p, p.employees[0], a);
  p.current.e.assessment.advice = "<新的校准建议>";
  p.plans.e = {
    goals: "发展目标正文",
    actions: "具体行动正文",
    mentor: "导师",
    measures: "标准",
    notes: "备注",
  };
  const html = report(p);
  expect(html).toContain("&lt;报告项目&gt;");
  expect(html).toContain("&lt;新的校准建议&gt;");
  expect(html).not.toContain("旧建议");
  expect(html).toContain("已覆盖 1 人继任计划");
  for (const title of [
    "盘点关键指标",
    "九宫格分布",
    "继任计划",
    "潜力人才发展计划（IDP）",
    "HR 发展计划明细",
    "离职风险清单（中／高风险）",
    "跨团队意愿清单",
  ])
    expect(html).toContain(title);
  expect(html).toContain("仅限同城");
  expect(html).toContain("专业岗位");
  expect(html).toContain("发展目标正文");
  expect(html).toContain("Talent Review 人才盘点平台自动生成");
  expect(html).toContain("100.0% · 9号格");
});
