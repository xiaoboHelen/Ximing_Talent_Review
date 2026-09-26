import { Fragment } from "react";
import {
  labels,
  mobilityLabels,
  type Assessment,
  type Project,
  type Question,
  type Readiness,
} from "../domain/model";
export function AssessmentForm({
  p,
  a,
  onChange,
}: {
  p: Project;
  a: Assessment;
  onChange: (a: Assessment) => void;
}) {
  const update = (patch: Partial<Assessment>) => onChange({ ...a, ...patch });
  function matrix(qs: Question[], title: string) {
    return (
      <div className="matrix-scroll">
        <table className="assessment-matrix" aria-label={title}>
          <thead>
            <tr>
              <th>题目</th>
              {labels.map((l, i) => (
                <th key={l}>
                  {i + 1}
                  <br />
                  {l}
                </th>
              ))}
              {p.modelVersion !== 2 && <th>不了解</th>}
            </tr>
          </thead>
          <tbody>
            {qs.map((q, i) => (
              <tr key={q.id}>
                <th scope="row">
                  {i + 1}. {q.text}
                </th>
                {[
                  1,
                  2,
                  3,
                  4,
                  5,
                  6,
                  ...(p.modelVersion !== 2 ? [null] : []),
                ].map((n) => (
                  <td key={String(n)}>
                    <label>
                      <input
                        type="radio"
                        name={`answer-${q.id}`}
                        aria-label={`${q.text}：${n === null ? "不了解" : labels[n - 1]}`}
                        checked={
                          Object.hasOwn(a.answers, q.id) &&
                          a.answers[q.id] === n
                        }
                        onChange={() =>
                          update({ answers: { ...a.answers, [q.id]: n } })
                        }
                      />
                    </label>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  const mobility = p.mobilityQuestions?.map((q) => q.text) ?? mobilityLabels;
  return (
    <div className="assessment-cards">
      <section className="panel">
        <h2>潜力评估</h2>
        {!!p.dimensions?.length &&
          p.potential.some(
            (q) => !p.dimensions!.some((d) => d.id === q.dimension),
          ) &&
          matrix(
            p.potential.filter(
              (q) => !p.dimensions!.some((d) => d.id === q.dimension),
            ),
            "其他潜力题目",
          )}
        {p.dimensions?.length
          ? p.dimensions.map((d) => (
              <section key={d.id}>
                <h3>{d.name}</h3>
                {matrix(
                  p.potential.filter((q) => q.dimension === d.id),
                  d.name,
                )}
              </section>
            ))
          : matrix(p.potential, "潜力评估")}
      </section>
      <section className="panel">
        <h2>离职风险评估</h2>
        <p className="muted">管理参考，不代表确定性预测。</p>
        {matrix(p.risk, "离职风险评估")}
      </section>
      <section className="panel">
        <h2>跨团队意愿评估</h2>
        <div className="matrix-scroll">
          <table
            className="assessment-matrix mobility-matrix"
            aria-label="跨团队意愿评估"
          >
            <thead>
              <tr>
                <th>题目</th>
                {["愿意", "有条件", "不愿意", "不了解"].map((v) => (
                  <th key={v}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {mobility.map((text, i) => (
                <Fragment key={p.mobilityQuestions?.[i]?.id ?? i}>
                  <tr>
                    <th scope="row">
                      {i + 1}. {text}
                    </th>
                    {["愿意", "有条件", "不愿意", "不了解"].map((v) => (
                      <td key={v}>
                        <label>
                          <input
                            type="radio"
                            name={`mobility-${i}`}
                            aria-label={`${text}：${v}`}
                            checked={a.mobility[i] === v}
                            onChange={() =>
                              update({
                                mobility: mobility.map((_, j) =>
                                  j === i ? v : (a.mobility[j] ?? ""),
                                ),
                              })
                            }
                          />
                        </label>
                      </td>
                    ))}
                  </tr>
                  {p.modelVersion === 2 && a.mobility[i] === "有条件" && (
                    <tr>
                      <td colSpan={5}>
                        <label>
                          条件说明（必填）
                          <textarea
                            value={a.mobilityConditions?.[i] ?? ""}
                            onChange={(e) =>
                              update({
                                mobilityConditions: mobility.map((_, j) =>
                                  j === i
                                    ? e.target.value
                                    : (a.mobilityConditions?.[j] ?? ""),
                                ),
                              })
                            }
                          />
                        </label>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <label className="muted">
          备注：适合哪些跨团队岗位？
          <textarea
            value={a.mobilityNote}
            onChange={(e) => update({ mobilityNote: e.target.value })}
          />
        </label>
      </section>
      <section className="panel">
        <h2>发展建议与接班准备度</h2>
        <div className="writing-tip">
          撰写提示：“优势”写具体长处带实例，“待提升”写可观察能力差距，“发展建议”写具体动作+时间周期
        </div>
        <div className="development-pair">
          <label>
            优势 *
            <textarea
              value={a.strengths}
              onChange={(e) => update({ strengths: e.target.value })}
            />
          </label>
          <label>
            待提升 *
            <textarea
              value={a.needs}
              onChange={(e) => update({ needs: e.target.value })}
            />
          </label>
        </div>
        <label>
          发展建议 *
          <textarea
            value={a.advice}
            onChange={(e) => update({ advice: e.target.value })}
          />
        </label>
        <h3>接班准备度</h3>
        {a.recommendations.map((r, i) => (
          <div className="succession-row" key={r.positionId}>
            <select
              aria-label={`接班岗位${i + 1}`}
              value={r.positionId}
              onChange={(e) =>
                update({
                  recommendations: a.recommendations.map((x, j) =>
                    j === i ? { ...x, positionId: e.target.value } : x,
                  ),
                })
              }
            >
              {p.positions
                .filter(
                  (k) =>
                    k.id === r.positionId ||
                    !a.recommendations.some((x) => x.positionId === k.id),
                )
                .map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
            </select>
            <select
              aria-label={`准备度${i + 1}`}
              value={r.readiness}
              onChange={(e) =>
                update({
                  recommendations: a.recommendations.map((x, j) =>
                    j === i
                      ? { ...x, readiness: e.target.value as Readiness }
                      : x,
                  ),
                })
              }
            >
              {["Ready Now", "1–3 Yrs", "3+ Yrs"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                update({
                  recommendations: a.recommendations.filter((_, j) => i !== j),
                })
              }
            >
              删除
            </button>
          </div>
        ))}
        <select
          aria-label="添加接班岗位"
          value=""
          onChange={(e) => {
            if (e.target.value)
              update({
                recommendations: [
                  ...a.recommendations,
                  { positionId: e.target.value, readiness: "1–3 Yrs" },
                ],
              });
          }}
        >
          <option value="">添加接班岗位</option>
          {p.positions
            .filter(
              (k) => !a.recommendations.some((r) => r.positionId === k.id),
            )
            .map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
        </select>
      </section>
    </div>
  );
}
