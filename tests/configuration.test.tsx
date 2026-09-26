// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  newProject,
  baseline,
  complete,
  emptyAssessment,
  performanceLevel,
  score,
} from "../src/domain/model";
import { validateConfiguration } from "../src/domain/configuration";
import { ConfigurationWizard } from "../src/features/ConfigurationWizard";
import { AssessmentForm } from "../src/features/AssessmentForm";
import { buildBundle, parseCsv } from "../src/file-format/files";
afterEach(cleanup);
const project = () => {
  const p = newProject({ publicKey: {}, privateKey: {} });
  p.organization = "测试组织";
  return p;
};
describe("新版配置和评分", () => {
  it("未完成配置不能分发，旧CSV及历史绩效列兼容", async () => {
    const p = project();
    await expect(buildBundle(p)).rejects.toThrow("完成配置");
    p.evaluators = [
      { id: "r", name: "测试", department: "部门", password: "test-password" },
    ];
    const read = (s: string) =>
      parseCsv({ size: s.length, text: async () => s } as File, "employees", p);
    const base = "id,name,department,position,evaluatorId,performance";
    expect((await read(base + "\ne,测试,部门,岗位,r,A"))[0].performance).toBe(
      "A",
    );
    expect(
      (
        await read(
          base +
            ",performancePrevious,performanceEarlier\ne,测试,部门,岗位,r,A,B,C",
        )
      )[0].performanceEarlier,
    ).toBe("C");
    await expect(
      read(base + ",performancePrevious\ne,测试,部门,岗位,r,A,Z"),
    ).rejects.toThrow("未映射");
  });
  it("内置已审核题库，验证权重、空维度、阈值和映射", () => {
    const p = project();
    expect(p.potential).toHaveLength(25);
    expect(p.risk).toHaveLength(8);
    expect(p.dimensions).toHaveLength(5);
    expect(() => validateConfiguration(p)).not.toThrow();
    p.performanceRules!.yearWeights = [0.2, 0.2, 0.2];
    expect(() => validateConfiguration(p)).toThrow("100%");
    p.performanceRules!.yearWeights = [0.5, 0.3, 0.2];
    p.potential = p.potential.filter(
      (q) => q.dimension !== p.dimensions![0].id,
    );
    expect(() => validateConfiguration(p)).toThrow("五个");
  });
  it("三年加权、缺失年份归一化、零权重及旧版计算", () => {
    const p = project(),
      e = {
        id: "e",
        name: "虚构",
        department: "部门",
        position: "岗位",
        evaluatorId: "r",
        performance: "A",
        performancePrevious: "C",
        performanceEarlier: "C",
      };
    expect(performanceLevel(p, e)).toBe("中");
    expect(
      performanceLevel(p, {
        ...e,
        performancePrevious: undefined,
        performanceEarlier: undefined,
      }),
    ).toBe("高");
    p.performanceRules!.yearWeights = [0, 1, 0];
    expect(performanceLevel(p, { ...e, performancePrevious: undefined })).toBe(
      "未知",
    );
    delete p.modelVersion;
    expect(performanceLevel(p, e)).toBe("高");
  });
  it("题量不改变维度权重，未答题不产生新版分级", () => {
    const qs = [
      { id: "a", text: "a", dimension: "a", weight: 1, reverse: false },
      { id: "b", text: "b", dimension: "b", weight: 1, reverse: false },
      { id: "c", text: "c", dimension: "b", weight: 1, reverse: false },
    ];
    expect(score(qs, { a: 6, b: 1, c: 1 }, [3, 4.5])).toBe("中");
    const p = project(),
      a = emptyAssessment();
    expect(
      baseline(
        p,
        {
          id: "e",
          name: "x",
          department: "d",
          position: "p",
          evaluatorId: "r",
          performance: "A",
        },
        a,
      ).potential,
    ).toBe("未知");
  });
  it("所有评分题必答，条件说明必填，旧版不了解仍可回收", () => {
    const p = project(),
      a = emptyAssessment();
    for (const q of [...p.potential, ...p.risk]) a.answers[q.id] = 5;
    Object.assign(a, {
      strengths: "优势",
      needs: "改进",
      advice: "建议",
      mobility: ["愿意", "有条件", "不了解", "不愿意"],
    });
    expect(complete(p, a)).toBe(false);
    a.mobilityConditions = ["", "需支持", "", ""];
    expect(complete(p, a)).toBe(true);
    a.answers[p.potential[0].id] = null;
    expect(complete(p, a)).toBe(false);
    delete p.modelVersion;
    expect(complete(p, a)).toBe(true);
  });
  it("首次弹层、跨标签编辑不丢失、完成保存和冻结", async () => {
    const p = project(),
      save = vi.fn(async () => {});
    const view = render(
      <ConfigurationWizard project={p} busy={false} onSave={save} />,
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("部门归属"), {
      target: { value: "研发" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "绩效规则" }));
    fireEvent.click(screen.getByRole("tab", { name: "基本信息" }));
    expect((screen.getByLabelText("部门归属") as HTMLInputElement).value).toBe(
      "研发",
    );
    fireEvent.click(screen.getByRole("tab", { name: "题库设置" }));
    fireEvent.click(screen.getByRole("button", { name: "完成配置" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0]).toMatchObject({
      departmentScope: "研发",
      configurationComplete: true,
    });
    view.unmount();
    p.bundleId = "frozen";
    p.configurationComplete = true;
    render(<ConfigurationWizard project={p} busy={false} onSave={save} />);
    fireEvent.click(screen.getByRole("tab", { name: "绩效规则" }));
    expect(
      screen.getAllByLabelText("对应分数")[0].closest("fieldset")?.disabled,
    ).toBe(true);
  });
  it("新版评分表移除不了解，保留意愿不了解", () => {
    render(
      <AssessmentForm
        p={project()}
        a={emptyAssessment()}
        onChange={() => {}}
      />,
    );
    expect(screen.getAllByRole("radio", { name: /：不了解$/ })).toHaveLength(4);
  });
});
