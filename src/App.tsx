import { useEffect, useState } from "react";
import {
  audit,
  baseline,
  complete,
  displayName,
  emptyAssessment,
  mobilityLabels,
  newProject,
  type Project,
  type EvaluatorData,
  type Assessment,
  type Submission,
  type Level,
} from "./domain/model";
import {
  createKeys,
  decryptReturn,
  encryptReturn,
  randomSecret,
  seal,
  sign,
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
  parseCsv,
  templates,
  templatesFor,
} from "./file-format/files";
import { report } from "./reports/report";
import { ConfigurationWizard } from "./features/ConfigurationWizard";
import { validateConfiguration } from "./domain/configuration";
import { AssessmentForm } from "./features/AssessmentForm";
import { ProjectManager } from "./features/ProjectManager";
import {
  applyChange,
  currentPerformance,
  developmentReasons,
} from "./domain/selectors";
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
    [selected, setSelected] = useState(""),
    [a, setA] = useState<Assessment>(emptyAssessment()),
    [pending, setPending] = useState<Submission | null>(null),
    [template, setTemplate] = useState<string>(),
    [tab, setTab] = useState("九宫格");
  const sid = `evaluator:${bundle?.projectId}:${bundle?.bundleId}:${evaluatorId}`;
  useEffect(() => {
    vault
      .exists("owner")
      .then(setExists)
      .catch(() => setMessage("本地存储不可用"));
  }, []);
  useEffect(() => {
    if (p && localProjectId && p.firstWizardShown === false) {
      const shown = { ...p, firstWizardShown: true };
      setP(shown);
      void vault.saveProject(localProjectId, shown, password, true);
    }
  }, [p, localProjectId, password]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "操作失败");
    } finally {
      setBusy(false);
    }
  }
  async function persist(n: Project, action: string, detail = "主理人操作") {
    audit(n, action, detail);
    await vault.saveProject(localProjectId || n.id, n, password);
    setP(n);
    setMessage("已加密保存");
  }
  async function change(fn: (n: Project) => void, action: string) {
    if (p)
      await run(async () => {
        const n = applyChange(p, fn, action);
        await vault.saveProject(localProjectId || n.id, n, password);
        setP(n);
        setMessage("已加密保存");
      });
  }
  async function saveDraft() {
    if (ev && selected) {
      const n = { ...ev, drafts: { ...ev.drafts, [selected]: a } };
      await vault.save(sid, n, password);
      setEv(n);
      setMessage("草稿已加密保存");
    }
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
                      value={evaluatorId}
                      onChange={(e) => setEvaluatorId(e.target.value)}
                    >
                      {bundle.entries.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name}（{e.id}）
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
  if (ev) {
    const project = ev.project;
    return (
      <div className="app-shell">
        <aside className="sidebar">
          <h2>Talent Review</h2>
          {["人才评估", "我的团队汇总"].map((v) => (
            <button
              className="nav-parent"
              key={v}
              onClick={() =>
                run(async () => {
                  await saveDraft();
                  setPage(v);
                })
              }
            >
              {v}
            </button>
          ))}
          <button
            className="nav-parent"
            onClick={() =>
              run(async () => {
                await saveDraft();
                location.reload();
              })
            }
          >
            保存并锁定
          </button>
        </aside>
        <main className="main">
          <header className="topbar">
            <h1>{page}</h1>
            <span>{project.name}</span>
          </header>
          <section className="content">
            {notice}
            {page === "人才评估" ? (
              <>
                <label>
                  选择员工
                  <select
                    value={selected}
                    onChange={(e) => {
                      const id = e.target.value;
                      run(async () => {
                        await saveDraft();
                        setSelected(id);
                        setA(ev.drafts[id] ?? emptyAssessment());
                      });
                    }}
                  >
                    <option value="">请选择</option>
                    {project.employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {displayName(e)}
                      </option>
                    ))}
                  </select>
                </label>
                {selected && (
                  <>
                    <p>
                      绩效：
                      {
                        project.employees.find((e) => e.id === selected)
                          ?.performance
                      }
                      。填写后点击保存；切换员工或模块也会保存。
                    </p>
                    <AssessmentForm p={project} a={a} onChange={setA} />
                    <div className="row">
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => run(saveDraft)}
                      >
                        保存草稿
                      </button>
                      <button
                        disabled={!complete(project, a)}
                        onClick={() =>
                          csv(`${selected}.csv`, [
                            { 员工编号: selected, 评估: JSON.stringify(a) },
                          ])
                        }
                      >
                        导出个人 CSV
                      </button>
                      <button
                        disabled={!complete(project, a)}
                        onClick={() =>
                          download(
                            `${selected}.txt`,
                            JSON.stringify(a, null, 2),
                          )
                        }
                      >
                        导出个人 TXT
                      </button>
                    </div>
                  </>
                )}
              </>
            ) : (
              <>
                <h2>
                  完成{" "}
                  {
                    project.employees.filter((e) =>
                      complete(project, ev.drafts[e.id]),
                    ).length
                  }{" "}
                  / {project.employees.length}
                </h2>
                <button
                  className="primary"
                  disabled={
                    busy ||
                    !project.employees.length ||
                    !project.employees.every((e) =>
                      complete(project, ev.drafts[e.id]),
                    )
                  }
                  onClick={() =>
                    run(async () => {
                      const body = {
                        format: "talent-return" as const,
                        projectId: project.id,
                        bundleId: project.bundleId,
                        evaluatorId: ev.evaluatorId,
                        revision: ev.revision + 1,
                        exportId: crypto.randomUUID(),
                        exportedAt: new Date().toISOString(),
                        assessments: ev.drafts,
                      };
                      const s = {
                        ...body,
                        signature: await sign(JSON.stringify(body), ev.secret),
                      };
                      const data = await encryptReturn(
                        s,
                        project.keys.publicKey,
                      );
                      const n = { ...ev, revision: body.revision };
                      await vault.save(sid, n, password);
                      setEv(n);
                      download(
                        `${ev.evaluatorId}-v${n.revision}.talent-return`,
                        JSON.stringify(data),
                      );
                    })
                  }
                >
                  导出回收文件
                </button>
                <button
                  onClick={() =>
                    csv(
                      "团队汇总.csv",
                      project.employees.map((e) => ({
                        员工: displayName(e),
                        完成: complete(project, ev.drafts[e.id]) ? "是" : "否",
                        评估: JSON.stringify(ev.drafts[e.id] ?? {}),
                      })),
                    )
                  }
                >
                  导出团队 CSV
                </button>
                <table>
                  <thead>
                    <tr>
                      <th>员工</th>
                      <th>完成情况</th>
                    </tr>
                  </thead>
                  <tbody>
                    {project.employees.map((e) => (
                      <tr key={e.id}>
                        <td>{displayName(e)}</td>
                        <td>
                          {complete(project, ev.drafts[e.id])
                            ? "已完成"
                            : "待评估"}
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
  const project = p!;
  function adjust(
    id: string,
    patch: Partial<Project["current"][string]>,
    action: string,
  ) {
    return change((n) => {
      const before = structuredClone(n.current[id]);
      n.current[id] = { ...n.current[id], ...patch, dirty: true };
      audit(
        n,
        action,
        `${id}: ${JSON.stringify(before)} → ${JSON.stringify(n.current[id])}`,
      );
    }, action);
  }
  function nine() {
    return (
      <>
        <p>
          拖拽或使用卡片下拉框调整。金色边框表示 HR 修改。未知潜力不强制落位。
        </p>
        <div className="nine-grid">
          {[...levels].reverse().flatMap((potential) =>
            levels.map((performance) => (
              <div
                className="box"
                key={potential + performance}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const id = e.dataTransfer.getData("text/plain");
                  if (project.current[id])
                    adjust(id, { potential, performance }, "九宫格移动");
                }}
              >
                <h3>
                  {performance}绩效 × {potential}潜力
                </h3>
                {project.employees
                  .filter(
                    (e) =>
                      project.current[e.id]?.potential === potential &&
                      project.current[e.id]?.performance === performance,
                  )
                  .map((e) => (
                    <div
                      className={`talent-card ${project.current[e.id].dirty ? "changed" : ""}`}
                      draggable
                      onDragStart={(ev) =>
                        ev.dataTransfer.setData("text/plain", e.id)
                      }
                      key={e.id}
                    >
                      <strong>{displayName(e)}</strong>
                      <small>
                        原始：
                        {baseline(project, e, project.raw[e.id]).performance}
                        绩效 ×{" "}
                        {baseline(project, e, project.raw[e.id]).potential}潜力
                      </small>
                      <select
                        aria-label={`${e.name}九宫格`}
                        value={`${performance}|${potential}`}
                        onChange={(ev) => {
                          const [perf, pot] = ev.target.value.split(
                            "|",
                          ) as Level[];
                          adjust(
                            e.id,
                            { performance: perf, potential: pot },
                            "九宫格调整",
                          );
                        }}
                      >
                        {levels.flatMap((perf) =>
                          levels.map((pot) => (
                            <option key={perf + pot} value={`${perf}|${pot}`}>
                              {perf}绩效 × {pot}潜力
                            </option>
                          )),
                        )}
                      </select>
                    </div>
                  ))}
              </div>
            )),
          )}
        </div>
        <p>
          尚未落位：
          {
            project.employees.filter(
              (e) =>
                !project.current[e.id] ||
                project.current[e.id].potential === "未知",
            ).length
          }{" "}
          人
        </p>
        <button
          onClick={() => {
            if (confirm("重置九宫格为最新回收结果？"))
              change((n) => {
                n.employees.forEach((e) => {
                  if (n.raw[e.id]) {
                    const b = baseline(n, e, n.raw[e.id]);
                    n.current[e.id] = {
                      ...n.current[e.id],
                      performance: b.performance,
                      potential: b.potential,
                      dirty: true,
                    };
                  }
                });
              }, "重置九宫格");
          }}
        >
          重置九宫格
        </button>
        <button
          onClick={() =>
            change(
              (n) =>
                Object.values(n.current).forEach((c) => {
                  c.dirty = false;
                }),
              "确认清除修改标记",
            )
          }
        >
          确认并清除修改标记
        </button>
      </>
    );
  }
  function succession() {
    return (
      <>
        {project.positions.map((pos) => (
          <section className="panel" key={pos.id}>
            <h3>
              {pos.name} · {pos.department}
            </h3>
            <div className="succession-grid">
              {(["Ready Now", "1–3 Yrs", "3+ Yrs"] as const).map(
                (readiness) => (
                  <div
                    className="box"
                    key={readiness}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      try {
                        const { id, from } = JSON.parse(
                            e.dataTransfer.getData("text/plain"),
                          ),
                          c = project.current[id];
                        if (c)
                          adjust(
                            id,
                            {
                              assessment: {
                                ...c.assessment,
                                recommendations: [
                                  ...c.assessment.recommendations.filter(
                                    (r) =>
                                      r.positionId !== from &&
                                      r.positionId !== pos.id,
                                  ),
                                  { positionId: pos.id, readiness },
                                ],
                              },
                            },
                            "继任移动",
                          );
                      } catch {
                        setMessage("无法移动");
                      }
                    }}
                  >
                    <h4>{readiness}</h4>
                    {project.employees
                      .filter((e) =>
                        project.current[e.id]?.assessment.recommendations.some(
                          (r) =>
                            r.positionId === pos.id &&
                            r.readiness === readiness,
                        ),
                      )
                      .map((e) => (
                        <div
                          className={`talent-card ${project.current[e.id].dirty ? "changed" : ""}`}
                          draggable
                          onDragStart={(ev) =>
                            ev.dataTransfer.setData(
                              "text/plain",
                              JSON.stringify({ id: e.id, from: pos.id }),
                            )
                          }
                          key={e.id}
                        >
                          {displayName(e)}
                          <button
                            onClick={() => {
                              const c = project.current[e.id];
                              adjust(
                                e.id,
                                {
                                  assessment: {
                                    ...c.assessment,
                                    recommendations:
                                      c.assessment.recommendations.filter(
                                        (r) => r.positionId !== pos.id,
                                      ),
                                  },
                                },
                                "删除接班人",
                              );
                            }}
                          >
                            删除
                          </button>
                        </div>
                      ))}
                    <select
                      value=""
                      aria-label={`${pos.name}${readiness}添加接班人`}
                      onChange={(e) => {
                        const id = e.target.value,
                          c = project.current[id];
                        adjust(
                          id,
                          {
                            assessment: {
                              ...c.assessment,
                              recommendations: [
                                ...c.assessment.recommendations,
                                { positionId: pos.id, readiness },
                              ],
                            },
                          },
                          "添加接班人",
                        );
                      }}
                    >
                      <option value="">添加接班人</option>
                      {project.employees
                        .filter(
                          (e) =>
                            project.current[e.id] &&
                            !project.current[
                              e.id
                            ].assessment.recommendations.some(
                              (r) => r.positionId === pos.id,
                            ),
                        )
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {displayName(e)}
                          </option>
                        ))}
                    </select>
                  </div>
                ),
              )}
            </div>
          </section>
        ))}
        {!project.positions.length && <p>请先导入关键岗位。</p>}
      </>
    );
  }
  function idp(full: boolean) {
    return (
      <>
        {project.employees
          .filter(
            (e) =>
              project.current[e.id] &&
              (!full || developmentReasons(project, e.id).length > 0),
          )
          .map((e) => (
            <details className="panel" key={e.id}>
              <summary>{displayName(e)} · 展开编辑</summary>
              <p>
                当前落位：{currentPerformance(project, e)}绩效 ×{" "}
                {project.current[e.id].potential}潜力
                {full &&
                  `；纳入原因：${developmentReasons(project, e.id).join("、")}`}
              </p>
              <p>
                原始优势：{project.raw[e.id].strengths}
                <br />
                原始待提升：{project.raw[e.id].needs}
                <br />
                原始发展建议：{project.raw[e.id].advice}
              </p>
              <form
                onSubmit={(ev) => {
                  ev.preventDefault();
                  const f = new FormData(ev.currentTarget);
                  if (full)
                    change((n) => {
                      const before = n.plans[e.id];
                      n.plans[e.id] = {
                        goals: String(f.get("goals")),
                        actions: String(f.get("actions")),
                        mentor: String(f.get("mentor")),
                        measures: String(f.get("measures")),
                        notes: String(f.get("notes")),
                      };
                      audit(
                        n,
                        "发展计划字段修改",
                        `${e.id}: ${JSON.stringify(before)} → ${JSON.stringify(n.plans[e.id])}`,
                      );
                    }, "保存发展计划");
                  else {
                    const c = project.current[e.id];
                    adjust(
                      e.id,
                      {
                        assessment: {
                          ...c.assessment,
                          strengths: String(f.get("strengths")),
                          needs: String(f.get("needs")),
                          advice: String(f.get("advice")),
                        },
                      },
                      "发展建议校准",
                    );
                  }
                }}
              >
                {full
                  ? (
                      [
                        "goals",
                        "actions",
                        "mentor",
                        "measures",
                        "notes",
                      ] as const
                    ).map((k, i) => (
                      <label key={k}>
                        {
                          [
                            "发展目标",
                            "行动措施",
                            "导师 / 辅导人",
                            "成功衡量标准",
                            "备注",
                          ][i]
                        }
                        <textarea
                          name={k}
                          defaultValue={project.plans[e.id]?.[k] ?? ""}
                        />
                      </label>
                    ))
                  : (["strengths", "needs", "advice"] as const).map((k, i) => (
                      <label key={k}>
                        {["优势", "待提升", "发展建议"][i]}
                        <textarea
                          name={k}
                          defaultValue={project.current[e.id].assessment[k]}
                        />
                      </label>
                    ))}
                <button className="primary" disabled={busy}>
                  保存
                </button>
              </form>
            </details>
          ))}
        <p>
          {full
            ? "自动纳入高潜力人才及有接班准备度的员工。"
            : "仅校准评估人发展信息；发展目标等字段在发展行动中维护。"}
        </p>
      </>
    );
  }
  function reference(risk: boolean) {
    return (
      <>
        {!risk && (
          <div className="panel">
            <h3>跨团队意愿分布</h3>
            <p>每题以已回收人数为分母；不了解单独统计，不计入潜力或风险。</p>
            {(
              project.mobilityQuestions?.map((q) => q.text) ?? mobilityLabels
            ).map((text, i) => {
              const values = Object.values(project.current).map(
                (c) => c.assessment.mobility[i],
              );
              return (
                <p key={i}>
                  <strong>{text}：</strong>
                  {["愿意", "有条件", "不愿意", "不了解"]
                    .map((v) => {
                      const n = values.filter((x) => x === v).length;
                      return `${v} ${n} 人（${values.length ? ((n / values.length) * 100).toFixed(1) : "0"}%）`;
                    })
                    .join(" / ")}
                </p>
              );
            })}
          </div>
        )}
        <table>
          <thead>
            <tr>
              <th>员工</th>
              <th>原始值</th>
              <th>当前值</th>
              <th>来源</th>
            </tr>
          </thead>
          <tbody>
            {project.employees
              .filter((e) => project.current[e.id])
              .map((e) => (
                <tr key={e.id}>
                  <td>{displayName(e)}</td>
                  <td>
                    {risk
                      ? baseline(project, e, project.raw[e.id]).risk
                      : project.raw[e.id].mobility
                          .map(
                            (v, i) =>
                              `${project.mobilityQuestions?.[i]?.text ?? mobilityLabels[i]}：${v}${v === "有条件" ? `（${project.raw[e.id].mobilityConditions?.[i] ?? "未记录条件"}）` : ""}`,
                          )
                          .join(" / ")}
                  </td>
                  <td>
                    {risk ? (
                      <select
                        value={project.current[e.id].risk}
                        onChange={(ev) =>
                          adjust(
                            e.id,
                            { risk: ev.target.value as Level },
                            "风险校准",
                          )
                        }
                      >
                        {[...levels, "未知"].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    ) : (
                      project.current[e.id].assessment.mobility.map((v, i) => (
                        <label key={i}>
                          {project.mobilityQuestions?.[i]?.text ??
                            mobilityLabels[i]}
                          <select
                            aria-label={`${e.name}意愿${i}`}
                            key={i}
                            value={v}
                            onChange={(ev) => {
                              const c = project.current[e.id];
                              let condition =
                                c.assessment.mobilityConditions?.[i] ?? "";
                              if (
                                project.modelVersion === 2 &&
                                ev.target.value === "有条件"
                              ) {
                                const entered = prompt(
                                  "请填写该项意愿的条件说明",
                                  condition,
                                );
                                if (!entered?.trim()) {
                                  setMessage(
                                    "有条件必须填写条件说明，未保存本次修改",
                                  );
                                  return;
                                }
                                condition = entered.trim();
                              }
                              adjust(
                                e.id,
                                {
                                  assessment: {
                                    ...c.assessment,
                                    mobilityConditions:
                                      c.assessment.mobility.map((_, j) =>
                                        i === j
                                          ? condition
                                          : (c.assessment.mobilityConditions?.[
                                              j
                                            ] ?? ""),
                                      ),
                                    mobility: c.assessment.mobility.map(
                                      (x, j) => (j === i ? ev.target.value : x),
                                    ),
                                  },
                                },
                                "意愿校准",
                              );
                            }}
                          >
                            {["愿意", "不愿意", "有条件", "不了解"].map((x) => (
                              <option key={x}>{x}</option>
                            ))}
                          </select>
                          {v === "有条件" && (
                            <span>
                              条件：
                              {project.current[e.id].assessment
                                .mobilityConditions?.[i] ?? "未记录条件"}
                            </span>
                          )}
                        </label>
                      ))
                    )}
                  </td>
                  <td>
                    {JSON.stringify(
                      risk
                        ? project.current[e.id].risk
                        : project.current[e.id].assessment.mobility,
                    ) ===
                    JSON.stringify(
                      risk
                        ? baseline(project, e, project.raw[e.id]).risk
                        : project.raw[e.id].mobility,
                    )
                      ? "评估人"
                      : "HR 校准"}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </>
    );
  }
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
            setSelected("");
            setA(emptyAssessment());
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
                  先导入评估人员，再导入被评估人员及关键岗位。分发后冻结主数据。
                </p>
                {(["evaluators", "employees", "positions"] as const).map(
                  (kind, i) => (
                    <div className="panel" key={kind}>
                      <h3>{["评估人员", "被评估人员", "关键岗位"][i]}</h3>
                      <button
                        onClick={() => csv(`${kind}-模板.csv`, templatesFor(project)[kind])}
                      >
                        下载模板
                      </button>
                      <input
                        aria-label={`导入${kind}`}
                        type="file"
                        accept=".csv"
                        disabled={busy || !!project.bundleId}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f)
                            run(async () => {
                              const rows = await parseCsv(f, kind, project),
                                n = structuredClone(project);
                              if (kind === "evaluators") {
                                if (n.employees.length)
                                  throw Error("已有员工时不能整表替换评估人");
                                n.evaluators = rows.map((r) => ({
                                  ...r,
                                  password: randomSecret(),
                                })) as Project["evaluators"];
                              } else if (kind === "employees")
                                n.employees = rows as Project["employees"];
                              else n.positions = rows as Project["positions"];
                              await persist(
                                n,
                                "CSV 导入",
                                `${kind}: ${rows.length} 条`,
                              );
                            });
                        }}
                      />
                    </div>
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
                            n.raw[id] = value;
                            if (!n.current[id])
                              n.current[id] = baseline(
                                n,
                                n.employees.find((e) => e.id === id)!,
                                value,
                              );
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
            <>
              <h2>{page === "评估人员" ? `评估人员（${project.evaluatorRole || "直接上级"}）` : page === "被评估人员" ? `被评估人员（${project.employeeRole || "下属"}）` : page}</h2><p>请在“数据导入与导出”维护主数据。</p>
              <table>
                <thead>
                  <tr>
                    <th>编号</th>
                    <th>姓名 / 岗位</th>
                    <th>{project.organizationColumn || "部门"} / 职级 / 绩效</th>
                  </tr>
                </thead>
                <tbody>
                  {page === "评估人员"
                    ? project.evaluators.map((e) => (
                        <tr key={e.id}>
                          <td>{e.id}</td>
                          <td>{e.name}</td>
                          <td>{e.organizationValue || e.department || "未填写"} / {e.level || "未填写"} / {e.employeeCount ?? "未填写"}</td>
                        </tr>
                      ))
                    : page === "被评估人员"
                      ? project.employees.map((e) => (
                          <tr key={e.id}>
                            <td>{e.id}</td>
                            <td>{displayName(e)}</td>
                            <td>{e.organizationValue || e.department || "未填写"} / {e.level || "未填写"} / {e.performance}</td>
                          </tr>
                        ))
                      : project.positions.map((e) => (
                          <tr key={e.id}>
                            <td>{e.id}</td>
                            <td>{e.name}</td>
                            <td>{e.department}</td>
                          </tr>
                        ))}
                </tbody>
              </table>
            </>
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
                  "跨区意愿（参考）",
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
                onClick={() => {
                  const name = prompt("快照名称", project.name);
                  if (name)
                    change(
                      (n) =>
                        n.batches.push({
                          id: crypto.randomUUID(),
                          name,
                          at: new Date().toISOString(),
                          html: report(n),
                        }),
                      "保存快照",
                    );
                }}
              >
                保存当前快照
              </button>
              <table>
                <thead>
                  <tr>
                    <th>名称</th>
                    <th>时间</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {project.batches.map((b) => (
                    <tr key={b.id}>
                      <td>{b.name}</td>
                      <td>{b.at}</td>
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
