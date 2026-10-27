import type { Project } from "./model";
import { report } from "../reports/report";
export function defaultBatchName(name: string, at = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${name}-${at.getFullYear()}/${at.getMonth() + 1}/${at.getDate()}-${pad(at.getHours())}:${pad(at.getMinutes())}`;
}
export function createBatch(
  p: Project,
  name: string,
  at = new Date(),
): Project["batches"][number] {
  if (!name.trim()) throw Error("批次名称不能为空");
  const count = (potential: string, performance: string) =>
    p.employees.filter(
      (e) =>
        p.current[e.id]?.potential === potential &&
        p.current[e.id]?.performance === performance,
    ).length;
  return {
    id: crypto.randomUUID(),
    name: name.trim(),
    at: at.toISOString(),
    html: report(p),
    summary: {
      total: p.employees.length,
      highPotentialHighPerformance: count("高", "高"),
      mediumPotentialHighPerformance: count("中", "高"),
      highPotentialMediumPerformance: count("高", "中"),
      highRisk: p.employees.filter((e) => p.current[e.id]?.risk === "高")
        .length,
    },
  };
}
