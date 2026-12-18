import { describe, expect, it } from "vitest";
import { dataGaps, inspectCoverage } from "./analysis-evidence";

const now = Date.parse("2026-12-16T00:00:00+08:00");
const plant = { id: "f272f000-ef35-11f1-ab10-4ba0b32640cd", type: "asset" } as const;
const site = { id: "ea4dfa00-ef35-11f1-ab10-4ba0b32640cd", type: "site" } as const;
const counts = { complete: true, total: 9, reporting: 7, unconnected: 2, stale: 1 };
const snapshot = {
  scope: { ...site, includeDescendants: true },
  asOfTs: now - 1000,
  counts,
  instant: { inletActivePowerKw: { value: 0, ts: now - 2000, freshness: "FRESH" } },
};

describe("巡检数据分析的采集依据", () => {
  it("剔除过期设备，保留实测零功率的采样时间", () => {
    expect(inspectCoverage(site, snapshot, now)).toMatchObject({
      total: 9, recent: 6, asOfTs: snapshot.asOfTs, powerTs: now - 2000,
    });
  });
  it("旧场景别名解析后以 requestedId 保留范围身份，仍接受服务端 canonical UUID", () => {
    const alias = "asset-park-001";
    expect(inspectCoverage(
      { id: alias, type: "site" },
      { ...snapshot, scope: { ...site, requestedId: alias, includeDescendants: true } },
      now,
    )).toMatchObject({ total: 9, recent: 6 });
  });
  it.each([
    { value: null, ts: null, freshness: "UNREPORTED" },
    { value: 12, ts: now - 2000, freshness: "FRESH" },
  ])("医院 B1 全部缺报时保留零上报数，不推定现场功率或正常运行 %j", point => {
    const result = inspectCoverage(plant, {
      ...snapshot,
      scope: { ...plant, includeDescendants: true },
      counts: { complete: true, total: 34, reporting: 0, unconnected: 34, stale: 0 },
      instant: { inletActivePowerKw: point },
    }, now);
    expect(result).toMatchObject({ total: 34, recent: 0, asOfTs: snapshot.asOfTs, powerTs: null });
  });
  it("过期表计不能作为近期功率证据，设备覆盖数仍有效", () => {
    const instant = { inletActivePowerKw: { value: 28, ts: now - 3_600_000, freshness: "STALE" } };
    expect(inspectCoverage(site, { ...snapshot, instant }, now)).toMatchObject({ recent: 6, powerTs: null });
  });
  it.each([
    { ...snapshot.scope, id: plant.id },
    { ...snapshot.scope, type: "asset" },
    { ...snapshot.scope, includeDescendants: false },
  ])("拒绝其他项目空间、层级和未包含下级的摘要 %j", scope => {
    expect(inspectCoverage(site, { ...snapshot, scope }, now)).toBeNull();
  });
  it.each([-120001, 5001])("拒绝超出时间窗的快照，偏移 %i 毫秒", offset => {
    expect(inspectCoverage(site, { ...snapshot, asOfTs: now + offset }, now)).toBeNull();
  });
  it.each([
    { complete: false }, { total: -1 }, { reporting: 10 }, { stale: 8 },
    { unconnected: 1 }, { stale: -1 }, { stale: 0.5 },
  ])("拒绝不完整或不一致的设备计数 %j", patch => {
    expect(inspectCoverage(site, { ...snapshot, counts: { ...counts, ...patch } }, now)).toBeNull();
  });
});

it("天骄存在开发功率也必须核验水泵和关口电表，医院全缺报先排查通信",()=>{
  const source={scope:site,readSummary:async()=>null,inventoryComplete:true,recordsComplete:true};
  expect(dataGaps(source,{total:9,recent:9,asOfTs:now,powerTs:now}).join()).toContain("水泵及关口电表待现场核验");
  const offline=dataGaps({...source,scope:plant},{total:34,recent:0,asOfTs:now,powerTs:null});
  expect(offline[0]).toContain("先查网关");
  expect(offline.join()).not.toMatch(/节省|故障停机|启动机组/);
});
