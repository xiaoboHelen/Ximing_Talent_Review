import { describe, expect, it } from "vitest";
import {
  newProject,
  projectMetadata,
  projectStatus,
} from "../src/domain/model";
import {
  passwordError,
  uniqueName,
  validateProject,
} from "../src/domain/project-registry";

describe("项目管理规则", () => {
  it("创建密码必须满足长度且两次一致，同名项目自动编号", () => {
    expect(passwordError("short", "short")).toBe("密码至少 10 个字符");
    expect(passwordError("long-enough-password", "different-password")).toBe(
      "两次输入的密码不一致",
    );
    expect(passwordError("long-enough-password", "long-enough-password")).toBe(
      "",
    );
    expect(uniqueName("年度盘点", ["年度盘点"])).toBe("年度盘点（2）");
    expect(uniqueName("年度盘点", ["年度盘点", "年度盘点（2）"])).toBe(
      "年度盘点（3）",
    );
  });
  it("根据项目数据计算状态和元数据", () => {
    const p = newProject({ publicKey: {}, privateKey: {} });
    expect(projectStatus(p)).toBe("未配置");
    p.organization = "示例组织";
    expect(projectStatus(p)).toBe("配置中");
    p.evaluators = [
      {
        id: "R1",
        name: "示例评估人",
        department: "部门",
        password: "password",
      },
    ];
    p.employees = [
      {
        id: "E1",
        name: "示例员工",
        department: "部门",
        position: "岗位",
        evaluatorId: "R1",
        performance: "A",
      },
    ];
    p.bundleId = "bundle";
    expect(projectStatus(p)).toBe("评估中");
    p.raw.E1 = {
      answers: {},
      strengths: "",
      needs: "",
      advice: "",
      mobility: [],
      mobilityNote: "",
      recommendations: [],
    };
    expect(projectStatus(p)).toBe("评估中");
    p.batches.push({
      id: "b1",
      name: "批次",
      at: new Date().toISOString(),
      html: "<html></html>",
    });
    expect(projectStatus(p)).toBe("已完成");
    expect(projectMetadata(p, "2026-09-24T00:00:00.000Z")).toMatchObject({
      projectId: p.id,
      name: p.name,
      lastOpenedAt: "2026-09-24T00:00:00.000Z",
      status: "已完成",
    });
  });
  it("备份项目必须包含完整的业务结构和项目密钥", () => {
    const p = newProject({ publicKey: {}, privateKey: {} });
    expect(() => validateProject(p)).not.toThrow();
    const broken = structuredClone(p) as Record<string, unknown>;
    delete broken.keys;
    expect(() => validateProject(broken)).toThrow("项目数据结构无效");
  });
});
