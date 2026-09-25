import { useRef, useState } from "react";
import type { Project, Employee } from "../domain/model";
import {
  columns,
  mergeRows,
  orgValue,
  performanceResult,
  removeRow,
  titles,
  type InputRow,
  type MasterKind,
} from "../domain/master-data";
import { csv, parseCsv, templatesFor } from "../file-format/files";
type Props = {
  project: Project;
  kind: MasterKind;
  onSave: (p: Project, action: string, detail: string) => Promise<void>;
  compact?: boolean;
};
const sourceLabel = (s: unknown) =>
  s === "import" ? "导入" : s === "manual" ? "手动" : "历史数据";
export function MasterData({
  project: p,
  kind: k,
  onSave,
  compact = false,
}: Props) {
  const [query, setQuery] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ row: InputRow; existing: boolean } | null>(
    null,
  );
  const [pending, setPending] = useState<InputRow[] | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null),
    [transfer, setTransfer] = useState(""),
    [direct, setDirect] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const frozen = !!p.bundleId;
  const org = p.organizationColumn ?? "部门",
    level = p.levelColumn ?? "职级";
  const rows = p[k];
  const currentName = (id: string) =>
    p.evaluators.find((e) => e.id === id)?.name ?? "待分配评估人";
  const values = (item: (typeof rows)[number]) => {
    const r = item as unknown as InputRow;
    const shared = [
      k === "positions" ? (r.organizationValue ?? "") : orgValue(item),
      r.level ?? "",
    ];
    if (k === "evaluators")
      return [
        r.id,
        r.name,
        r.position ?? "",
        ...shared,
        String(p.employees.filter((e) => e.evaluatorId === r.id).length),
        sourceLabel(r.source),
      ];
    if (k === "positions")
      return [
        r.id,
        r.name,
        r.department,
        r.incumbent ?? "",
        ...shared,
        sourceLabel(r.source),
      ];
    const perf = performanceResult(p, item as Employee);
    return [
      r.id,
      r.name,
      r.position,
      currentName(r.evaluatorId),
      ...shared,
      perf.score === null ? "—" : perf.score.toFixed(2),
      perf.level === "未知" ? "未知" : perf.level + "绩效",
      sourceLabel(r.source),
    ];
  };
  const filtered = rows.filter((r) =>
    values(r)
      .join(" ")
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  );
  async function run(fn: () => Promise<void>) {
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
  const preview = pending ? mergeRowsSafe() : null;
  function mergeRowsSafe() {
    try {
      return mergeRows(p, k, pending!, "import");
    } catch {
      return null;
    }
  }
  const title =
    titles[k] +
    (k === "evaluators" && p.evaluatorRole
      ? `（${p.evaluatorRole}）`
      : k === "employees" && p.employeeRole
        ? `（${p.employeeRole}）`
        : "");
  const update = (key: string, value: string) =>
    setEdit((v) =>
      v
        ? {
            ...v,
            row: {
              ...v.row,
              [key]: value,
              ...(key === "evaluatorId"
                ? {
                    evaluatorName:
                      p.evaluators.find((e) => e.id === value)?.name ?? "",
                  }
                : {}),
            },
          }
        : v,
    );
  const fields: [string, string][] = [
    ["id", k === "positions" ? "岗位编号" : "工号"],
    ["name", k === "positions" ? "岗位名称" : "姓名"],
    ...(k === "positions"
      ? ([
          ["department", "所属部门"],
          ["incumbent", "现任负责人"],
        ] as [string, string][])
      : ([["position", "岗位"]] as [string, string][])),
    ...(org ? ([["organizationValue", org]] as [string, string][]) : []),
    ...(level ? ([["level", level]] as [string, string][]) : []),
  ];
  const linked = deleting
    ? p.employees.filter((e) => e.evaluatorId === deleting)
    : [];
  const headers =
    k === "evaluators"
      ? [
          "工号",
          "姓名",
          "岗位",
          org || "组织归属",
          level || "职级",
          "需评估几人",
          "来源",
        ]
      : k === "positions"
        ? [
            "岗位编号",
            "岗位名称",
            "所属部门",
            "现任负责人",
            org || "组织归属",
            level || "职级",
            "来源",
          ]
        : [
            "工号",
            "姓名",
            "岗位",
            "评估人姓名",
            org || "组织归属",
            level || "职级",
            "绩效分",
            "绩效等级",
            "来源",
          ];
  return (
    <section className="panel master-data">
      <div className="master-heading">
        <h2>{title}</h2>
        <div className="row">
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                csv(`${k}-模板.csv`, templatesFor(p)[k]);
              })
            }
          >
            下载模板
          </button>
          <button
            disabled={busy || frozen}
            onClick={() => picker.current?.click()}
          >
            导入CSV
          </button>
          <input
            ref={picker}
            hidden
            type="file"
            accept=".csv"
            aria-label={`导入${k}`}
            disabled={frozen || busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file)
                run(async () => {
                  const data = await parseCsv(file, k, p);
                  mergeRows(p, k, data, "import");
                  setPending(data);
                });
            }}
          />
          {!compact && (
            <button
              className="primary"
              disabled={busy || frozen}
              onClick={() => {
                setError("");
                setEdit({
                  existing: false,
                  row: {
                    id: "",
                    name: "",
                    position: "",
                    department: "",
                    incumbent: "",
                    organizationValue: "",
                    level: "",
                    performance: "",
                    performancePrevious: "",
                    performanceEarlier: "",
                    evaluatorId: "",
                    evaluatorName: "",
                  },
                });
              }}
            >
              新增
              {k === "evaluators"
                ? "评估人"
                : k === "employees"
                  ? "被评估人"
                  : "岗位"}
            </button>
          )}
        </div>
      </div>
      {frozen && <p>已分发，基础信息已冻结。</p>}
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
      {!compact && (
        <>
          <div className="master-search">
            <input
              aria-label="搜索基础信息"
              placeholder="搜索各字段…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <span>
              {query
                ? `当前 ${filtered.length} 条，共 ${rows.length} 条`
                : `共 ${rows.length} ${k === "positions" ? "个岗位" : "人"}`}
            </span>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {headers.map((h, i) => (
                    <th key={i}>{h}</th>
                  ))}
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id}>
                    {values(r).map((v, i) => (
                      <td key={i}>
                        {i === headers.length - 1 ? (
                          <span
                            className={`data-badge ${v === "导入" ? "yellow" : v === "手动" ? "green" : "neutral"}`}
                          >
                            {v}
                          </span>
                        ) : k === "employees" && i === 7 ? (
                          <span
                            className={`data-badge ${v === "高绩效" ? "green" : v === "中绩效" ? "yellow" : v === "低绩效" ? "red" : "neutral"}`}
                          >
                            {v}
                          </span>
                        ) : (
                          v || "未填写"
                        )}
                      </td>
                    ))}
                    <td>
                      <div className="row">
                        <button
                          disabled={busy || frozen}
                          onClick={() => {
                            setError("");
                            const row = { ...r } as unknown as InputRow;
                            setEdit({
                              existing: true,
                              row: {
                                ...row,
                                organizationValue:
                                  k === "positions"
                                    ? (row.organizationValue ?? "")
                                    : orgValue(r),
                                evaluatorName:
                                  k === "employees"
                                    ? currentName(row.evaluatorId)
                                    : "",
                              },
                            });
                          }}
                        >
                          编辑
                        </button>
                        <button
                          disabled={busy || frozen}
                          onClick={() => {
                            setError("");
                            setDeleting(r.id);
                            setTransfer("");
                            setDirect(false);
                          }}
                        >
                          删除
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filtered.length && <p>暂无匹配数据</p>}
          </div>
        </>
      )}
      {edit && (
        <div className="wizard-overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="编辑基础信息"
            className="panel master-modal"
          >
            <h2>
              {edit.existing ? "编辑" : "新增"}
              {titles[k]}
            </h2>
            {error && <p role="alert">{error}</p>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  columns(p, k);
                  if (
                    !edit.existing &&
                    p[k].some((x) => x.id === edit.row.id.trim())
                  )
                    throw Error("编号已存在");
                  const row = Object.fromEntries(
                    Object.entries(edit.row)
                      .filter(([, v]) => typeof v === "string")
                      .map(([key, v]) => [key, v.trim()]),
                  );
                  const result = mergeRows(p, k, [row], "manual");
                  await onSave(
                    result.project,
                    `${edit.existing ? "编辑" : "新增"}${titles[k]}`,
                    JSON.stringify(result.changes),
                  );
                  setEdit(null);
                });
              }}
            >
              <fieldset disabled={busy || frozen}>
                {fields.map(([key, label]) => (
                  <label key={key}>
                    {label}
                    {key === "level" && p.levels?.length ? (
                      <select
                        value={edit.row[key] ?? ""}
                        onChange={(e) => update(key, e.target.value)}
                      >
                        <option value="">未填写</option>
                        {p.levels.map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        disabled={key === "id" && edit.existing}
                        value={edit.row[key] ?? ""}
                        onChange={(e) => update(key, e.target.value)}
                      />
                    )}
                  </label>
                ))}
                {k === "employees" && (
                  <>
                    <label>
                      评估人
                      <select
                        aria-label="评估人"
                        value={edit.row.evaluatorId ?? ""}
                        onChange={(e) => update("evaluatorId", e.target.value)}
                      >
                        <option value="">请选择评估人</option>
                        {p.evaluators.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}（{e.id}）
                          </option>
                        ))}
                      </select>
                    </label>
                    {(
                      [
                        "performance",
                        "performancePrevious",
                        "performanceEarlier",
                      ] as const
                    ).map((key, i) => (
                      <label key={key}>
                        {["最近一年绩效", "前一年绩效", "前两年绩效"][i]}
                        <select
                          aria-label={
                            ["最近一年绩效", "前一年绩效", "前两年绩效"][i]
                          }
                          value={edit.row[key] ?? ""}
                          onChange={(e) => update(key, e.target.value)}
                        >
                          <option value="">{i ? "缺失" : "请选择"}</option>
                          {(p.modelVersion === 2
                            ? p.performanceRules?.gradeMap.map((g) => g.grade)
                            : Object.keys(p.performanceMap)
                          )?.map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </>
                )}
                <div className="row">
                  <button type="button" onClick={() => setEdit(null)}>
                    取消
                  </button>
                  <button type="submit" className="primary">
                    保存
                  </button>
                </div>
              </fieldset>
            </form>
          </div>
        </div>
      )}
      {pending && (
        <div className="wizard-overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="CSV合并预览"
            className="panel master-modal"
          >
            <h2>CSV 合并预览</h2>
            <p>
              {["新增", "更新", "未变化"]
                .map(
                  (t) =>
                    `${t} ${preview?.changes.filter((c) => c.type === t).length ?? 0} 条`,
                )
                .join(" / ")}
              ；未包含记录保留。
            </p>
            {error && <p role="alert">{error}</p>}
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>编号</th>
                    <th>操作</th>
                    <th>变更明细</th>
                  </tr>
                </thead>
                <tbody>
                  {preview?.changes.map((c) => (
                    <tr key={c.id}>
                      <td>{c.id}</td>
                      <td>{c.type}</td>
                      <td>
                        {c.fields
                          .map((f) => {
                            const old = p[k].find(
                              (x) => x.id === c.id,
                            ) as unknown as InputRow | undefined;
                            const next = preview.project[k].find(
                              (x) => x.id === c.id,
                            ) as unknown as InputRow;
                            return `${f}: ${old?.[f] ?? "—"} → ${next[f] ?? "—"}`;
                          })
                          .join("；")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row">
              <button disabled={busy} onClick={() => setPending(null)}>
                取消
              </button>
              <button
                disabled={busy || frozen || !preview}
                onClick={() =>
                  run(async () => {
                    const result = mergeRows(p, k, pending, "import");
                    await onSave(
                      result.project,
                      "CSV 合并导入",
                      `${titles[k]} ${JSON.stringify(result.changes)}`,
                    );
                    setPending(null);
                  })
                }
              >
                确认导入
              </button>
            </div>
          </div>
        </div>
      )}
      {deleting && (
        <div className="wizard-overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="删除基础信息"
            className="panel master-modal"
          >
            <h2>
              删除 {p[k].find((x) => x.id === deleting)?.name}（{deleting}）
            </h2>
            {error && <p role="alert">{error}</p>}
            {k === "evaluators" && linked.length > 0 ? (
              <>
                <p>
                  影响 {linked.length} 名被评估人：
                  {linked.map((e) => `${e.name}（${e.id}）`).join("、")}
                </p>
                <label>
                  转交评估人
                  <select
                    aria-label="转交评估人"
                    value={transfer}
                    onChange={(e) => {
                      setTransfer(e.target.value);
                      setDirect(false);
                    }}
                  >
                    <option value="">请选择接手人</option>
                    {p.evaluators
                      .filter((e) => e.id !== deleting)
                      .map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name}（{e.id}）
                        </option>
                      ))}
                  </select>
                </label>
                {direct ? (
                  <p>
                    再次确认：仅删除评估人，保留名下人员并标记为待分配；分配完成前不能分发。
                  </p>
                ) : (
                  <button disabled={busy} onClick={() => setDirect(true)}>
                    不转交，直接删除
                  </button>
                )}
              </>
            ) : (
              <p>确认删除此记录？</p>
            )}
            <div className="row">
              <button disabled={busy} onClick={() => setDeleting(null)}>
                取消
              </button>
              <button
                disabled={
                  busy ||
                  frozen ||
                  (k === "evaluators" &&
                    linked.length > 0 &&
                    !transfer &&
                    !direct)
                }
                onClick={() =>
                  run(async () => {
                    const n = removeRow(
                      p,
                      k,
                      deleting,
                      direct ? undefined : transfer || undefined,
                    );
                    await onSave(
                      n,
                      `删除${titles[k]}`,
                      `${deleting}；转交：${direct ? "待分配" : transfer || "无"}；影响人员：${linked.map((e) => e.id).join(",")}`,
                    );
                    setDeleting(null);
                  })
                }
              >
                {direct ? "确认直接删除" : transfer ? "转交并删除" : "确认删除"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
