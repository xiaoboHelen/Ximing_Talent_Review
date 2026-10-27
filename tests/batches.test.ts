import { it, expect } from "vitest";
import { newProject, emptyAssessment, baseline } from "../src/domain/model";
import { createBatch, defaultBatchName } from "../src/domain/batches";
it("默认名称采用本地年月日和补零时分，可自定义名称", () => {
  expect(defaultBatchName("人才盘点项目", new Date(2026, 8, 23, 22, 55))).toBe(
    "人才盘点项目-2026/9/23-22:55",
  );
  expect(defaultBatchName("项目", new Date(2026, 0, 2, 3, 4))).toBe(
    "项目-2026/1/2-03:04",
  );
});
it("快照按当前校准统计，包含未回收总人数，后续修改不影响快照", () => {
  const p = newProject({ publicKey: {}, privateKey: {} });
  p.employees = Array.from({ length: 4 }, (_, i) => ({
    id: String(i),
    name: "虚构人员",
    position: "岗位",
    department: "部门",
    performance: "A",
    evaluatorId: "r",
  }));
  for (const e of p.employees.slice(0, 3))
    p.current[e.id] = baseline(p, e, emptyAssessment());
  Object.assign(p.current["0"], {
    potential: "高",
    performance: "高",
    risk: "高",
  });
  Object.assign(p.current["1"], {
    potential: "中",
    performance: "高",
    risk: "低",
  });
  Object.assign(p.current["2"], {
    potential: "高",
    performance: "中",
    risk: "中",
  });
  const b = createBatch(p, " 自定义批次 ");
  expect(b.name).toBe("自定义批次");
  expect(b.summary).toEqual({
    total: 4,
    highPotentialHighPerformance: 1,
    mediumPotentialHighPerformance: 1,
    highPotentialMediumPerformance: 1,
    highRisk: 1,
  });
  p.current["0"].potential = "低";
  p.current["0"].risk = "低";
  expect(b.summary?.highPotentialHighPerformance).toBe(1);
  expect(b.summary?.highRisk).toBe(1);
  expect(() => createBatch(p, "  ")).toThrow("不能为空");
});
