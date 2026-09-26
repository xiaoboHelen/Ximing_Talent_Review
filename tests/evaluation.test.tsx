// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  newProject,
  emptyAssessment,
  type EvaluatorData,
} from "../src/domain/model";
import {
  questionResult,
  savedAssessment,
  teamRows,
} from "../src/domain/evaluation";
import { EvaluatorWorkspace } from "../src/features/EvaluatorWorkspace";
import * as vault from "../src/storage/vault-store";
vi.mock("../src/storage/vault-store", () => ({ save: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function fixture() {
  const p = newProject({ publicKey: {}, privateKey: {} });
  p.employees = [
    {
      id: "e",
      name: "测试员工",
      position: "工程师",
      department: "研发",
      evaluatorId: "r",
      performance: "A",
    },
  ];
  const a = emptyAssessment();
  for (const q of [...p.potential, ...p.risk]) a.answers[q.id] = 5;
  Object.assign(a, {
    strengths: "实例",
    needs: "能力",
    advice: "三个月练习",
    mobility: ["愿意", "愿意", "愿意", "愿意"],
  });
  return { p, a };
}
it("完成时间仅在完整内容变化时更新，旧完整草稿保持未记录", () => {
  const { p, a } = fixture();
  const first = savedAssessment(p, a, undefined, "2026-01-01T00:00:00Z");
  expect(first.completedAt).toBe("2026-01-01T00:00:00Z");
  expect(savedAssessment(p, first, first, "2026-02-01").completedAt).toBe(
    first.completedAt,
  );
  expect(savedAssessment(p, a, a).completedAt).toBeUndefined();
  const changed = savedAssessment(
    p,
    { ...first, advice: "新动作" },
    first,
    "2026-03-01",
  );
  expect(changed.completedAt).toBe("2026-03-01");
  const partial = savedAssessment(p, { ...changed, needs: "" }, changed);
  expect(partial.completedAt).toBeUndefined();
  expect(savedAssessment(p, a, partial, "2026-04-01").completedAt).toBe(
    "2026-04-01",
  );
  expect(teamRows(p, { e: a })[0]["完成时间"]).toBe("未记录");
});
it("维度等权、历史反向权重、未完成题组与风险分界", () => {
  const qs = [
    { id: "a", text: "a", dimension: "1", reverse: true, weight: 3 },
    { id: "b", text: "b", dimension: "2" },
    { id: "c", text: "c", dimension: "2" },
  ];
  expect(questionResult(qs, { a: 6, b: 1, c: 1 }, [3, 4.5], true).mean).toBe(
    3.5,
  );
  expect(questionResult(qs, { a: 6, b: 1, c: 1 }, [3, 4.5]).mean).toBe(1);
  expect(questionResult(qs, { a: 6 }, [3, 4.5], true).mean).toBeNull();
  expect(
    questionResult([{ id: "a", text: "a" }], { a: 5 }, [3, 5], true).level,
  ).toBe("高");
  const { p, a } = fixture();
  delete a.answers[p.risk[0].id];
  expect(teamRows(p, { e: a })[0]["离职风险"]).toBe("待完成");
  expect(teamRows(p, { e: a })[0]["潜力分"]).toBe("5.00");
});
it("保存失败不切换身份，重试成功保存最新草稿且只有一个操作区", async () => {
  HTMLElement.prototype.scrollTo = vi.fn();
  const { p, a } = fixture();
  const data: EvaluatorData = {
    project: p,
    evaluatorId: "r",
    secret: "test",
    drafts: { e: a },
    revision: 0,
  };
  const switched = vi.fn();
  vi.mocked(vault.save).mockResolvedValue(undefined);
  render(
    <EvaluatorWorkspace
      initial={data}
      password="test-password"
      storageId="isolated-key"
      name="测试评估人"
      onSwitch={switched}
    />,
  );
  fireEvent.change(screen.getByLabelText("选择被评估人"), {
    target: { value: "e" },
  });
  await screen.findByText("基本信息");
  expect(
    screen.getAllByRole("button", { name: "保存", exact: true }),
  ).toHaveLength(1);
  fireEvent.change(screen.getByLabelText("优势 *"), {
    target: { value: "最新实例" },
  });
  vi.mocked(vault.save).mockRejectedValueOnce(Error("存储失败"));
  fireEvent.click(screen.getByRole("button", { name: "切换", exact: true }));
  await screen.findByText("存储失败");
  expect(switched).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "切换", exact: true }));
  await waitFor(() => expect(switched).toHaveBeenCalledOnce());
  expect(vault.save).toHaveBeenLastCalledWith(
    "isolated-key",
    expect.objectContaining({
      drafts: expect.objectContaining({
        e: expect.objectContaining({ strengths: "最新实例" }),
      }),
    }),
    "test-password",
  );
});
