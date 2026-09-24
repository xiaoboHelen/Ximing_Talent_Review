import {
  labels,
  mobilityLabels,
  type Assessment,
  type Project,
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
  return (
    <div className="form-stack">
      {[...p.potential, ...p.risk].map((q) => (
        <label key={q.id}>
          {q.dimension && (
            <strong>
              {p.dimensions?.find((d) => d.id === q.dimension)?.name} ·{" "}
            </strong>
          )}
          {q.text}
          <select
            value={
              a.answers[q.id] === null ? "unknown" : (a.answers[q.id] ?? "")
            }
            onChange={(e) =>
              update({
                answers: {
                  ...a.answers,
                  [q.id]:
                    e.target.value === "unknown"
                      ? null
                      : Number(e.target.value),
                },
              })
            }
          >
            <option value="" disabled>
              请选择
            </option>
            {labels.map((v, i) => (
              <option key={v} value={i + 1}>
                {i + 1} · {v}
              </option>
            ))}
            {p.modelVersion !== 2 && <option value="unknown">不了解</option>}
          </select>
        </label>
      ))}
      {(p.mobilityQuestions?.map((q) => q.text) ?? mobilityLabels).map(
        (v, i) => (
          <label key={v}>
            {v}
            <select
              value={a.mobility[i] ?? ""}
              onChange={(e) =>
                update({
                  mobility: (
                    p.mobilityQuestions?.map((_, j) => a.mobility[j] ?? "") ??
                    a.mobility
                  ).map((x, j) => (j === i ? e.target.value : x)),
                })
              }
            >
              <option value="">请选择</option>
              {["愿意", "不愿意", "有条件", "不了解"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {p.modelVersion === 2 && a.mobility[i] === "有条件" && (
              <label>
                条件说明（必填）
                <textarea
                  value={a.mobilityConditions?.[i] ?? ""}
                  onChange={(e) =>
                    update({
                      mobilityConditions: (
                        p.mobilityQuestions ?? mobilityLabels
                      ).map((_, j) =>
                        i === j
                          ? e.target.value
                          : (a.mobilityConditions?.[j] ?? ""),
                      ),
                    })
                  }
                />
              </label>
            )}
          </label>
        ),
      )}
      {(["strengths", "needs", "advice", "mobilityNote"] as const).map(
        (k, i) => (
          <label key={k}>
            {
              [
                "优势 *",
                "待提升 *",
                "发展建议 / 事实依据 *",
                "适合哪些跨团队岗位？",
              ][i]
            }
            <textarea
              value={a[k]}
              onChange={(e) => update({ [k]: e.target.value })}
            />
          </label>
        ),
      )}
      <h3>接班岗位与准备度</h3>
      {a.recommendations.map((r, i) => (
        <div className="row" key={r.positionId}>
          <span>{p.positions.find((k) => k.id === r.positionId)?.name}</span>
          <select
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
            {["Ready Now", "1–3 Yrs", "3+ Yrs"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <button
            onClick={() =>
              update({
                recommendations: a.recommendations.filter((_, j) => j !== i),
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
        onChange={(e) =>
          update({
            recommendations: [
              ...a.recommendations,
              { positionId: e.target.value, readiness: "1–3 Yrs" },
            ],
          })
        }
      >
        <option value="">添加接班岗位</option>
        {p.positions
          .filter((k) => !a.recommendations.some((r) => r.positionId === k.id))
          .map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
      </select>
    </div>
  );
}
