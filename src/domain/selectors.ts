import {
  audit,
  performanceLevel,
  type Employee,
  type Level,
  type Project,
} from "./model";
import { boxFor, recommendations } from "./calibration";

export function currentPerformance(p: Project, e: Employee): Level {
  return p.current[e.id]?.performance ?? performanceLevel(p, e);
}

export function developmentReasons(p: Project, id: string): string[] {
  const box = boxFor(p, id);
  return [
    ...(box && [9, 7, 8].includes(box.id) ? [box.name] : []),
    ...(recommendations(p, id).length ? ["已有接班岗位及准备度"] : []),
  ];
}

// Detailed operations already append their own log. Add a fallback only otherwise.
export function applyChange(
  p: Project,
  fn: (next: Project) => void,
  action: string,
): Project {
  const next = structuredClone(p);
  const previousCount = next.logs.length;
  fn(next);
  if (next.logs.length === previousCount) audit(next, action, "主理人操作");
  return next;
}
