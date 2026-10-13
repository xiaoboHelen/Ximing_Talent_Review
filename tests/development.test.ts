import { it, expect } from "vitest";
import { newProject, emptyAssessment, baseline } from "../src/domain/model";
import { planStatus, developmentPlanReport } from "../src/domain/development";
it("状态依据实际修改和完整八项、报告转义与当前范围", () => {
  const p = newProject({ publicKey: {}, privateKey: {} });
  p.employees = [
    {
      id: "e",
      name: "<员工>",
      position: "岗位",
      department: "研发",
      evaluatorId: "r",
      performance: "A",
    },
  ];
  const a = emptyAssessment();
  Object.assign(a, { strengths: "优势", needs: "提升", advice: "建议" });
  p.potential.forEach((q) => (a.answers[q.id] = 6));
  p.raw.e = a;
  p.current.e = baseline(p, p.employees[0], a);
  expect(planStatus(p, "e")).toBe("待填写");
  p.current.e.assessment.advice = "变化";
  expect(planStatus(p, "e")).toBe("待完善");
  p.current.e.assessment.advice = "建议";
  expect(planStatus(p, "e")).toBe("待填写");
  p.plans.e = {
    goals: "目标",
    actions: "行动",
    mentor: "导师",
    measures: "标准",
    notes: "备注",
  };
  expect(planStatus(p, "e")).toBe("已填写");
  const html = developmentPlanReport(p);
  expect(html).toContain("&lt;员工&gt;");
  expect(html).toContain("aspect-ratio:16/9");
  expect(html).toContain("mini m9 active");
  expect(html).toContain("已填写");
  p.current.e.potential = "低";
  expect(developmentPlanReport(p)).not.toContain("<article");
});
