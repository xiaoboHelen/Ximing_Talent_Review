import {
  audit,
  baseline,
  type Project,
  type Level,
  type Recommendation,
  type Assessment,
} from "./model";
export const boxes = [
  {
    performance: "高",
    potential: "低",
    id: 6,
    name: "价值创造者",
    color: "#b9c3c8",
  },
  {
    performance: "高",
    potential: "中",
    id: 8,
    name: "绩效引领者",
    color: "#0075bd",
  },
  {
    performance: "高",
    potential: "高",
    id: 9,
    name: "卓越领导者",
    color: "#1c4f80",
  },
  {
    performance: "中",
    potential: "低",
    id: 3,
    name: "稳定执行者",
    color: "#99a8b0",
  },
  {
    performance: "中",
    potential: "中",
    id: 5,
    name: "中坚力量者",
    color: "#70b7d0",
  },
  {
    performance: "中",
    potential: "高",
    id: 7,
    name: "专业骨干者",
    color: "#0075bd",
  },
  {
    performance: "低",
    potential: "低",
    id: 1,
    name: "基础学习者",
    color: "#d45c62",
  },
  {
    performance: "低",
    potential: "中",
    id: 2,
    name: "平庸表现者",
    color: "#99a8b0",
  },
  {
    performance: "低",
    potential: "高",
    id: 4,
    name: "高能低产者",
    color: "#b9c3c8",
  },
] as const;
export const readiness = ["Ready Now", "1–3 Yrs", "3+ Yrs"] as const;
export const boxFor = (p: Project, id: string) =>
  boxes.find(
    (b) =>
      b.performance === p.current[id]?.performance &&
      b.potential === p.current[id]?.potential,
  );
export const recommendations = (p: Project, id: string): Recommendation[] =>
  p.successionOverrides?.[id] ??
  p.current[id]?.assessment.recommendations ??
  p.raw[id]?.recommendations ??
  [];
export const slotKey = (id: string, r: string) => JSON.stringify([id, r]);
export function markers(p: Project): NonNullable<Project["calibration"]> {
  if (p.calibration) return p.calibration;
  const m = {
    nine: [] as string[],
    succession: [] as string[],
    slots: [] as string[],
    removed: {} as Record<string, string[]>,
  };
  for (const e of p.employees) {
    const c = p.current[e.id];
    if (!c?.dirty) continue;
    const b = p.raw[e.id] ? baseline(p, e, p.raw[e.id]) : undefined;
    const n =
      !b || c.performance !== b.performance || c.potential !== b.potential;
    const s =
      !b ||
      JSON.stringify(c.assessment.recommendations) !==
        JSON.stringify(b.assessment.recommendations);
    if (n || !s) m.nine.push(e.id);
    if (s || !n) m.succession.push(e.id);
  }
  return m;
}
function mutableMarkers(p: Project) {
  return (p.calibration ??= structuredClone(markers(p)));
}
const add = (list: string[], v: string) => {
  if (!list.includes(v)) list.push(v);
};
export function moveNine(
  p: Project,
  id: string,
  performance: Level,
  potential: Level,
) {
  const c = p.current[id];
  if (!c || (c.performance === performance && c.potential === potential))
    return false;
  const before = [c.performance, c.potential];
  add(mutableMarkers(p).nine, id);
  Object.assign(c, { performance, potential });
  audit(
    p,
    "九宫格移动",
    `${id}: ${before.join(" × ")} → ${performance} × ${potential}`,
  );
  return true;
}
export function setRecommendations(
  p: Project,
  id: string,
  next: Recommendation[],
) {
  const old = recommendations(p, id);
  const canonical = (rows: Recommendation[]) =>
    JSON.stringify(
      [...rows].sort((a, b) => a.positionId.localeCompare(b.positionId)),
    );
  if (canonical(old) === canonical(next)) return false;
  const m = mutableMarkers(p);
  add(m.succession, id);
  for (const r of [...old, ...next])
    add(m.slots, slotKey(r.positionId, r.readiness));
  for (const r of old) {
    if (
      !next.some(
        (n) => n.positionId === r.positionId && n.readiness === r.readiness,
      )
    ) {
      const key = slotKey(r.positionId, r.readiness);
      add((m.removed[key] ??= []), id);
    }
  }
  (p.successionOverrides ??= {})[id] = structuredClone(next);
  if (p.current[id])
    p.current[id].assessment.recommendations = structuredClone(next);
  audit(
    p,
    "继任计划修改",
    `${id}: ${JSON.stringify(old)} → ${JSON.stringify(next)}`,
  );
  return true;
}
export function resetCalibration(p: Project, kind: "nine" | "succession") {
  const logStart = p.logs.length;
  const before = JSON.stringify(
    kind === "nine" ? p.current : p.successionOverrides,
  );
  const m = mutableMarkers(p);
  for (const e of p.employees) {
    if (kind === "nine") {
      if (p.raw[e.id] && p.current[e.id]) {
        const b = baseline(p, e, p.raw[e.id]);
        moveNine(p, e.id, b.performance, b.potential);
      }
    } else {
      setRecommendations(p, e.id, p.raw[e.id]?.recommendations ?? []);
    }
  }
  if (kind === "succession") p.successionOverrides = {};
  if (kind === "nine") m.nine = [];
  else {
    m.succession = [];
    m.slots = [];
    m.removed = {};
  }
  p.logs.splice(logStart);
  audit(
    p,
    kind === "nine" ? "重置九宫格" : "重置继任计划",
    `恢复最新回收结果；原状态：${before}`,
  );
}
export function confirmCalibration(p: Project, kind: "nine" | "succession") {
  const m = mutableMarkers(p);
  const before = JSON.stringify(m);
  if (kind === "nine") m.nine = [];
  else {
    m.succession = [];
    m.slots = [];
    m.removed = {};
  }
  audit(p, "确认并清除修改标记", `${kind}: ${before}`);
}
export function receiveAssessment(p: Project, id: string, value: Assessment) {
  mutableMarkers(p);
  p.raw[id] = value;
  if (!p.current[id])
    p.current[id] = baseline(
      p,
      p.employees.find((e) => e.id === id)!,
      value,
    );
  if (p.successionOverrides?.[id])
    p.current[id].assessment.recommendations = structuredClone(
      p.successionOverrides[id],
    );
}
export function mobilityQuestions(p: Project) {
  return (
    p.mobilityQuestions ??
    ["跨区域", "家庭支持", "跨职能", "PM线"].map((text, i) => ({
      id: `legacy-${i}`,
      text,
      requireCondition: true,
    }))
  );
}
export function mobilityMapping(p: Project) {
  return (
    p.mobilityColumns ??
    (p.mobilityQuestions
      ? ["M001", "M003", "M004"]
      : ["legacy-0", "legacy-2", "legacy-3"])
  );
}
