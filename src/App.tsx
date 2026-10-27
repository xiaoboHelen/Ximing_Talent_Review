import {
  NineBox,
  Succession,
  Development,
  RiskList,
  MobilityList,
  MobilityDistribution,
} from "./features/Calibration";
import { createBatch, defaultBatchName } from "./domain/batches";
import { receiveAssessment } from "./domain/calibration";
import { EvaluatorWorkspace } from "./features/EvaluatorWorkspace";
import { MasterData } from "./features/MasterData";
import { useEffect, useState, useRef } from "react";
import {
  audit,
  newProject,
  type Project,
  type EvaluatorData,
  type Submission,
  type Level,
} from "./domain/model";
import {
  createKeys,
  decryptReturn,
  randomSecret,
  seal,
  unseal,
} from "./crypto/vault";
import * as vault from "./storage/vault-store";
import {
  buildBundle,
  checkSubmission,
  csv,
  download,
  embedded,
  exportBundle,
} from "./file-format/files";
import { report } from "./reports/report";
import { ConfigurationWizard } from "./features/ConfigurationWizard";
import { validateConfiguration } from "./domain/configuration";
import { ProjectManager } from "./features/ProjectManager";
import { applyChange, currentPerformance } from "./domain/selectors";
const bundle = embedded();
const nav = {
  设置: ["配置向导", "数据导入与导出", "操作日志"],
  基础信息: ["评估人员", "被评估人员", "关键岗位管理"],
  盘点评估: ["人才评估", "九宫格", "继任计划", "校准会议", "盘点批次记录"],
  分析洞察: ["人才仪表盘"],
  发展行动: ["发展计划 / IDP"],
};
const levels: Level[] = ["低", "中", "高"];
export default function App() {
  const [p, setP] = useState<Project | null>(null),
    [ev, setEv] = useState<EvaluatorData | null>(null),
    [password, setPassword] = useState(""),
    [localProjectId, setLocalProjectId] = useState(""),
    [mode, setMode] = useState(bundle ? "evaluator" : "landing"),
    [page, setPage] = useState("项目概览"),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [exists, setExists] = useState(false),
    [evaluatorId, setEvaluatorId] = useState(bundle?.entries[0]?.id ?? ""),
    [pending, setPending] = useState<Submission | null>(null),
    [template, setTemplate] = useState<string>(),
    [tab, setTab] = useState("九宫格");
  const sid = `evaluator:${bundle?.projectId}:${bundle?.bundleId}:${evaluatorId}`;
  const operationLock = useRef(false);
  useEffect(() => {
    vault
      .exists("owner")
      .then(setExists)
      .catch(() => setMessage("本地存储不可用"));
  }, []);
  async function run(fn: () => Promise<void>) {
    if (operationLock.current) return;
    operationLock.current = true;
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "操作失败");
    } finally {
      operationLock.current = false;
      setBusy(false);
    }
  }
  async function persist(n: Project, action: string, detail = "主理人操作") {
    audit(n, action, detail);
    await vault.saveProject(localProjectId || n.id, n, password);
    setP(n);
    setMessage("已加密保存");
  }
  async function change(
    fn: (n: Project) => void,
    action: string,
  ): Promise<Project | undefined> {
    let saved: Project | undefined;
    if (p)
      await run(async () => {
        const n = applyChange(p, fn, action);
        await vault.saveProject(localProjectId || n.id, n, password);
        setP(n);
        setMessage("已加密保存");
        saved = n;
      });
    return saved;
  }
  async function login() {
    await run(async () => {
      if (password.length < 10) throw Error("密码至少 10 个字符");
      if (mode === "owner") {
        const n = exists
          ? await vault.load<Project>("owner", password)
          : newProject(await createKeys());
        if (!exists) await vault.save("owner", n, password);
        setP(n);
        setExists(true);
      } else {
        if (!bundle) throw Error("请打开 HR 分发的评估 HTML");
        const entry = bundle.entries.find((e) => e.id === evaluatorId)!;
        setEv(
          (await vault.exists(sid))
            ? await vault.load<EvaluatorData>(sid, password)
            : await unseal<EvaluatorData>(entry.data, password),
        );
        setPage("人才评估");
      }
    });
  }
  const notice = (
    <>
      {busy && (
        <div className="notice" role="status">
          正在处理…
        </div>
      )}
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
    </>
  );
  if (!p && !ev && mode === "owner")
    return (
      <ProjectManager
        onBack={() => setMode("landing")}
        onOpen={(project, pass, id, created) => {
          setPassword(pass);
          setLocalProjectId(id);
          setP(project);
          setPage(
            created ||
              (project.modelVersion === 2 && !project.configurationComplete)
              ? "配置向导"
              : "项目概览",
          );
        }}
      />
    );
  if (!p && !ev)
    return (
      <div className="landing">
        <div className="landing-content">
          <div className="brand large">
            <div className="brand-mark">TR</div>
            <strong>Talent Review</strong>
          </div>
          <h1>
            让人才决策，<em>更有依据</em>
          </h1>
          <p>离线人才盘点 · 九宫格 · 继任计划 · 发展行动</p>
          {mode === "landing" ? (
            <div className="entry-grid">
              <button className="entry-card" onClick={() => setMode("owner")}>
                项目主理人 →
              </button>
              <button
                className="entry-card"
                onClick={() => setMode("evaluator")}
              >
                评估人 →
              </button>
            </div>
          ) : (
            <div className="login-panel">
              <h2>{mode === "owner" ? "项目主理人" : "评估人"}入口</h2>
              {mode === "evaluator" &&
                (bundle ? (
                  <label>
                    评估人姓名
                    <select
                      disabled={busy}
                      value={evaluatorId}
                      onChange={(e) => setEvaluatorId(e.target.value)}
                    >
                      {bundle.entries.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name}（{e.id}） - {e.position || "未填写"} -{" "}
                          {e.organizationValue || "未填写"}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p>请打开 HR 发送的统一评估 HTML。</p>
                ))}
              <label>
                密码
                <input
                  type="password"
                  disabled={busy}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="至少 10 个字符"
                />
              </label>
              <div className="row">
                <button className="primary" disabled={busy} onClick={login}>
                  {mode === "owner" && !exists ? "创建加密项目" : "解锁工作区"}
                </button>
                <button className="ghost" onClick={() => setMode("landing")}>
                  返回
                </button>
              </div>
              {mode === "owner" && (
                <label>
                  恢复完整备份
                  <input
                    type="file"
                    accept=".talent-backup"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f)
                        run(async () => {
                          const v = JSON.parse(await f.text());
                          if (v.format !== "talent-backup" || v.version !== 1)
                            throw Error("备份格式错误");
                          const n = await unseal<Project>(v.data, password);
                          if (
                            exists &&
                            !confirm("恢复将替换当前项目，已备份后继续？")
                          )
                            return;
                          await vault.save("owner", n, password);
                          setP(n);
                          setExists(true);
                        });
                    }}
                  />
                </label>
              )}
              <p>忘记密码无法恢复。请妥善保管密码和完整备份。</p>
              {notice}
            </div>
          )}
        </div>
      </div>
    );
  if (ev)
    return (
      <EvaluatorWorkspace
        initial={ev}
        password={password}
        storageId={sid}
        name={
          bundle?.entries.find((e) => e.id === ev.evaluatorId)?.name ??
          ev.evaluatorId
        }
        onSwitch={() => {
          setEv(null);
          setPassword("");
          setMessage("");
          setMode("evaluator");
          setPage("人才评估");
        }}
      />
    );
  const project = p!;
  const calibrationProps = { p: project, busy, change };
  const nine = () => <NineBox {...calibrationProps} />;
  const succession = () => <Succession {...calibrationProps} />;
  const idp = (full: boolean) => (
    <Development {...calibrationProps} full={full} />
  );
  const reference = (risk: boolean) =>
    risk ? (
      <RiskList {...calibrationProps} />
    ) : (
      <MobilityList {...calibrationProps} />
    );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">TR</div>
          <strong>Talent Review</strong>
        </div>
        <button className="nav-parent" onClick={() => setPage("项目概览")}>
          项目概览
        </button>
        {Object.entries(nav).map(([group, pages]) => (
          <div key={group}>
            <h4>{group}</h4>
            <div className="nav-children">
              {pages.map((v) => (
                <button
                  className={v === page ? "selected" : ""}
                  key={v}
                  onClick={() => setPage(v)}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        ))}
        <button
          className="nav-parent"
          disabled={busy}
          onClick={() => {
            setP(null);
            setPassword("");
            setLocalProjectId("");
            setPending(null);
            setTemplate(undefined);
            setTab("九宫格");
            setMessage("");
            setPage("项目概览");
            setMode("owner");
          }}
        >
          锁定并切换项目
        </button>
      </aside>
      <main className="main">
        <header className="topbar">
          <div>
            <p className="eyebrow">
              {project.name} · {project.period}
            </p>
            <h1>{page}</h1>
          </div>
          <span className="status-pill">本地加密存储</span>
        </header>
        <section className="content">
          {notice}
          {page === "配置向导" && (
            <ConfigurationWizard
              key={localProjectId}
              project={project}
              busy={busy}
              onSave={async (draft) => {
                const n = structuredClone(project);
                Object.assign(n, draft);
                await persist(
                  n,
                  draft.configurationComplete ? "完成配置" : "保存配置",
                  "保存可视化配置向导",
                );
              }}
            />
          )}
          {page === "数据导入与导出" && (
            <>
              <div className="panel">
                <h2>CSV 模板与导入</h2>
                <p>
                  先导入评估人员，再导入被评估人员及关键岗位。按编号合并，确认预览后保存；分发后冻结主数据。
                </p>
                {(["evaluators", "employees", "positions"] as const).map(
                  (kind) => (
                    <MasterData
                      key={kind}
                      project={project}
                      kind={kind}
                      compact
                      onSave={persist}
                    />
                  ),
                )}
              </div>
              <div className="panel">
                <h2>分发评估</h2>
                <label>
                  开发预览时选择 dist/index.html（双击正式文件无需此步骤）
                  <input
                    type="file"
                    accept=".html"
                    onChange={(e) =>
                      e.target.files?.[0]?.text().then(setTemplate)
                    }
                  />
                </label>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      if (
                        !project.employees.length ||
                        !project.evaluators.length
                      )
                        throw Error("请先导入人员");
                      if (project.modelVersion === 2) {
                        if (!project.configurationComplete)
                          throw Error("请先完成首次配置向导");
                        validateConfiguration(project);
                      }
                      const n = structuredClone(project);
                      if (!n.bundleId) {
                        n.bundleId = crypto.randomUUID();
                        n.evaluators.forEach((e) => {
                          n.returnSecrets[e.id] = randomSecret();
                        });
                      }
                      const b = await buildBundle(n);
                      await exportBundle(b, template);
                      await persist(n, "生成评估 HTML", n.bundleId);
                    })
                  }
                >
                  生成统一评估 HTML
                </button>
                <button
                  onClick={() => {
                    if (confirm("密码清单为明文，请安全保管并分开发送。继续？"))
                      csv(
                        "评估人密码清单.csv",
                        project.evaluators.map((e) => ({
                          编号: e.id,
                          姓名: e.name,
                          临时密码: e.password,
                        })),
                      );
                  }}
                >
                  导出密码清单
                </button>
              </div>
              <div className="panel">
                <h2>回收与备份</h2>
                <label>
                  导入回收文件
                  <input
                    type="file"
                    accept=".talent-return"
                    disabled={busy}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f)
                        run(async () => {
                          if (f.size > 20000000) throw Error("文件过大");
                          const s = await decryptReturn<Submission>(
                            JSON.parse(await f.text()),
                            project.keys.privateKey,
                          );
                          await checkSubmission(project, s);
                          if (
                            project.receipts[s.evaluatorId]?.exportId ===
                            s.exportId
                          ) {
                            setMessage("重复文件，已跳过");
                            return;
                          }
                          setPending(s);
                        });
                    }}
                  />
                </label>
                {pending && (
                  <div className="notice">
                    <h3>回收预览：{pending.evaluatorId}</h3>
                    <p>
                      文件版本 {pending.revision}；当前版本{" "}
                      {project.receipts[pending.evaluatorId]?.revision ?? 0}；
                      {Object.keys(pending.assessments).length}{" "}
                      人。替换原始结果，保留既有 HR 校准和发展计划。
                    </p>
                    {pending.revision <=
                      (project.receipts[pending.evaluatorId]?.revision ??
                        0) && <p>版本较旧或存在冲突，请核对后决定。</p>}
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const n = structuredClone(project);
                          for (const [id, value] of Object.entries(
                            pending.assessments,
                          )) {
                            receiveAssessment(n, id, value);
                          }
                          n.receipts[pending.evaluatorId] = pending;
                          await persist(
                            n,
                            "回收导入",
                            `${pending.evaluatorId} v${pending.revision}`,
                          );
                          setPending(null);
                        })
                      }
                    >
                      确认导入
                    </button>
                    <button onClick={() => setPending(null)}>跳过</button>
                  </div>
                )}
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const n = structuredClone(project);
                      await persist(n, "导出完整备份");
                      download(
                        `${n.name}.talent-backup`,
                        JSON.stringify({
                          format: "talent-backup",
                          version: 1,
                          data: await seal(n, password),
                        }),
                      );
                    })
                  }
                >
                  导出加密完整备份
                </button>
                <button
                  onClick={() =>
                    download(
                      "校准后报告.html",
                      report(project),
                      "text/html;charset=utf-8",
                    )
                  }
                >
                  导出报告
                </button>
                <button
                  onClick={() =>
                    csv(
                      "人才明细.csv",
                      project.employees.map((e) => ({
                        ...e,
                        潜力: project.current[e.id]?.potential ?? "未知",
                        风险参考: project.current[e.id]?.risk ?? "未知",
                      })),
                    )
                  }
                >
                  导出 CSV
                </button>
              </div>
            </>
          )}
          {["评估人员", "被评估人员", "关键岗位管理"].includes(page) && (
            <MasterData
              key={localProjectId + page}
              project={project}
              kind={
                page === "评估人员"
                  ? "evaluators"
                  : page === "被评估人员"
                    ? "employees"
                    : "positions"
              }
              onSave={persist}
            />
          )}
          {["项目概览", "人才评估", "人才仪表盘"].includes(page) && (
            <>
              <div className="welcome">
                <div>
                  <h2>{project.organization || "开始本次人才盘点"}</h2>
                  <p>配置 → 导入 → 分发 → 回收 → 校准 → 发展行动</p>
                </div>
                <button className="primary" onClick={() => setPage("配置向导")}>
                  配置项目
                </button>
              </div>
              <div className="metric-grid">
                {[
                  ["被评估人总数", project.employees.length],
                  ["已回收评估", Object.keys(project.raw).length],
                  [
                    "待评估（未回收）",
                    project.employees.length - Object.keys(project.raw).length,
                  ],
                  ["评估人数量", project.evaluators.length],
                ].map(([label, n]) => (
                  <div className="metric" key={label}>
                    <span>{label}</span>
                    <strong>{n}</strong>
                  </div>
                ))}
              </div>
              {page === "人才仪表盘" ? (
                <div className="panel">
                  <h2>人才分布与部门对比</h2>
                  <MobilityDistribution p={project} />
                  <p>
                    统计采用当前校准结果；尚未回收的员工绩效使用导入值，潜力与风险显示未知。
                  </p>
                  {["绩效", "潜力", "风险参考"].map((label, i) => (
                    <section key={label}>
                      <h3>{label}</h3>
                      {[...levels, "未知"].map((level) => {
                        const count = project.employees.filter(
                          (e) =>
                            (i === 0
                              ? currentPerformance(project, e)
                              : i === 1
                                ? (project.current[e.id]?.potential ?? "未知")
                                : (project.current[e.id]?.risk ?? "未知")) ===
                            level,
                        ).length;
                        return (
                          <p key={level}>
                            {level}{" "}
                            <meter
                              value={count}
                              max={Math.max(project.employees.length, 1)}
                            />{" "}
                            {count} 人
                          </p>
                        );
                      })}
                    </section>
                  ))}
                  {[...new Set(project.employees.map((e) => e.department))].map(
                    (d) => (
                      <p key={d}>
                        {d}：
                        {
                          project.employees.filter((e) => e.department === d)
                            .length
                        }{" "}
                        人；高潜力{" "}
                        {
                          project.employees.filter(
                            (e) =>
                              e.department === d &&
                              project.current[e.id]?.potential === "高",
                          ).length
                        }{" "}
                        人；高风险{" "}
                        {
                          project.employees.filter(
                            (e) =>
                              e.department === d &&
                              project.current[e.id]?.risk === "高",
                          ).length
                        }{" "}
                        人
                      </p>
                    ),
                  )}
                </div>
              ) : (
                <>
                  <p>
                    离线项目无法获知评估人的实时草稿；这里只统计已回收结果。
                  </p>
                  <table>
                    <thead>
                      <tr>
                        {[
                          "评估人",
                          "部门",
                          "下属人数",
                          "已评估 / 已回收",
                          "完成比例",
                          "最近回收文件时间",
                        ].map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {project.evaluators.map((r) => {
                        const list = project.employees.filter(
                            (e) => e.evaluatorId === r.id,
                          ),
                          done = list.filter((e) => project.raw[e.id]).length;
                        return (
                          <tr key={r.id}>
                            <td>{r.name}</td>
                            <td>{r.department}</td>
                            <td>{list.length}</td>
                            <td>{done}</td>
                            <td>
                              <progress value={done} max={list.length || 1} />{" "}
                              {list.length
                                ? Math.round((done / list.length) * 100)
                                : 0}
                              %
                            </td>
                            <td>
                              {project.receipts[r.id]?.exportedAt ?? "尚未回收"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </>
              )}
            </>
          )}
          {page === "九宫格" && nine()}
          {page === "继任计划" && succession()}
          {page === "发展计划 / IDP" && idp(true)}
          {page === "校准会议" && (
            <>
              <div className="row">
                {[
                  "九宫格",
                  "继任计划",
                  "IDP",
                  "离职风险（参考）",
                  "跨团队意愿（参考）",
                ].map((t) => (
                  <button
                    className={tab === t ? "primary" : "ghost"}
                    key={t}
                    onClick={() => setTab(t)}
                  >
                    {t}
                  </button>
                ))}
                <button
                  className="primary"
                  onClick={() =>
                    download(
                      "校准后报告.html",
                      report(project),
                      "text/html;charset=utf-8",
                    )
                  }
                >
                  导出校准后报告
                </button>
              </div>
              {tab === "九宫格"
                ? nine()
                : tab === "继任计划"
                  ? succession()
                  : tab === "IDP"
                    ? idp(false)
                    : reference(tab === "离职风险（参考）")}
            </>
          )}
          {page === "盘点批次记录" && (
            <>
              <button
                className="primary"
                disabled={busy}
                onClick={() => {
                  const name = prompt(
                    "快照名称",
                    defaultBatchName(project.name),
                  );
                  if (name?.trim())
                    change(
                      (n) => n.batches.push(createBatch(n, name)),
                      "保存快照",
                    );
                }}
              >
                保存当前快照
              </button>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>批次名称</th>
                      <th>时间</th>
                      <th>盘点人数</th>
                      <th>高潜高绩</th>
                      <th>中潜高绩</th>
                      <th>高潜中绩</th>
                      <th>高风险</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {project.batches.map((b) => (
                      <tr key={b.id}>
                        <td>{b.name}</td>
                        <td>{new Date(b.at).toLocaleString()}</td>
                        <td>{b.summary?.total ?? "未记录"}</td>
                        <td>
                          {b.summary?.highPotentialHighPerformance ?? "未记录"}
                        </td>
                        <td>
                          {b.summary?.mediumPotentialHighPerformance ??
                            "未记录"}
                        </td>
                        <td>
                          {b.summary?.highPotentialMediumPerformance ??
                            "未记录"}
                        </td>
                        <td>{b.summary?.highRisk ?? "未记录"}</td>
                        <td>
                          <button
                            onClick={() => {
                              const url = URL.createObjectURL(
                                new Blob([b.html], {
                                  type: "text/html;charset=utf-8",
                                }),
                              );
                              window.open(url, "_blank", "noopener");
                              setTimeout(() => URL.revokeObjectURL(url), 60000);
                            }}
                          >
                            查看
                          </button>
                          <button
                            onClick={() => {
                              if (confirm("删除快照？"))
                                change((n) => {
                                  n.batches = n.batches.filter(
                                    (x) => x.id !== b.id,
                                  );
                                }, "删除快照");
                            }}
                          >
                            删除
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {page === "操作日志" && (
            <>
              <p>本地操作追溯，不是不可篡改的企业审计系统。</p>
              <table>
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>动作</th>
                    <th>详情</th>
                  </tr>
                </thead>
                <tbody>
                  {project.logs
                    .slice()
                    .reverse()
                    .map((l) => (
                      <tr key={l.id}>
                        <td>{l.at}</td>
                        <td>{l.action}</td>
                        <td>
                          <details>
                            <summary>展开</summary>
                            <pre>{l.detail}</pre>
                          </details>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
