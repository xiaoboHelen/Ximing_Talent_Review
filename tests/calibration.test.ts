import { expect, it } from "vitest";
import {
  audit,
  baseline,
  emptyAssessment,
  newProject,
} from "../src/domain/model";
import {
  applyChange,
  currentPerformance,
  developmentReasons,
} from "../src/domain/selectors";

function fixture() {
  const p = newProject({ publicKey: {}, privateKey: {} });
  const employee = {
    id: "TEST001",
    name: "虚构员工",
    department: "示例部门",
    position: "示例岗位",
    evaluatorId: "R001",
    performance: "A",
  };
  p.employees = [employee];
  const a = emptyAssessment();
  p.potential.forEach((q) => {
    a.answers[q.id] = 6;
  });
  p.raw[employee.id] = a;
  p.current[employee.id] = baseline(p, employee, a);
  return { p, employee };
}

it("详细日志不重复，普通操作仍有日志，原项目不被改变", () => {
  const { p } = fixture();
  for (const action of [
    "九宫格移动",
    "添加接班人",
    "继任移动",
    "删除接班人",
    "保存发展计划",
  ]) {
    const next = applyChange(
      p,
      (n) => audit(n, action, "字段前后变化"),
      action,
    );
    expect(next.logs).toHaveLength(1);
    expect(next.logs[0].detail).toBe("字段前后变化");
  }
  expect(
    applyChange(
      p,
      (n) => {
        n.name = "新名称";
      },
      "修改配置",
    ).logs,
  ).toHaveLength(1);
  expect(p.logs).toHaveLength(0);
});

it("校准后绩效统计更新，IDP 根据当前潜力和接班建议更新，保留计划", () => {
  const { p, employee: e } = fixture();
  expect(currentPerformance(p, e)).toBe("高");
  expect(developmentReasons(p, e.id)).toEqual(["卓越领导者"]);
  p.plans[e.id] = {
    goals: "示例目标",
    actions: "",
    mentor: "",
    measures: "",
    notes: "",
  };
  p.current[e.id].performance = "低";
  p.current[e.id].potential = "低";
  expect(currentPerformance(p, e)).toBe("低");
  expect(developmentReasons(p, e.id)).toEqual([]);
  p.current[e.id].assessment.recommendations = [
    { positionId: "K001", readiness: "1–3 Yrs" },
  ];
  expect(developmentReasons(p, e.id)).toEqual(["已有接班岗位及准备度"]);
  p.current[e.id].assessment.recommendations = [];
  expect(developmentReasons(p, e.id)).toEqual([]);
  p.current[e.id].potential = "高";
  expect(developmentReasons(p, e.id)).toEqual([]);
  p.current[e.id].performance = "中";
  expect(developmentReasons(p, e.id)).toEqual(["专业骨干者"]);
  expect(p.plans[e.id].goals).toBe("示例目标");
  expect(e.performance).toBe("A");
  delete p.current[e.id];
  expect(currentPerformance(p, e)).toBe("高");
});
