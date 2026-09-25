import { useEffect, useRef, useState } from "react";
import { labels, type Project, type Question } from "../domain/model";
import { validateConfiguration } from "../domain/configuration";

export function ConfigurationWizard({
  project,
  busy,
  onSave,
}: {
  project: Project;
  busy: boolean;
  onSave: (p: Project) => Promise<void>;
}) {
  const [draft, setDraft] = useState(() => structuredClone(project));
  const [step, setStep] = useState(0);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const frozen = !!project.bundleId;
  const modal = project.modelVersion === 2 && project.firstWizardShown === false;
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (modal) dialog.current?.focus();
  }, [modal]);
  const patch = (v: Partial<Project>) => setDraft((p) => ({ ...p, ...v }));
  const rules = draft.performanceRules;
  const rule = (v: Partial<NonNullable<Project["performanceRules"]>>) =>
    rules && patch({ performanceRules: { ...rules, ...v } });
  async function save(finish: boolean) {
    setMessage("");
    setSaving(true);
    try {
      const next = structuredClone(draft);
      if (finish) {
        validateConfiguration(next);
        next.configurationComplete = true;
      } else if (next.modelVersion === 2 && !frozen)
        next.configurationComplete = false;
      next.firstWizardShown = true;
      if (next.modelVersion === 2 && next.performanceRules)
        next.performanceMap = Object.fromEntries(
          next.performanceRules.gradeMap.map((g) => [
            g.grade,
            g.score >= next.performanceRules!.highBoundary
              ? "高"
              : g.score >= next.performanceRules!.mediumBoundary
                ? "中"
                : "低",
          ]),
        );
      await onSave(next);
      setDraft(next);
      setMessage(finish ? "配置已完成" : "草稿已加密保存");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }
  function questions(kind: "potential" | "risk", dimension?: string) {
    const update = (id: string, v: Partial<Question>) =>
      patch({
        [kind]: draft[kind].map((q) => (q.id === id ? { ...q, ...v } : q)),
      });
    return (
      <div>
        {draft[kind]
          .filter((q) => !dimension || q.dimension === dimension)
          .map((q, i) => (
            <div className="wizard-question" key={q.id}>
              <label>
                题目 {i + 1}
                <textarea
                  value={q.text}
                  onChange={(e) => update(q.id, { text: e.target.value })}
                />
              </label>
              <button className="icon-delete" aria-label="删除题目" type="button" onClick={() => patch({ [kind]: draft[kind].filter((x) => x.id !== q.id) })}>×</button>
            </div>
          ))}
        <button
          type="button"
          onClick={() =>
            patch({
              [kind]: [
                ...draft[kind],
                {
                  id: crypto.randomUUID(),
                  text: "",
                  ...(dimension ? { dimension } : {}),
                },
              ],
            })
          }
        >
          添加题目
        </button>
      </div>
    );
  }
  const body = (
    <div className="panel wizard-panel">
      <h2>{modal ? "首次配置向导" : "配置向导"}</h2>
      <div role="tablist" className="row">
        {["基本信息", "绩效规则", "题库设置"].map((s, i) => (
          <button
            type="button"
            role="tab"
            aria-selected={step === i}
            className={step === i ? "primary" : ""}
            key={s}
            onClick={() => setStep(i)}
          >
            {s}
          </button>
        ))}
      </div>
      {frozen && <p>本项目已分发，评估模型和题库已冻结；基本信息仍可更新。</p>}
      {draft.modelVersion !== 2 && (
        <p>
          此项目使用旧版评分模型，保留原有题目和计算口径。新项目使用新版五维度模型。
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <fieldset disabled={busy || saving}>
        {step === 0 && (
          <div className="form-grid">
            {(
                [
                ["name", "项目名称"],
                ["organization", "组织/团队名称"],
                ["period", "盘点周期"],
                ["departmentScope", "部门归属"],
                ["evaluatorLevel", "评估人层级"],
                ["employeeLevel", "被评估人层级"],
              ] as const
            ).map(([k, l]) => (
              <label key={k}>
                {l}
                <input
                  value={draft[k] ?? ""}
                  onChange={(e) => patch({ [k]: e.target.value })}
                />
              </label>
            ))}
            {([['organizationColumn','组织/团队归属列名'],['evaluatorRole','评估人角色'],['employeeRole','被评估人角色'],['evaluatorLevelColumn','评估人职级列名'],['employeeLevelColumn','被评估人职级列名']] as const).map(([k,l])=><label key={k}>{l}<input value={(draft as any)[k]??''} onChange={e=>patch({[k]:e.target.value})}/></label>)}
            <div><strong>可选职级列表</strong>{(draft.levels??[]).map((v,i)=><div className="row" key={i}><input value={v} onChange={e=>patch({levels:(draft.levels??[]).map((x,j)=>i===j?e.target.value:x)})}/><button className="icon-delete" type="button" onClick={()=>patch({levels:(draft.levels??[]).filter((_,j)=>j!==i)})}>×</button></div>)}<button type="button" onClick={()=>patch({levels:[...(draft.levels??[]),'']})}>添加职级</button></div>
          </div>
        )}
        <fieldset disabled={frozen}>
          {step === 1 && (
            <div>
              <h3>等级与分数映射</h3>
              {rules && draft.modelVersion === 2 ? (
                <>
                  {rules.gradeMap.map((g, i) => (
                    <div className="row" key={i}>
                      <label>
                        绩效等级
                        <input
                          value={g.grade}
                          onChange={(e) =>
                            rule({
                              gradeMap: rules.gradeMap.map((x, j) =>
                                i === j ? { ...x, grade: e.target.value } : x,
                              ),
                            })
                          }
                        />
                      </label>
                      <label>
                        对应分数
                        <input
                          type="number"
                          step="0.1"
                          value={g.score}
                          onChange={(e) =>
                            rule({
                              gradeMap: rules.gradeMap.map((x, j) =>
                                i === j
                                  ? { ...x, score: Number(e.target.value) }
                                  : x,
                              ),
                            })
                          }
                        />
                      </label>
                      <button
                        onClick={() =>
                          rule({
                            gradeMap: rules.gradeMap.filter((_, j) => i !== j),
                          })
                        }
                      >
                        删除等级
                      </button>
                    </div>
                  ))}
                  <button
                    onClick={() =>
                      rule({
                        gradeMap: [
                          ...rules.gradeMap,
                          { grade: "", score: 0, label: "" },
                        ],
                      })
                    }
                  >
                    添加等级
                  </button>
                  <h3>三年绩效权重</h3>
                  <p>
                    最近一年对应 CSV 的 performance；另两年为可选列
                    performancePrevious、performanceEarlier。缺失年份按剩余有效权重折算。
                  </p>
                  <div className="row">
                    {["最近一年", "前一年", "前两年"].map((l, i) => (
                      <label key={l}>
                        {l}（%）
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={Math.round(rules.yearWeights[i] * 10000) / 100}
                          onChange={(e) =>
                            rule({
                              yearWeights: rules.yearWeights.map((w, j) =>
                                i === j ? Number(e.target.value) / 100 : w,
                              ) as [number, number, number],
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <div className="row">
                    <label>
                      高绩效分界（含）
                      <input
                        type="number"
                        step="0.1"
                        value={rules.highBoundary}
                        onChange={(e) =>
                          rule({ highBoundary: Number(e.target.value) })
                        }
                      />
                    </label>
                    <label>
                      中绩效分界（含）
                      <input
                        type="number"
                        step="0.1"
                        value={rules.mediumBoundary}
                        onChange={(e) =>
                          rule({ mediumBoundary: Number(e.target.value) })
                        }
                      />
                    </label>
                  </div>
                </>
              ) : (
                Object.entries(draft.performanceMap).map(([g, v]) => (
                  <label key={g}>
                    {g}
                    <select
                      value={v}
                      onChange={(e) =>
                        patch({
                          performanceMap: {
                            ...draft.performanceMap,
                            [g]: e.target.value as "低" | "中" | "高",
                          },
                        })
                      }
                    >
                      {["低", "中", "高"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                ))
              )}
            </div>
          )}
          {step === 2 && (
            <div>
              <div className="wizard-score-box"><h3>评分规则</h3><p>评分：{labels.map((l, i) => `${i + 1} ${l}`).join(" / ")}。</p><p>当前潜力维度数量：{draft.dimensions?.length ?? 0}　当前潜力题总数量：{draft.potential.length}　当前离职风险题目总数量：{draft.risk.length}</p><div className="row"><label>潜力中/高分界<input type="number" step="0.1" value={draft.potentialThresholds[1]} onChange={e=>patch({potentialThresholds:[draft.potentialThresholds[0],Number(e.target.value)]})}/></label><label>风险中/高分界<input type="number" step="0.1" value={draft.riskThresholds[1]} onChange={e=>patch({riskThresholds:[draft.riskThresholds[0],Number(e.target.value)]})}/></label></div></div>
              <h3>潜力题库</h3>
              {draft.modelVersion === 2
                ? draft.dimensions?.map((d) => (
                    <section className="wizard-dimension" key={d.id}>
                      <label>
                        维度名称
                        <input
                          value={d.name}
                          onChange={(e) =>
                            patch({
                              dimensions: draft.dimensions!.map((x) =>
                                x.id === d.id
                                  ? { ...x, name: e.target.value }
                                  : x,
                              ),
                            })
                          }
                        />
                      </label>
                      <button className="icon-delete" type="button" disabled={draft.dimensions!.length<=1} onClick={()=>patch({dimensions:draft.dimensions!.filter(x=>x.id!==d.id),potential:draft.potential.filter(q=>q.dimension!==d.id)})}>删除维度</button>
                      {questions("potential", d.id)}
                    </section>
                  ))
                : questions("potential")}
              {draft.modelVersion===2 && <button type="button" onClick={()=>{const id=crypto.randomUUID();patch({dimensions:[...(draft.dimensions??[]),{id,name:"新维度"}],potential:[...draft.potential,{id:crypto.randomUUID(),text:"",dimension:id}]});}}>添加维度</button>}
              <h3>离职风险（参考）题库</h3>
              <p>分数越高，需关注的风险信号越多；结果不代表一定离职。</p>
              {questions("risk")}
              {(["potentialThresholds", "riskThresholds"] as const).map((k) => (
                <div className="row" key={k}>
                  {draft[k].map((v, i) => (
                    <label key={i}>
                      {k === "potentialThresholds" ? "潜力" : "风险"}
                      {i ? "中/高" : "低/中"}分界（含）
                      <input
                        type="number"
                        step="0.1"
                        value={v}
                        onChange={(e) =>
                          patch({
                            [k]: draft[k].map((x, j) =>
                              i === j ? Number(e.target.value) : x,
                            ) as [number, number],
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              ))}
              {draft.modelVersion === 2 && (
                <>
                  <h3>跨团队意愿</h3>
                  <p>
                    愿意 / 有条件 / 不愿意 /
                    不了解。选择有条件须填写条件；不了解单列统计，不计入潜力或风险。
                  </p>
                  {draft.mobilityQuestions?.map((q) => (
                    <div className="row" key={q.id}>
                      <label>
                        意愿题目
                        <input
                          value={q.text}
                          onChange={(e) =>
                            patch({
                              mobilityQuestions: draft.mobilityQuestions!.map(
                                (x) =>
                                  x.id === q.id
                                    ? { ...x, text: e.target.value }
                                    : x,
                              ),
                            })
                          }
                        />
                      </label>
                      <button
                        onClick={() =>
                          patch({
                            mobilityQuestions: draft.mobilityQuestions!.filter(
                              (x) => x.id !== q.id,
                            ),
                          })
                        }
                      >
                        删除意愿题
                      </button>
                    </div>
                  ))}
                  <button
                    onClick={() =>
                      patch({
                        mobilityQuestions: [
                          ...(draft.mobilityQuestions ?? []),
                          {
                            id: crypto.randomUUID(),
                            text: "",
                            requireCondition: true,
                          },
                        ],
                      })
                    }
                  >
                    添加意愿题
                  </button>
                </>
              )}
            </div>
          )}
        </fieldset>
        <footer className="row wizard-footer">
          {step > 0 && (
            <button onClick={() => setStep(step - 1)}>上一步</button>
          )}
          <button onClick={() => save(false)}>保存草稿</button>
          {step < 2 ? (
            <button className="primary" onClick={() => setStep(step + 1)}>
              下一步
            </button>
          ) : (
            <button className="primary" onClick={() => save(true)}>
              完成配置
            </button>
          )}
          {modal && <button type="button" onClick={() => save(false)}>稍后配置</button>}
        </footer>
      </fieldset>
    </div>
  );
  return modal ? (
    <div className="wizard-overlay">
      <div
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="首次配置向导"
        onKeyDown={(e) => {
          if (e.key !== "Tab") return;
          const nodes = Array.from(
            e.currentTarget.querySelectorAll<HTMLElement>(
              "button,input,textarea,select",
            ),
          ).filter((x) => !x.matches(":disabled"));
          const first = nodes[0],
            last = nodes[nodes.length - 1];
          if (
            e.shiftKey &&
            (document.activeElement === first ||
              document.activeElement === dialog.current)
          ) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }}
      >
        {body}
      </div>
    </div>
  ) : (
    body
  );
}
