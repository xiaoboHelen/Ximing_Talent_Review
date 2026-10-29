import {
  currentDevelopment,
  planStatus,
  idpPeople,
  planFields,
  developmentPlanReport,
} from "../domain/development";
import { download } from "../file-format/files";
import { Fragment, useState, useRef } from "react";
import {
  audit,
  baseline,
  emptyAssessment,
  emptyPlan,
  type Project,
  type Level,
  type Readiness,
} from "../domain/model";
import {
  boxes,
  boxFor,
  markers,
  moveNine,
  recommendations,
  setRecommendations,
  resetCalibration,
  confirmCalibration,
  readiness,
  slotKey,
  mobilityQuestions,
  mobilityMapping,
} from "../domain/calibration";
import { developmentReasons } from "../domain/selectors";
import { questionResult } from "../domain/scoring";
import { orgValue } from "../domain/master-data";
import { dashboardGroups, dashboardInsights, type ChartMode } from "../domain/dashboard";
type Props = {
  p: Project;
  busy: boolean;
  change: (fn: (p: Project) => void, action: string) => Promise<void | Project>;
};
const org = (p: Project) => p.organizationColumn || "组织/团队归属";
function BoxBadge({ p, id }: { p: Project; id: string }) {
  const b = boxFor(p, id);
  return (
    <span
      className="data-badge box-badge"
      style={b ? { background: b.color, color: "white" } : {}}
    >
      {b?.name ?? "未落位"}
    </span>
  );
}
function Footer({
  p,
  busy,
  change,
  kind,
}: Props & { kind: "nine" | "succession" }) {
  return (
    <div className="row">
      <button
        disabled={busy}
        onClick={() => {
          if (
            confirm(
              `重置${kind === "nine" ? "九宫格" : "继任计划"}为最新回收结果？${kind === "succession" ? "未回收人员的手动推荐将不保留。" : ""}`,
            )
          )
            void change((n) => resetCalibration(n, kind), "重置校准");
        }}
      >
        重置{kind === "nine" ? "九宫格" : "继任计划"}
      </button>
      <button
        disabled={busy}
        onClick={() =>
          void change((n) => confirmCalibration(n, kind), "确认修改")
        }
      >
        确认并清除修改标记
      </button>
    </div>
  );
}
export function NineBox(props: Props) {
  const { p, busy, change } = props;
  const m = markers(p);
  const move = (id: string, perf: Level, pot: Level) => {
    if (
      !busy &&
      p.current[id] &&
      (p.current[id].performance !== perf || p.current[id].potential !== pot)
    )
      void change((n) => {
        moveNine(n, id, perf, pot);
      }, "九宫格移动");
  };
  return (
    <section>
      <p className="muted">
        拖动姓名调整落位；键盘聚焦姓名后使用方向键移动。金色边框表示待确认修改。
      </p>
      <div className="nine-scroll">
        <div className="nine-board">
          {["高", "中", "低"].map((v, i) => (
            <div className="axis-y" key={v} style={{ gridRow: i + 1 }}>
              {v}绩效
            </div>
          ))}
          {boxes.map((b) => {
            const employees = p.employees.filter(
              (e) => boxFor(p, e.id)?.id === b.id,
            );
            return (
              <section
                key={b.id}
                className="nine-cell"
                style={{
                  background: b.color,
                  gridRow: 3 - ["低", "中", "高"].indexOf(b.performance),
                  gridColumn: 2 + ["低", "中", "高"].indexOf(b.potential),
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) =>
                  move(
                    e.dataTransfer.getData("text/talent-employee"),
                    b.performance,
                    b.potential,
                  )
                }
              >
                <h3>
                  {b.id} {b.name}（{employees.length}人）
                </h3>
                <div className="nine-people">
                  {employees.map((e) => {
                    const raw = p.raw[e.id]
                      ? baseline(p, e, p.raw[e.id])
                      : undefined;
                    return (
                      <button
                        key={e.id}
                        disabled={busy}
                        className={`name-chip ${m.nine.includes(e.id) ? "changed" : ""}`}
                        draggable={!busy}
                        title={
                          m.nine.includes(e.id)
                            ? `原始：${raw?.performance ?? "未知"}绩效 × ${raw?.potential ?? "未知"}潜力`
                            : undefined
                        }
                        onDragStart={(event) =>
                          event.dataTransfer.setData(
                            "text/talent-employee",
                            e.id,
                          )
                        }
                        onKeyDown={(event) => {
                          const delta: Record<string, [number, number]> = {
                            ArrowUp: [1, 0],
                            ArrowDown: [-1, 0],
                            ArrowLeft: [0, -1],
                            ArrowRight: [0, 1],
                          };
                          if (!delta[event.key]) return;
                          event.preventDefault();
                          const ls: Level[] = ["低", "中", "高"];
                          const [a, c] = delta[event.key];
                          move(
                            e.id,
                            ls[
                              Math.max(
                                0,
                                Math.min(2, ls.indexOf(b.performance) + a),
                              )
                            ],
                            ls[
                              Math.max(
                                0,
                                Math.min(2, ls.indexOf(b.potential) + c),
                              )
                            ],
                          );
                        }}
                      >
                        {e.name}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {["低", "中", "高"].map((v, i) => (
            <div
              key={v}
              className="axis-x"
              style={{ gridRow: 4, gridColumn: i + 2 }}
            >
              {v}潜力
            </div>
          ))}
        </div>
      </div>
      <p>尚未落位：{p.employees.filter((e) => !boxFor(p, e.id)).length} 人</p>
      <Footer {...props} kind="nine" />
    </section>
  );
}
function SearchSuccessor({
  p,
  busy,
  change,
  positionId,
  tier,
}: Props & { positionId: string; tier: Readiness }) {
  const [query, setQuery] = useState(""),
    [open, setOpen] = useState(false);
  return (
    <div className="successor-search">
      <input
        aria-label={`${positionId} ${tier} 搜索添加`}
        placeholder="＋ 搜索添加"
        value={query}
        disabled={busy}
        onFocus={() => setOpen(true)}
        onChange={(e) => setQuery(e.target.value)}
      />
      {open && (
        <div className="successor-results">
          <button onClick={() => setOpen(false)}>关闭搜索</button>
          {p.employees
            .filter((e) =>
              [e.name, e.id, e.position, orgValue(e)]
                .join(" ")
                .toLowerCase()
                .includes(query.toLowerCase()),
            )
            .map((e) => {
              const existing = recommendations(p, e.id).find(
                (r) => r.positionId === positionId,
              );
              return (
                <button
                  key={e.id}
                  disabled={busy || !!existing}
                  onClick={async () => {
                    await change((n) => {
                      setRecommendations(n, e.id, [
                        ...recommendations(n, e.id),
                        { positionId, readiness: tier },
                      ]);
                    }, "添加接班人");
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  {e.name}（{e.id}） · {e.position} · {orgValue(e) || "未填写"}
                  {existing
                    ? ` · 已在 ${existing.readiness}`
                    : !p.raw[e.id]
                      ? " · 未回收"
                      : ""}
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}
export function Succession(props: Props) {
  const { p, busy, change } = props,
    m = markers(p);
  return (
    <section>
      <div className="succession-map">
        {p.positions.map((pos) => (
          <section key={pos.id} className="position-column">
            <header>
              <strong>{pos.name}</strong>
              <small>
                现任：{pos.incumbent || "未填写"} ·{" "}
                {pos.organizationValue || "未填写"}
              </small>
            </header>
            {readiness.map((tier, i) => {
              const key = slotKey(pos.id, tier);
              return (
                <section
                  className={`readiness-card ${m.slots.includes(key) ? "changed" : ""}`}
                  key={tier}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    if (busy) return;
                    try {
                      const { id, from } = JSON.parse(
                        e.dataTransfer.getData("application/talent-successor"),
                      );
                      if (
                        !p.employees.some((e) => e.id === id) ||
                        !recommendations(p, id).some(
                          (r) => r.positionId === from,
                        )
                      )
                        return;
                      const old = recommendations(p, id);
                      if (
                        from === pos.id &&
                        old.some(
                          (r) =>
                            r.positionId === pos.id && r.readiness === tier,
                        )
                      )
                        return;
                      const next = [
                        ...old.filter(
                          (r) =>
                            r.positionId !== from && r.positionId !== pos.id,
                        ),
                        { positionId: pos.id, readiness: tier },
                      ];
                      if (JSON.stringify(old) !== JSON.stringify(next))
                        void change((n) => {
                          setRecommendations(n, id, next);
                        }, "继任移动");
                    } catch {
                      /* Ignore unrelated drag payloads. */
                    }
                  }}
                >
                  <h4>{["Ready Now", "1–3 年", "3 年以上"][i]}</h4>
                  {p.employees
                    .filter((e) =>
                      recommendations(p, e.id).some(
                        (r) => r.positionId === pos.id && r.readiness === tier,
                      ),
                    )
                    .map((e) => (
                      <span
                        key={e.id}
                        className={`successor-chip ${m.succession.includes(e.id) ? "changed" : ""}`}
                        draggable={!busy}
                        onDragStart={(event) =>
                          event.dataTransfer.setData(
                            "application/talent-successor",
                            JSON.stringify({ id: e.id, from: pos.id }),
                          )
                        }
                      >
                        {e.name}
                        <button
                          aria-label={`删除${pos.name}接班人${e.name}`}
                          disabled={busy}
                          onClick={() =>
                            void change((n) => {
                              setRecommendations(
                                n,
                                e.id,
                                recommendations(n, e.id).filter(
                                  (r) => r.positionId !== pos.id,
                                ),
                              );
                            }, "删除接班人")
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  {m.removed[key]?.length > 0 && (
                    <small className="muted">
                      已移出：
                      {m.removed[key]
                        .filter(
                          (id) =>
                            !recommendations(p, id).some(
                              (r) => slotKey(r.positionId, r.readiness) === key,
                            ),
                        )
                        .map(
                          (id) =>
                            p.employees.find((e) => e.id === id)?.name ?? id,
                        )
                        .join("、")}
                    </small>
                  )}
                  <SearchSuccessor {...props} positionId={pos.id} tier={tier} />
                </section>
              );
            })}
          </section>
        ))}
      </div>
      {!p.positions.length && <p>请先导入关键岗位。</p>}
      <Footer {...props} kind="succession" />
    </section>
  );
}
function Excerpt({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="excerpt"
        title={text || "未回收"}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
      >
        {text || "未回收"}
      </button>
      {open && <div className="excerpt-full">{text || "未回收"}</div>}
    </>
  );
}
export function Development({ full, ...props }: Props & { full: boolean }) {
  const { p, busy, change } = props;
  const [expanded, setExpanded] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const latest = useRef(p);
  latest.current = p;
  const people = idpPeople(p);
  async function save() {
    if (!expanded || !form.current) return;
    if (!form.current.reportValidity()) throw Error("请检查填写内容");
    const values = new FormData(form.current);
    let result: void | Project;
    result = await change((n) => {
      const before = {
        development: currentDevelopment(n, expanded),
        plan: n.plans[expanded],
      };
      const next = Object.fromEntries(
        planFields.map((k) => [k, String(values.get(k) ?? "")]),
      );
      if (n.current[expanded])
        for (const k of ["strengths", "needs", "advice"] as const)
          n.current[expanded].assessment[k] = next[k];
      n.plans[expanded] = {
        goals: next.goals,
        actions: next.actions,
        mentor: next.mentor,
        measures: next.measures,
        notes: next.notes,
      };
      audit(
        n,
        "发展信息与计划校准",
        `${expanded}: ${JSON.stringify(before)} → ${JSON.stringify(next)}`,
      );
    }, "保存发展计划");
    if (!result) throw Error("未能保存发展计划");
    return result;
  }
  async function perform(exporting = false) {
    if (working || busy) return;
    setWorking(true);
    setError("");
    try {
      const next = await save();
      if (exporting)
        download(
          `${p.name}-发展计划.html`,
          developmentPlanReport(next ?? latest.current),
          "text/html;charset=utf-8",
        );
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
    } finally {
      setWorking(false);
    }
  }
  return (
    <section>
      <div className="master-heading">
        <div>
          <h2>潜力人才发展计划（IDP）</h2>
          <p className="muted">
            汇总范围：卓越领导者、专业骨干者、绩效引领者，以及有接班岗位及准备度的员工。
          </p>
        </div>
        <div className="row">
          <span className="muted">共 {people.length} 人</span>
          {full && (
            <button
              className="primary"
              disabled={busy || working || !people.length}
              onClick={() => perform(true)}
            >
              导出发展计划
            </button>
          )}
        </div>
      </div>
      {error && (
        <div role="alert" className="notice">
          {error}
        </div>
      )}
      <div className="table-scroll">
        <table className={`idp-table ${full ? "idp-manage" : ""}`}>
          <thead>
            <tr>
              {[
                "姓名",
                "九宫格落位",
                "潜力分",
                "发展建议摘要",
                "优势／待提升摘要",
                ...(full ? ["计划状态", "操作"] : []),
              ].map((v) => (
                <th key={v}>{v}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map((e) => {
              const d = full ? currentDevelopment(p, e.id) : p.raw[e.id];
              const mean = questionResult(
                p.potential,
                p.raw[e.id]?.answers ?? {},
                p.potentialThresholds,
                p.modelVersion === 2,
              ).mean;
              const status = planStatus(p, e.id);
              return (
                <Fragment key={e.id}>
                  <tr>
                    <td>
                      {e.name}
                      {full && (
                        <small className="muted idp-position">
                          {e.position}
                        </small>
                      )}
                    </td>
                    <td>
                      <BoxBadge p={p} id={e.id} />
                    </td>
                    <td>{mean === null ? "未回收／未知" : mean.toFixed(2)}</td>
                    <td>
                      <Excerpt text={d?.advice ?? ""} />
                    </td>
                    <td>
                      <Excerpt
                        text={
                          d ? `优势：${d.strengths}；待提升：${d.needs}` : ""
                        }
                      />
                    </td>
                    {full && (
                      <>
                        <td>
                          <span
                            className={`data-badge ${status === "已填写" ? "green" : status === "待完善" ? "yellow" : "neutral"}`}
                          >
                            {status}
                          </span>
                        </td>
                        <td>
                          <button
                            disabled={busy || working}
                            aria-label={`${e.name}展开编辑`}
                            onClick={() =>
                              setExpanded(expanded === e.id ? "" : e.id)
                            }
                          >
                            {expanded === e.id ? "收起" : "展开编辑"}
                          </button>
                        </td>
                      </>
                    )}
                  </tr>
                  {full && expanded === e.id && (
                    <tr>
                      <td colSpan={7}>
                        <form
                          className="idp-editor"
                          ref={form}
                          key={JSON.stringify([e.id, d, p.plans[e.id]])}
                          onSubmit={(event) => {
                            event.preventDefault();
                            void perform();
                          }}
                        >
                          <fieldset disabled={busy || working}>
                            <div className="idp-editor-grid">
                              {planFields.map((k, i) => (
                                <label
                                  key={k}
                                  className={`idp-field field-${k}`}
                                >
                                  <span
                                    className={
                                      k === "strengths"
                                        ? "strength-title"
                                        : k === "needs"
                                          ? "needs-title"
                                          : ""
                                    }
                                  >
                                    {i < 2 ? (
                                      ""
                                    ) : (
                                      <span aria-hidden="true">
                                        {
                                          [
                                            "",
                                            "",
                                            "✦",
                                            "◎",
                                            "▦",
                                            "♟",
                                            "✓",
                                            "✎",
                                          ][i]
                                        }{" "}
                                      </span>
                                    )}
                                    {
                                      [
                                        "优势",
                                        "待提升",
                                        "发展建议",
                                        "发展目标（6-12个月）",
                                        "具体行动措施与时间节点",
                                        "导师 / 辅导人",
                                        "成功衡量标准",
                                        "备注",
                                      ][i]
                                    }
                                  </span>
                                  <textarea
                                    name={k}
                                    disabled={i < 3 && !p.raw[e.id]}
                                    defaultValue={
                                      currentDevelopment(p, e.id)[k]
                                    }
                                    placeholder={
                                      [
                                        "未回收",
                                        "未回收",
                                        "未回收",
                                        "如：提升跨部门项目管理能力，为接任目标岗位做好准备",
                                        "Q1：参加相关培训\nQ2：主导一次跨团队项目\nQ3：接受阶段复盘",
                                        "指定导师或辅导人",
                                        "如：完成项目目标、通过阶段评审、获得相关岗位认证",
                                        "补充特殊支持、调动限制或其他说明",
                                      ][i]
                                    }
                                  />
                                </label>
                              ))}
                            </div>
                            {!p.raw[e.id] && (
                              <p className="muted">
                                尚未回收评估，可先维护发展计划；回收后可校准发展信息。
                              </p>
                            )}
                            <button className="primary">保存</button>
                          </fieldset>
                        </form>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
export function RiskList({ p, busy, change }: Props) {
  const [filters, setFilters] = useState<Level[]>(["高", "中"]);
  const unknown = p.employees.filter(
    (e) => !p.raw[e.id] || !p.current[e.id] || p.current[e.id].risk === "未知",
  );
  const renderRows = (people: Project["employees"]) => (
    <table>
      <thead>
        <tr>
          {[
            "姓名",
            "岗位",
            org(p),
            "风险分",
            "风险等级",
            "等级校准",
            "来源",
          ].map((t) => (
            <th key={t}>{t}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {people.map((e) => {
          const c = p.current[e.id],
            raw = p.raw[e.id],
            r = questionResult(
              p.risk,
              raw?.answers ?? {},
              p.riskThresholds,
              p.modelVersion === 2,
            );
          return (
            <tr key={e.id}>
              <td>{e.name}</td>
              <td>{e.position}</td>
              <td>{orgValue(e) || "未填写"}</td>
              <td>{r.mean?.toFixed(2) ?? "—"}</td>
              <td>
                <span
                  className={`data-badge ${c?.risk === "高" ? "red" : c?.risk === "中" ? "yellow" : c?.risk === "低" ? "green" : "neutral"}`}
                >
                  {raw && c
                    ? c.risk === "未知"
                      ? "未知"
                      : `${c.risk}风险`
                    : "未回收"}
                </span>
              </td>
              <td>
                <select
                  aria-label={`${e.name}等级校准`}
                  disabled={busy || !raw || !c}
                  value={c?.risk ?? "未知"}
                  onChange={(event) => {
                    const value = event.target.value as Level;
                    if (value === c?.risk) return;
                    void change((n) => {
                      const before = n.current[e.id].risk;
                      n.current[e.id].risk = value;
                      audit(n, "风险等级校准", `${e.id}: ${before} → ${value}`);
                    }, "风险等级校准");
                  }}
                >
                  {["高", "中", "低", "未知"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </td>
              <td>
                {!raw ? "未回收" : c?.risk === r.level ? "评估人" : "HR 校准"}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
  const people = p.employees.filter(
    (e) => p.raw[e.id] && filters.includes(p.current[e.id]?.risk),
  );
  return (
    <section>
      <div className="master-heading">
        <h2>离职风险清单</h2>
        <div className="risk-filters">
          {(["高", "中", "低"] as Level[]).map((v) => (
            <label key={v}>
              <input
                type="checkbox"
                checked={filters.includes(v)}
                onChange={() =>
                  setFilters(
                    filters.includes(v)
                      ? filters.filter((x) => x !== v)
                      : [...filters, v],
                  )
                }
              />
              {v}风险
            </label>
          ))}
          <span className="muted">共 {people.length} 人</span>
        </div>
      </div>
      <div className="table-scroll">{renderRows(people)}</div>
      <details>
        <summary>未回收或未知等级：{unknown.length} 人</summary>
        <div className="table-scroll">{renderRows(unknown)}</div>
      </details>
    </section>
  );
}
const wishes = ["愿意", "有条件", "不愿意", "不了解"];
export function MobilityList({ p, busy, change }: Props) {
  const [query, setQuery] = useState("");
  const qs = mobilityQuestions(p),
    mapping = mobilityMapping(p);
  const edit = (id: string, i: number) => {
    const c = p.current[id],
      raw = p.raw[id],
      value = c?.assessment.mobility[i];
    if (!raw || !c) return <span className="muted">未回收</span>;
    return (
      <>
        <select
          className={`wish wish-${wishes.indexOf(value)}`}
          aria-label={`${p.employees.find((e) => e.id === id)?.name} ${qs[i].text}`}
          disabled={busy}
          value={value ?? ""}
          onChange={(event) => {
            const v = event.target.value;
            if (v === value) return;
            let condition = c.assessment.mobilityConditions?.[i] ?? "";
            if (v === "有条件") {
              const text = prompt("请填写条件说明", condition);
              if (!text?.trim()) return;
              condition = text.trim();
            }
            void change((n) => {
              const a = n.current[id].assessment,
                before = structuredClone(a);
              a.mobility[i] = v;
              (a.mobilityConditions ??= [])[i] = condition;
              audit(
                n,
                "意愿校准",
                `${id} ${qs[i].text}: ${JSON.stringify(before.mobility)} → ${JSON.stringify(a.mobility)}；条件：${condition}`,
              );
            }, "意愿校准");
          }}
        >
          <option value="" disabled>
            未回答
          </option>
          {wishes.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        {value !== raw.mobility[i] && (
          <small className="muted">原{raw.mobility[i] || "未回答"}</small>
        )}
        {value === "有条件" && (
          <small
            className="condition-text"
            title={c.assessment.mobilityConditions?.[i]}
          >
            条件：{c.assessment.mobilityConditions?.[i] || "未记录"}
          </small>
        )}
      </>
    );
  };
  const people = p.employees.filter((e) =>
    [
      e.name,
      e.position,
      orgValue(e),
      boxFor(p, e.id)?.name,
      ...(p.current[e.id]?.assessment.mobility ?? []),
      ...(p.current[e.id]?.assessment.mobilityConditions ?? []),
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <section>
      <h2>跨团队意愿清单</h2>
      <details>
        <summary>列对应题目</summary>
        <div className="row">
          {["跨区域", "跨职能", "PM线"].map((title, i) => (
            <label key={title}>
              {title}
              <select
                disabled={busy}
                value={qs.some((q) => q.id === mapping[i]) ? mapping[i] : ""}
                onChange={(event) => {
                  const next = [...mapping];
                  next[i] = event.target.value;
                  void change((n) => {
                    const before = mobilityMapping(n);
                    n.mobilityColumns = next;
                    audit(
                      n,
                      "意愿列映射修改",
                      `${JSON.stringify(before)} → ${JSON.stringify(next)}`,
                    );
                  }, "意愿列映射修改");
                }}
              >
                <option value="">未配置</option>
                {qs.map((q) => (
                  <option
                    key={q.id}
                    value={q.id}
                    disabled={mapping.some((id, j) => j !== i && id === q.id)}
                  >
                    {q.text}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </details>
      <div className="master-search">
        <input
          aria-label="搜索跨团队意愿"
          placeholder="搜索姓名、岗位、组织、意愿、落位…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <span>
          {query
            ? `当前 ${people.length} 人，共 ${p.employees.length} 人`
            : `共 ${p.employees.length} 人`}
        </span>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {[
                "姓名",
                "岗位",
                org(p),
                "跨区域",
                "跨职能",
                "PM线",
                "九宫格落位",
              ].map((v) => (
                <th key={v}>{v}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map((e) => (
              <Fragment key={e.id}>
                <tr>
                  <td>{e.name}</td>
                  <td>{e.position}</td>
                  <td>{orgValue(e) || "未填写"}</td>
                  {mapping.map((id, i) => {
                    const index = qs.findIndex((q) => q.id === id);
                    return (
                      <td key={i}>
                        {index < 0 ? "未配置" : edit(e.id, index)}
                      </td>
                    );
                  })}
                  <td>
                    <BoxBadge p={p} id={e.id} />
                  </td>
                </tr>
                <tr>
                  <td colSpan={7}>
                    <details>
                      <summary>{e.name}：其他意愿题及条件说明</summary>
                      {qs.map((q, i) =>
                        !mapping.includes(q.id) ? (
                          <div key={q.id} className="mobility-detail">
                            <strong>{q.text}</strong>
                            {edit(e.id, i)}
                          </div>
                        ) : null,
                      )}
                    </details>
                  </td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
export function DashboardDistribution({ p, onChange }: { p: Project; onChange?: (p: Project) => void }) {
  const prefs = p.dashboardPreferences || { potential: "percent" as ChartMode, risk: "percent" as ChartMode };
  const render = (kind: "nine"|"risk", mode: ChartMode) => dashboardGroups(p, kind).map((g,i) => {
    const max = Math.max(...dashboardGroups(p,kind).map(x=>x.total),1);
    const body = mode === "pie" ? <div className="dashboard-pie" style={{background:`conic-gradient(${g.items.map((x,j)=>`${x.color} ${g.total?g.items.slice(0,j).reduce((a,y)=>a+y.count,0)/g.total*100:0}% ${g.total?g.items.slice(0,j+1).reduce((a,y)=>a+y.count,0)/g.total*100:0}%`).join(",")})`}} /> : <div className="dashboard-bar">{g.items.map(x=><span key={x.key} title={`${x.label}：${x.count}人`} style={{background:x.color,width:`${(mode === "count" ? x.count/max : (g.total?x.count/g.total:0))*100}%`}} />)}</div>;
    return <div className={`dashboard-group ${i===0?"overall":""}`} key={g.name}><h4>{g.name}（共{g.total}人）</h4>{body}<div className="dashboard-legend">{g.items.map(x=><span key={x.key}><i style={{background:x.color}} />{x.label}（{x.count}人）</span>)}</div></div>;
  });
  const selector=(kind:"nine"|"risk")=><select aria-label={kind === "nine" ? "九宫格图表方案" : "风险图表方案"} value={prefs[kind === "nine" ? "potential" : "risk"]} onChange={e=>onChange?.({...p,dashboardPreferences:{...prefs,[kind === "nine" ? "potential" : "risk"]:e.target.value as ChartMode}})}><option value="percent">百分比条</option><option value="count">人数条</option><option value="pie">饼图</option></select>;
  const insight=dashboardInsights(p);
  return (
    <section className="dashboard-distribution">
      <div className="dashboard-section"><div className="dashboard-title"><h3>九宫格分布</h3>{selector("nine")}</div><div className="dashboard-groups">{render("nine",prefs.potential)}</div></div>
      <div className="dashboard-insight"><h3>人才关键洞察</h3><p>{insight.insight}</p></div>
      <div className="dashboard-density"><h3>人才密度分析</h3><p>{insight.density}</p></div>
      <div className="dashboard-section"><div className="dashboard-title"><h3>离职风险分布</h3>{selector("risk")}</div><div className="dashboard-groups">{render("risk",prefs.risk)}</div></div>
    </section>
  );
}
export function MobilityDistribution({ p }: { p: Project }) {
  return <section className="panel"><h3>跨团队意愿分布</h3><p className="muted">采用当前校准结果；每题以有效回答人数为分母，“不了解”单列。</p>{mobilityQuestions(p).map((q,i)=>{const values=p.employees.filter(e=>p.raw[e.id]).map(e=>p.current[e.id]?.assessment.mobility[i]).filter(v=>wishes.includes(v));return <p key={q.id}><strong>{q.text}：</strong>{wishes.map(v=>{const n=values.filter(x=>x===v).length;return `${v} ${n} 人（${values.length?((100*n)/values.length).toFixed(1):"0.0"}%）`;}).join(" / ")}；缺失或未回收 {p.employees.length-values.length} 人</p>;})}</section>;
}
