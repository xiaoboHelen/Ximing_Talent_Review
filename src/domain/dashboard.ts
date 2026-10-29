import type { Project, Employee } from "./model";
import { boxFor } from "./calibration";
import { orgValue } from "./master-data";
import { boxes } from "./calibration";

export type ChartMode = "percent" | "count" | "pie";
export type DistributionItem = { key:string; label:string; color:string; count:number };
export type DistributionGroup = { name:string; total:number; items:DistributionItem[] };
const riskColors: Record<string,string> = { 高:"#d45c62", 中:"#e6bd4d", 低:"#72a84f", 未知:"#aab4be" };
export function dashboardGroups(p: Project, kind:"nine"|"risk"): DistributionGroup[] {
  const groups = ["公司整体", ...Array.from(new Set(p.employees.map(e => orgValue(e) || "未填写")))];
  return groups.map(name => {
    const es = name === "公司整体" ? p.employees : p.employees.filter(e => (orgValue(e)||"未填写") === name);
    const items = kind === "nine" ? [...boxes].sort((a,b)=>a.id-b.id).map(b => ({key:String(b.id),label:`${b.id} ${b.name}`,color:b.color,count:es.filter(e=>boxFor(p,e.id)?.id===b.id).length})) : ["高","中","低","未知"].map(v=>({key:v,label:v+"风险",color:riskColors[v],count:es.filter(e=>(p.current[e.id]?.risk||"未知")===v).length}));
    return {name,total:es.length,items};
  });
}
export function dashboardInsights(p: Project) {
  const gs=dashboardGroups(p,"nine").slice(1), core=(e:Employee)=>[7,8,9].includes(boxFor(p,e.id)?.id||0);
  if(!gs.length) return {insight:"暂无部门数据。",density:"公司暂无人员数据。"};
  const rates=gs.map(g=>({g,n:p.employees.filter(e=>(orgValue(e)||"未填写")===g.name&&core(e)).length}));
  const min=Math.min(...rates.map(x=>x.n/(x.g.total||1))), max=Math.max(...rates.map(x=>x.n));
  const low=rates.filter(x=>x.n/(x.g.total||1)===min).map(x=>x.g.name);
  const source=rates.filter(x=>x.n===max && !low.includes(x.g.name));
  const sourceText=max===0?"公司暂无第9、8、7格潜力人才。":source.length?`潜力人才在${source.map(x=>x.g.name).join("和")}较多，${source.map(x=>`${x.g.name}${x.n}人`).join("、")}${source.length>1?"，分布较均衡。":"。"}`:"各部门潜力人才数量相近，暂无明显来源部门。";
  const density=[`公司整体及各部门按总人数计算分布占比；潜力人才为第9、8、7格，是组织核心人才的主要来源。`, `公司整体（共${p.employees.length}人），潜力人才占比${((p.employees.filter(core).length/(p.employees.length||1))*100).toFixed(1)}%。`, ...gs.map(g=>{const n=rates.find(x=>x.g.name===g.name)?.n||0;return `${g.name}（共${g.total}人），潜力人才占比${((n/(g.total||1))*100).toFixed(1)}%。`;})];
  return {insight:`人才洼地：${low.join("、")}，潜力人才占比最低；${sourceText}`,density:density.join("\n")};
}
