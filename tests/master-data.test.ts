import { describe, it, expect } from "vitest";
import { newProject } from "../src/domain/model";
import {
  mergeRows,
  removeRow,
  performanceResult,
  columns,
} from "../src/domain/master-data";
import { parseCsv, templatesFor, buildBundle } from "../src/file-format/files";
const make = () => newProject({ publicKey: {}, privateKey: {} });
const ev = (id = "R1") => ({
  id,
  name: id,
  position: "经理",
  organizationValue: "研发",
  level: "",
});
const emp = (id = "E1", evaluatorId = "R1") => ({
  id,
  name: id,
  position: "工程师",
  organizationValue: "研发",
  level: "",
  evaluatorId,
  performance: "A",
});
const file = (text: string) =>
  ({ size: text.length, text: async () => text }) as File;
describe("基础信息维护", () => {
  it("合并保留密码、来源和未包含人员，编辑姓名同步关联", () => {
    let p = mergeRows(make(), "evaluators", [ev(), ev("R2")], "manual").project;
    p = mergeRows(p, "employees", [emp()], "import").project;
    const password = p.evaluators[0].password;
    const result = mergeRows(
      p,
      "evaluators",
      [{ ...ev(), name: "更新姓名" }],
      "import",
    );
    expect(result.project.evaluators).toHaveLength(2);
    expect(result.project.evaluators[0]).toMatchObject({
      password,
      source: "manual",
    });
    expect(result.project.employees[0].evaluatorName).toBe("更新姓名");
    expect(p.evaluators[0].name).toBe("R1");
  });
  it("转交和直接删除保留人员，待分配禁止分发且可重新分配", async () => {
    let p = mergeRows(make(), "evaluators", [ev(), ev("R2")], "manual").project;
    p = mergeRows(p, "employees", [emp()], "manual").project;
    expect(
      removeRow(p, "evaluators", "R1", "R2").employees[0].evaluatorId,
    ).toBe("R2");
    const n = removeRow(p, "evaluators", "R1");
    expect(n.employees[0].evaluatorId).toBe("");
    expect(n.employees).toHaveLength(1);
    await expect(buildBundle(n)).rejects.toThrow("待分配");
    expect(
      mergeRows(n, "employees", [emp("E1", "R2")], "manual").project
        .employees[0].evaluatorId,
    ).toBe("R2");
  });
  it("冻结、引用保护及无效批次均不修改项目", () => {
    let p = mergeRows(make(), "evaluators", [ev()], "manual").project;
    p.bundleId = "locked";
    expect(() => mergeRows(p, "evaluators", [ev("R2")], "import")).toThrow(
      "冻结",
    );
    expect(() => removeRow(p, "evaluators", "R1")).toThrow("冻结");
    p.bundleId = "";
    expect(() =>
      mergeRows(p, "employees", [emp(), emp("E2", "missing")], "import"),
    ).toThrow("不存在");
    expect(p.employees).toHaveLength(0);
    p.raw.E1 = {
      answers: {},
      strengths: "",
      needs: "",
      advice: "",
      mobility: [],
      mobilityNote: "",
      recommendations: [{ positionId: "K1", readiness: "Ready Now" }],
    };
    expect(() => removeRow(p, "positions", "K1")).toThrow("引用");
  });
  it("动态模板、缺少职级列、旧人数列忽略与规范字段映射", async () => {
    const p = make();
    p.organizationColumn = "事业部";
    p.levelColumn = "序列";
    expect(Object.keys(templatesFor(p).evaluators[0])).toEqual([
      "id",
      "name",
      "position",
      "事业部",
      "序列",
    ]);
    const r = await parseCsv(
      file("id,name,position,事业部,需评估几人\nR1,测试,经理,,999"),
      "evaluators",
      p,
    );
    expect(r[0]).toMatchObject({ organizationValue: "" });
    expect(r[0]).not.toHaveProperty("需评估几人");
    const n = mergeRows(p, "evaluators", r, "import").project;
    expect(n.evaluators[0].department).toBe("");
    p.levels = ["P1"];
    await expect(
      parseCsv(
        file("id,name,position,事业部,序列\nR1,测试,经理,研发,P2"),
        "evaluators",
        p,
      ),
    ).rejects.toThrow("职级");
    p.organizationColumn = "id";
    expect(() => columns(p, "evaluators")).toThrow("冲突");
  });
  it("姓名、绩效、重复编号、动态表头不能绕过校验", async () => {
    const p = mergeRows(make(), "evaluators", [ev()], "manual").project;
    await expect(
      parseCsv(
        file(
          "id,name,position,evaluatorId,evaluatorName,部门,performance\nE1,测试,岗位,R1,错误,研发,A",
        ),
        "employees",
        p,
      ),
    ).rejects.toThrow("姓名");
    await expect(
      parseCsv(
        file(
          "id,name,position,evaluatorId,department,performance\nE1,测试,岗位,R1,研发,Z",
        ),
        "employees",
        p,
      ),
    ).rejects.toThrow("未映射");
    await expect(
      parseCsv(
        file("id,name,position,部门\nR1,测试,经理,研发\nR1,测试,经理,研发"),
        "evaluators",
        p,
      ),
    ).rejects.toThrow("重复");
    p.organizationColumn = "团队";
    await expect(
      parseCsv(
        file("id,name,position,department\nR1,测试,经理,研发"),
        "evaluators",
        p,
      ),
    ).rejects.toThrow("团队");
  });
  it("绩效使用未舍入加权结果分级，缺失年份归一化", () => {
    const p = make();
    const e = { ...emp(), department: "研发" };
    expect(performanceResult(p, e)).toEqual({ score: 5, level: "高" });
    expect(
      performanceResult(p, {
        ...e,
        performancePrevious: "C",
        performanceEarlier: "C",
      }),
    ).toEqual({ score: 4, level: "中" });
    p.performanceRules!.highBoundary = 5;
    expect(performanceResult(p, e).level).toBe("高");
    p.performanceRules!.gradeMap[0].score = 4.999;
    expect(performanceResult(p, e).level).toBe("中");
  });
});
