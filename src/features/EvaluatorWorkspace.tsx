import { useEffect, useRef, useState } from "react";
import {
  complete,
  displayName,
  emptyAssessment,
  type EvaluatorData,
  type Assessment,
} from "../domain/model";
import { orgValue, performanceResult } from "../domain/master-data";
import { savedAssessment, teamRows } from "../domain/evaluation";
import { AssessmentForm } from "./AssessmentForm";
import { csv, download } from "../file-format/files";
import { encryptReturn, sign } from "../crypto/vault";
import * as vault from "../storage/vault-store";
export function EvaluatorWorkspace({
  initial,
  password,
  storageId,
  name,
  onSwitch,
}: {
  initial: EvaluatorData;
  password: string;
  storageId: string;
  name: string;
  onSwitch: () => void;
}) {
  const [data, setData] = useState(initial),
    [selected, setSelected] = useState(""),
    [a, setA] = useState<Assessment>(emptyAssessment()),
    [page, setPage] = useState("人才评估"),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const lock = useRef(false),
    scroll = useRef<HTMLDivElement>(null);
  const p = data.project;
  useEffect(() => {
    scroll.current?.scrollTo(0, 0);
  }, [selected]);
  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "操作失败");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function save() {
    if (!selected) return data;
    const value = savedAssessment(p, a, data.drafts[selected]);
    const next = { ...data, drafts: { ...data.drafts, [selected]: value } };
    await vault.save(storageId, next, password);
    setData(next);
    setA(value);
    setMessage("已加密保存");
    return next;
  }
  async function personal(kind: "csv" | "txt") {
    const next = await save();
    const value = next.drafts[selected];
    if (!complete(p, value)) throw Error("请先完成评估");
    if (kind === "csv")
      csv(`${selected}.csv`, [
        { 员工编号: selected, 评估: JSON.stringify(value) },
      ]);
    else download(`${selected}.txt`, JSON.stringify(value, null, 2));
  }
  const employee = p.employees.find((e) => e.id === selected);
  const perf = employee ? performanceResult(p, employee) : null;
  const rows = teamRows(p, data.drafts);
  const done = p.employees.filter((e) => complete(p, data.drafts[e.id])).length;
  const badge = (v: string) =>
    v === "高风险" || v === "低绩效"
      ? "red"
      : v === "中风险" || v === "中绩效"
        ? "yellow"
        : v === "低风险" || v === "高绩效"
          ? "green"
          : "neutral";
  return (
    <div className="app-shell evaluator-shell">
      <aside className="sidebar">
        <h2>Talent Review</h2>
        {["人才评估", "我的团队汇总"].map((v) => (
          <button
            disabled={busy}
            className="nav-parent"
            key={v}
            onClick={() =>
              run(async () => {
                await save();
                setPage(v);
              })
            }
          >
            {v}
          </button>
        ))}
        <div className="evaluator-identity">
          <span>● 评估人：{name}</span>
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                await save();
                onSwitch();
              })
            }
          >
            切换
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <h1>{page}</h1>
          <span>{p.name}</span>
        </header>
        <section
          className={`content evaluator-content ${page === "人才评估" ? "evaluation-page" : ""}`}
        >
          <div className="evaluation-notice" role="status">
            {busy
              ? "正在保存…"
              : message ||
                "请在同一设备、同一浏览器完成评估。填写后保存，切换人员或模块也会保存。"}
          </div>
          {page === "人才评估" ? (
            <div className="evaluation-grid">
              <div className="employee-cards">
                <section className="panel">
                  <h2>选择被评估人</h2>
                  <select
                    aria-label="选择被评估人"
                    value={selected}
                    disabled={busy}
                    onChange={(e) => {
                      const id = e.target.value;
                      run(async () => {
                        const next = await save();
                        setSelected(id);
                        setA(next.drafts[id] ?? emptyAssessment());
                      });
                    }}
                  >
                    <option value="">请选择</option>
                    {p.employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {displayName(e)}
                      </option>
                    ))}
                  </select>
                </section>
                {employee && (
                  <section className="panel">
                    <h2>基本信息</h2>
                    <dl>
                      {Object.entries({
                        工号: employee.id,
                        姓名: employee.name,
                        岗位: employee.position,
                        [p.organizationColumn || "组织/团队归属"]:
                          orgValue(employee) || "未填写",
                        [p.levelColumn || "职级"]: employee.level || "未填写",
                        绩效分:
                          perf?.score === null ? "—" : perf?.score.toFixed(2),
                        绩效等级:
                          perf?.level === "未知"
                            ? "未知"
                            : `${perf?.level}绩效`,
                      }).map(([key, value]) => (
                        <div key={key}>
                          <dt>{key}</dt>
                          <dd>
                            {key === "绩效等级" ? (
                              <span
                                className={`data-badge ${badge(value ?? "")}`}
                              >
                                {value}
                              </span>
                            ) : (
                              value
                            )}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                )}
              </div>
              <div className="evaluation-body" ref={scroll}>
                {employee ? (
                  <fieldset disabled={busy}>
                    <AssessmentForm p={p} a={a} onChange={setA} />
                  </fieldset>
                ) : (
                  <section className="panel">请先选择被评估人。</section>
                )}
              </div>
              <div className="panel evaluation-actions">
                <button
                  className="primary"
                  disabled={busy || !selected}
                  onClick={() =>
                    run(async () => {
                      await save();
                    })
                  }
                >
                  保存
                </button>
                <button
                  disabled={busy || !selected || !complete(p, a)}
                  onClick={() => run(() => personal("csv"))}
                >
                  导出个人 CSV
                </button>
                <button
                  disabled={busy || !selected || !complete(p, a)}
                  onClick={() => run(() => personal("txt"))}
                >
                  导出个人 TXT
                </button>
              </div>
            </div>
          ) : (
            <section className="panel">
              <div className="team-heading">
                <h2>
                  团队评估汇总{p.employeeRole ? `（${p.employeeRole}）` : ""} -
                  完成{done}/{p.employees.length}
                </h2>
                <div className="row">
                  <button
                    className="primary"
                    disabled={
                      busy || !p.employees.length || done !== p.employees.length
                    }
                    onClick={() =>
                      run(async () => {
                        const next = await save();
                        if (
                          !p.employees.every((e) =>
                            complete(p, next.drafts[e.id]),
                          )
                        )
                          throw Error("请完成所有评估");
                        const body = {
                          format: "talent-return" as const,
                          projectId: p.id,
                          bundleId: p.bundleId,
                          evaluatorId: next.evaluatorId,
                          revision: next.revision + 1,
                          exportId: crypto.randomUUID(),
                          exportedAt: new Date().toISOString(),
                          assessments: next.drafts,
                        };
                        const submission = {
                          ...body,
                          signature: await sign(
                            JSON.stringify(body),
                            next.secret,
                          ),
                        };
                        const encrypted = await encryptReturn(
                          submission,
                          p.keys.publicKey,
                        );
                        const updated = { ...next, revision: body.revision };
                        await vault.save(storageId, updated, password);
                        setData(updated);
                        download(
                          `${next.evaluatorId}-v${body.revision}.talent-return`,
                          JSON.stringify(encrypted),
                        );
                      })
                    }
                  >
                    导出回收文件
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const next = await save();
                        csv("团队汇总.csv", teamRows(p, next.drafts));
                      })
                    }
                  >
                    导出团队CSV
                  </button>
                </div>
              </div>
              <div className="matrix-scroll">
                <table className="team-table">
                  <thead>
                    <tr>
                      {Object.keys(
                        rows[0] ?? {
                          姓名: "",
                          职位: "",
                          [p.organizationColumn || "组织/团队归属"]: "",
                          绩效等级: "",
                          潜力分: "",
                          离职风险: "",
                          接班岗位: "",
                          完成时间: "",
                        },
                      ).map((k) => (
                        <th key={k}>{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={p.employees[i].id}>
                        {Object.entries(r).map(([key, v]) => (
                          <td key={key}>
                            {key === "离职风险" || key === "绩效等级" ? (
                              <span className={`data-badge ${badge(v)}`}>
                                {v}
                              </span>
                            ) : (
                              v
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </section>
      </main>
    </div>
  );
}
