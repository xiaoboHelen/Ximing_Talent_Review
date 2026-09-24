import { useEffect, useState } from "react";
import type { Project, ProjectMetadata } from "../domain/model";
import { newProject } from "../domain/model";
import { passwordError } from "../domain/project-registry";
import { createKeys } from "../crypto/vault";
import * as repository from "../storage/vault-store";
export function ProjectManager({
  onOpen,
  onBack,
}: {
  onOpen: (p: Project, password: string, id: string, created: boolean) => void;
  onBack: () => void;
}) {
  const [projects, setProjects] = useState<ProjectMetadata[]>([]),
    [legacy, setLegacy] = useState(false),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [mode, setMode] = useState<
      "list" | "create" | "open" | "delete" | "import" | "migrate"
    >("list"),
    [target, setTarget] = useState<ProjectMetadata | null>(null),
    [password, setPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [name, setName] = useState("人才盘点项目"),
    [organization, setOrganization] = useState(""),
    [period, setPeriod] = useState(String(new Date().getFullYear())),
    [file, setFile] = useState<File | null>(null),
    [verified, setVerified] = useState(false);
  async function refresh() {
    setProjects(await repository.listProjects());
    setLegacy(await repository.hasLegacyOwner());
  }
  useEffect(() => {
    refresh()
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, []);
  function choose(next: typeof mode, item: ProjectMetadata | null = null) {
    setMode(next);
    setTarget(item);
    setPassword("");
    setConfirmPassword("");
    setError("");
    setFile(null);
    setVerified(false);
  }
  async function execute(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }
  const validation = passwordError(password, confirmPassword);
  return (
    <div className="login-panel project-manager">
      <h2>主理人项目管理</h2>
      {loading ? (
        <p>读取项目列表…</p>
      ) : (
        <fieldset disabled={busy} style={{ border: 0, padding: 0 }}>
          {mode === "list" ? (
            <>
              <div className="row">
                <button className="primary" onClick={() => choose("create")}>
                  新建项目
                </button>
                <button onClick={() => choose("import")}>导入完整备份</button>
                <button onClick={onBack}>返回角色选择</button>
              </div>
              {legacy && (
                <div className="notice">
                  检测到旧版项目，输入原密码即可自动迁移，失败时保留原数据。
                  <button onClick={() => choose("migrate")}>
                    解锁并迁移旧项目
                  </button>
                </div>
              )}
              {!projects.length && <p>暂无项目，点击“新建项目”开始。</p>}
              {projects.map((item) => (
                <article className="panel" key={item.projectId}>
                  <h3>{item.name}</h3>
                  <p>
                    {item.organization || "未填写组织"} · {item.period} ·{" "}
                    {item.status}
                  </p>
                  <p>
                    最近打开：
                    {item.lastOpenedAt
                      ? new Date(item.lastOpenedAt).toLocaleString()
                      : "尚未打开"}
                  </p>
                  <button onClick={() => choose("open", item)}>打开项目</button>
                  <button onClick={() => choose("delete", item)}>
                    删除项目
                  </button>
                </article>
              ))}
            </>
          ) : (
            <>
              <h3>
                {mode === "create"
                  ? "新建项目"
                  : mode === "import"
                    ? "导入备份为新项目"
                    : mode === "migrate"
                      ? "旧项目迁移"
                      : `${mode === "delete" ? "删除" : "打开"}：${target?.name}`}
              </h3>
              {mode === "create" && (
                <>
                  <label>
                    项目名称
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <label>
                    组织名称
                    <input
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                    />
                  </label>
                  <label>
                    盘点周期
                    <input
                      value={period}
                      onChange={(e) => setPeriod(e.target.value)}
                    />
                  </label>
                  <p>
                    同名项目自动追加序号，之后可在配置向导修改为不重复的名称。
                  </p>
                </>
              )}
              {mode === "import" && (
                <label>
                  完整备份文件
                  <input
                    type="file"
                    accept=".talent-backup"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              )}
              {mode === "delete" && (
                <p>
                  永久删除前请先打开项目并导出加密完整备份。删除仅影响此本地副本。
                </p>
              )}
              <label>
                {mode === "import" ? "备份密码" : "项目密码"}
                <input
                  type="password"
                  autoComplete="off"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setVerified(false);
                  }}
                />
              </label>
              {mode === "create" && (
                <>
                  <label>
                    确认密码
                    <input
                      type="password"
                      autoComplete="off"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </label>
                  {validation && (
                    <p className="error-text" role="status">
                      {validation}
                    </p>
                  )}
                </>
              )}
              {verified && (
                <div className="notice">
                  密码验证通过。再次确认永久删除“{target?.name}
                  ”？此操作无法撤销。
                  <button
                    onClick={() =>
                      execute(async () => {
                        await repository.deleteProject(
                          target!.projectId,
                          password,
                        );
                        await refresh();
                        choose("list");
                      })
                    }
                  >
                    确认永久删除
                  </button>
                </div>
              )}
              {!verified && (
                <button
                  className="primary"
                  disabled={
                    mode === "create"
                      ? !!validation || !name.trim() || !period.trim()
                      : !password || (mode === "import" && !file)
                  }
                  onClick={() =>
                    execute(async () => {
                      if (mode === "delete") {
                        await repository.loadProject(
                          target!.projectId,
                          password,
                        );
                        setVerified(true);
                        return;
                      }
                      if (mode === "open") {
                        const p = await repository.openProject(
                          target!.projectId,
                          password,
                        );
                        onOpen(p, password, target!.projectId, false);
                        return;
                      }
                      if (mode === "create") {
                        if (validation) throw Error(validation);
                        const p = newProject(await createKeys());
                        p.name = name.trim();
                        p.organization = organization.trim();
                        p.period = period.trim();
                        const result = await repository.addProject(p, password);
                        onOpen(result.project, password, result.localId, true);
                        return;
                      }
                      const result =
                        mode === "migrate"
                          ? await repository.migrateLegacy(password)
                          : await repository.importBackup(
                              await file!.text(),
                              password,
                            );
                      onOpen(result.project, password, result.localId, false);
                    })
                  }
                >
                  {mode === "create"
                    ? "创建加密项目"
                    : mode === "delete"
                      ? "验证密码"
                      : mode === "import"
                        ? "解密并导入"
                        : mode === "migrate"
                          ? "解锁并自动迁移"
                          : "解锁工作区"}
                </button>
              )}
              <button onClick={() => choose("list")}>返回项目列表</button>
              <p>忘记密码无法恢复。请保管密码与备份。</p>
            </>
          )}
        </fieldset>
      )}
      {busy && <p role="status">正在处理…</p>}
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </div>
  );
}
