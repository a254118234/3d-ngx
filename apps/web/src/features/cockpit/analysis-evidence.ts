import { isTianjiao } from "./plant-inventory";
export interface AnalysisScope {id:string;type:"asset"|"site"}
export interface AnalysisSource {
  scope: AnalysisScope;
  readSummary: () => Promise<unknown>;
  snapshotAt?: number;
  inventoryComplete: boolean;
  recordsComplete: boolean;
}
export interface Coverage {
  total:number; recent:number; asOfTs:number; powerTs:number|null;
}
function record(value:unknown):Record<string,unknown> {
  return value && typeof value==="object" && !Array.isArray(value) ? value as Record<string,unknown> : {};
}
const count=(n:unknown):n is number=>typeof n==="number" && Number.isSafeInteger(n) && n>=0;

// The server's reporting count includes old samples and all classes of equipment.
// A summary timestamp describes the aggregation, never the age of an individual sample.
export function inspectCoverage(scope:AnalysisScope,raw:unknown,now:number):Coverage|null {
  const result=record(raw), target=record(result.scope), counts=record(result.counts);
  const {asOfTs}=result;
  const scopeMatches = target.id === scope.id || target.requestedId === scope.id;
  if (!scope.id || !scopeMatches || target.type!==scope.type || target.includeDescendants!==true ||
      !count(asOfTs) || !asOfTs || asOfTs>now+5000 || now-asOfTs>120000 || counts.complete!==true) return null;
  const {total,reporting,unconnected,stale}=counts;
  if (!count(total)||!count(reporting)||!count(stale)||!count(unconnected)||
      reporting+unconnected!==total||stale>reporting) return null;
  const point=record(record(result.instant).inletActivePowerKw);
  const powerTs=reporting>0 && point.freshness==="FRESH" && typeof point.value==="number" &&
    Number.isFinite(point.value) && count(point.ts) && point.ts>0 && point.ts<=asOfTs+5000 &&
    point.ts<=now+5000 && now-point.ts<=900000 ? point.ts : null;
  return {total,recent:reporting-stale,asOfTs,powerTs};
}

// Each item describes a read-only check, never authorization to execute a strategy.
export function dataGaps(source:AnalysisSource,coverage:Coverage|null) {
  const issues:string[]=[];
  if (!source.inventoryComplete) issues.push("设备清单不完整，先核对授权范围与分页");
  if (!coverage) issues.push("当前范围的汇总缺失或已过期，先核对采集时间");
  else if (!coverage.total || !coverage.recent) issues.push("暂无近期上报，先查网关、采集链路和时间戳");
  else if (coverage.recent<coverage.total) issues.push("先核对缺报设备是否影响本次分析");
  if (!source.recordsComplete) issues.push("告警或巡检记录未取全，先补齐证据");
  if (isTianjiao(source.scope.id)) issues.push("水泵及关口电表待现场核验");
  else if (!coverage?.powerTs) issues.push("缺少近期关口功率，先核对计量边界");
  return issues;
}
