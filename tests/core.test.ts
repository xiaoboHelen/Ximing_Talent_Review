import { describe, it, expect } from "vitest";
import {
  newProject,
  emptyAssessment,
  score,
  baseline,
  complete,
} from "../src/domain/model";
import {
  seal,
  unseal,
  createKeys,
  encryptReturn,
  decryptReturn,
  sign,
  randomSecret,
} from "../src/crypto/vault";
import {
  buildBundle,
  checkSubmission,
  parseCsv,
} from "../src/file-format/files";
import { report } from "../src/reports/report";
describe("离线核心流程", () => {
  it("未知不算低分，反向题与权重可解释", () => {
    expect(
      score(
        [{ id: "a", text: "a", weight: 1, reverse: true }],
        { a: 1 },
        [3, 4.5],
      ),
    ).toBe("高");
    expect(
      score(
        [{ id: "a", text: "a", weight: 1, reverse: false }],
        { a: null },
        [3, 4.5],
      ),
    ).toBe("未知");
  });
  it("密码加密拒绝错误密码和损坏数据", async () => {
    const v = await seal({ name: "虚构员工" }, "test-password");
    expect(JSON.stringify(v)).not.toContain("虚构员工");
    expect(await unseal(v, "test-password")).toEqual({ name: "虚构员工" });
    await expect(unseal(v, "wrong")).rejects.toThrow();
    await expect(
      unseal({ ...v, data: v.data.slice(4) }, "test-password"),
    ).rejects.toThrow();
  });
  it("分发隔离、回收认证、保留原始值与报告转义", async () => {
    const p = newProject(await createKeys());
    p.organization = "虚构组织";
    p.configurationComplete = true;
    p.bundleId = "b1";
    p.evaluators = [
      {
        id: "r1",
        name: "示例一",
        department: "部门",
        password: "example-pass-1",
      },
      {
        id: "r2",
        name: "示例二",
        department: "部门",
        password: "example-pass-2",
      },
    ];
    p.employees = [
      {
        id: "e1",
        name: "示例员工",
        department: "部门",
        position: "岗位",
        evaluatorId: "r1",
        performance: "A",
      },
      {
        id: "e2",
        name: "隔离员工",
        department: "部门",
        position: "岗位",
        evaluatorId: "r2",
        performance: "B",
      },
    ];
    p.returnSecrets = { r1: randomSecret(), r2: randomSecret() };
    const bundle = await buildBundle(p);
    const data = await unseal<import("../src/domain/model").EvaluatorData>(
      bundle.entries[0].data,
      "example-pass-1",
    );
    expect(data.project.employees.map((e) => e.id)).toEqual(["e1"]);
    expect(data.project.keys.privateKey).toEqual({});
    expect(data.project.returnSecrets).toEqual({});
    await expect(
      unseal(bundle.entries[1].data, "example-pass-1"),
    ).rejects.toThrow();
    const a = emptyAssessment();
    for (const q of [...p.potential, ...p.risk]) a.answers[q.id] = 5;
    a.mobility = ["愿意", "不了解", "有条件", "不愿意"];
    a.mobilityConditions = ["", "", "需要培训支持", ""];
    a.strengths = "<script>alert(1)</script>";
    a.needs = "提升";
    a.advice = "学习";
    expect(complete(p, a)).toBe(true);
    const body = {
      format: "talent-return" as const,
      projectId: p.id,
      bundleId: p.bundleId,
      evaluatorId: "r1",
      revision: 1,
      exportId: "export-1",
      exportedAt: new Date().toISOString(),
      assessments: { e1: a },
    };
    const s = {
      ...body,
      signature: await sign(JSON.stringify(body), p.returnSecrets.r1),
    };
    await checkSubmission(p, s);
    await expect(
      checkSubmission(p, { ...s, evaluatorId: "r2" }),
    ).rejects.toThrow();
    const encrypted = await encryptReturn(s, p.keys.publicKey);
    expect(await decryptReturn(encrypted, p.keys.privateKey)).toEqual(s);
    await expect(
      decryptReturn(encrypted, (await createKeys()).privateKey),
    ).rejects.toThrow();
    p.raw.e1 = a;
    p.current.e1 = baseline(p, p.employees[0], a);
    p.current.e1.assessment.strengths = "校准";
    expect(p.raw.e1.strengths).toContain("<script>");
    const html = report(p);
    expect(html).toContain("校准");
    expect(html).not.toContain("&lt;script&gt;");
    p.current.e1.assessment.advice = "<script>unsafe</script>";
    expect(report(p)).toContain("&lt;script&gt;unsafe&lt;/script&gt;");
    expect(html).not.toContain("<script>alert");
  });
  it("CSV 错误整表拒绝", async () => {
    const p = newProject({ publicKey: {}, privateKey: {} });
    const f = new File(["id,name,department\nr1,A,D\nr1,B,D"], "test.csv");
    await expect(parseCsv(f, "evaluators", p)).rejects.toThrow("重复");
  });
});
