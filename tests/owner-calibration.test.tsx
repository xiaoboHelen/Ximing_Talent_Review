// @vitest-environment jsdom
import { afterEach, it, expect, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import {
  newProject,
  emptyAssessment,
  baseline,
  type Project,
} from "../src/domain/model";
import {
  moveNine,
  markers,
  setRecommendations,
  recommendations,
  confirmCalibration,
  resetCalibration,
  receiveAssessment,
  boxFor,
  mobilityMapping,
} from "../src/domain/calibration";
import { developmentReasons } from "../src/domain/selectors";
import {
  NineBox,
  Development,
  RiskList,
  MobilityList,
  MobilityDistribution,
} from "../src/features/Calibration";
import { report } from "../src/reports/report";
afterEach(cleanup);
function fixture() {
  const p = newProject({ publicKey: {}, privateKey: {} });
  p.employees = ["a", "b"].map((id) => ({
    id,
    name: `虚构${id}`,
    position: "工程师",
    department: "研发",
    evaluatorId: "r",
    performance: "A",
  }));
  p.positions = [{ id: "k", name: "主管", department: "研发" }];
  const a = emptyAssessment();
  for (const q of [...p.potential, ...p.risk]) a.answers[q.id] = 5;
  Object.assign(a, {
    strengths: "原始长处",
    needs: "原始差距",
    advice: "原始建议",
    mobility: ["不了解", "愿意", "愿意", "愿意"],
  });
  receiveAssessment(p, "a", a);
  return p;
}
it("两模块标记隔离、空操作不留痕、重置一次日志且不修改发展计划", () => {
  const p = fixture();
  p.plans.a = {
    goals: "保留",
    actions: "",
    mentor: "",
    measures: "",
    notes: "",
  };
  expect(moveNine(p, "a", "高", "高")).toBe(false);
  expect(p.logs).toHaveLength(0);
  moveNine(p, "a", "中", "高");
  setRecommendations(p, "a", [{ positionId: "k", readiness: "Ready Now" }]);
  expect(markers(p).nine).toEqual(["a"]);
  confirmCalibration(p, "succession");
  expect(markers(p).nine).toEqual(["a"]);
  expect(recommendations(p, "a")).toHaveLength(1);
  const count = p.logs.length;
  resetCalibration(p, "nine");
  expect(p.logs).toHaveLength(count + 1);
  expect(boxFor(p, "a")?.id).toBe(9);
  expect(recommendations(p, "a")).toHaveLength(1);
  expect(p.plans.a.goals).toBe("保留");
});
it("未回收继任覆盖在确认、首次回收及再次回收后保留，重置恢复最新原始推荐", () => {
  const p = fixture();
  setRecommendations(p, "b", [{ positionId: "k", readiness: "3+ Yrs" }]);
  expect(p.current.b).toBeUndefined();
  expect(p.raw.b).toBeUndefined();
  expect(developmentReasons(p, "b")).toHaveLength(1);
  confirmCalibration(p, "succession");
  const a = structuredClone(p.raw.a);
  receiveAssessment(p, "b", a);
  expect(recommendations(p, "b")[0].readiness).toBe("3+ Yrs");
  receiveAssessment(p, "b", { ...a, advice: "新原始" });
  expect(recommendations(p, "b")).toHaveLength(1);
  resetCalibration(p, "succession");
  expect(recommendations(p, "b")).toHaveLength(0);
  expect(p.raw.b.advice).toBe("新原始");
});
it("旧dirty无差异时保留两处提示，差异可归属时只归属对应模块", () => {
  const p = fixture();
  p.current.a.dirty = true;
  delete p.calibration;
  expect(markers(p).nine).toContain("a");
  expect(markers(p).succession).toContain("a");
  p.current.a.potential = "中";
  expect(markers(p).nine).toContain("a");
  expect(markers(p).succession).not.toContain("a");
});
it("九格键盘移动、IDP原始只读和校准显示、报告只保留校准内容", async () => {
  const p = fixture();
  const change = vi.fn(async (fn: (n: Project) => void) => fn(p));
  const props = { p, busy: false, change };
  const view = render(<NineBox {...props} />);
  fireEvent.keyDown(screen.getByRole("button", { name: "虚构a" }), {
    key: "ArrowLeft",
  });
  expect(boxFor(p, "a")?.id).toBe(8);
  view.unmount();
  p.current.a.assessment.advice = "校准建议";
  const v = render(<Development {...props} full={false} />);
  expect(screen.getByText("原始建议")).toBeTruthy();
  expect(screen.queryByText("校准建议")).toBeNull();
  v.unmount();
  render(<Development {...props} full />);
  expect(screen.getByText("校准建议")).toBeTruthy();
  expect(report(p)).toContain("校准建议");
  expect(report(p)).not.toContain("原始建议");
});
it("风险默认中高、低风险筛选、意愿包含未回收且分布不混为不了解", () => {
  const p = fixture();
  p.current.a.risk = "低";
  const props = { p, busy: false, change: vi.fn(async () => {}) };
  const v = render(<RiskList {...props} />);
  expect(screen.getByText("共 0 人")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("低风险"));
  expect(screen.getByText("共 1 人")).toBeTruthy();
  v.unmount();
  const v2 = render(<MobilityList {...props} />);
  expect(screen.getByText("共 2 人")).toBeTruthy();
  expect(screen.getAllByText("未回收").length).toBeGreaterThan(0);
  expect(mobilityMapping(p)).toEqual(["M001", "M003", "M004"]);
  fireEvent.change(screen.getByLabelText("搜索跨团队意愿"), {
    target: { value: "虚构b" },
  });
  expect(screen.getByText("当前 1 人，共 2 人")).toBeTruthy();
  v2.unmount();
  render(<MobilityDistribution p={p} />);
  expect(screen.getAllByText(/缺失或未回收 1 人/)).toHaveLength(4);
});
