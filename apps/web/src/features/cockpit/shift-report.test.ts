import fs from "node:fs";
import path from "node:path";
import { isCarrierUnit } from "./plant-inventory";
import { describe, expect, it } from "vitest";
import { buildShiftReport, exportShiftCsv, shiftCount, type ShiftSources } from "./shift-report";

const now = 1800000000000;
const scope = { id: "site-a", type: "site" } as const;
const ok = (data: Record<string, unknown>) => ({ ok: true, status: 200, data });
function sample(): ShiftSources {
  const a = { deviceId: "hp", siteId: scope.id };
  return {
    inventory: ok({ siteId: scope.id, totalElements: 2, includeDescendants: true, data: [
      { id: "hp", siteId: scope.id, label: ' =test("a")' }, { id: "m", siteId: "child", label: "关口电表" }] }),
    summary: ok({scope:{ ...scope, includeDescendants: true }, asOfTs: now, counts:{
      complete:true, total:2, reporting:2, stale:1, unconnected:0 }}),
    alerts: ok({tab:"all", totalElements:5, data:[
      { id:"1", ...a, cleared:false, acknowledged:true }, { id:"2", ...a, cleared:true },
      { id:"3", ...a, cleared:false, acknowledged:false }, { id:"3", ...a, cleared:false },
      { id:"4", ...a, siteId:"wrong", cleared:false }]}),
    overview: ok({readOnly:true, snapshotComplete:true, prescriptions:[
      { id:"rx", deviceId:"m", siteId:"child", status:"pending" },
      { id:"rx", deviceId:"m", siteId:"child", status:"pending" },
      { id:"rx-2", deviceId:"hp", siteId:"wrong", status:"pending" },
      { id:"rx-3", ...a, status:"verified" }]}),
    commands: ok({items:[
      { ...a, commandId:"cmd1", tsMs:now-10, receiptState:"accepted" },
      { ...a, commandId:"cmd2", tsMs:now-100, receiptState:"confirmed" },
      { ...a, commandId:"cmd3", tsMs:now, siteId:"wrong", receiptState:"confirmed" },
      { ...a, commandId:"cmd4", tsMs:now+10000, receiptState:"confirmed" }]}),
  };
}
describe("值班交接按设备与范围取证", () => {
  it("过滤异站与重复记录，已确认未解除仍需跟进，已受理并非成功", () => {
    const report = buildShiftReport(scope, sample(), now);
    expect(report).toMatchObject({ pending:1, active:2, coverage:{recent:1, total:2},
      latest:{commandId:"cmd1", needsReview:true, receipt:"已受理"} });
    expect(report.entries[0]).toMatchObject({ deviceId:"hp", alarms:2, unacknowledged:1, alarmId:"3" });
    expect(report.entries[1]).toMatchObject({ deviceId:"m", prescriptionId:"rx" });
  });
  it("缺页与请求失败分别给已知下限或待核对", () => {
    const data=sample();
    data.alerts.data!.hasNext=true;
    data.overview.ok=false;
    const report = buildShiftReport(scope, data, now);
    expect(shiftCount(report.active, report.alertsComplete)).toBe("≥2");
    expect(shiftCount(report.pending, report.adviceComplete)).toBe("待核对");
  });
  it("资产缺少自身授权时不复用父项目空间", () => {
    const report=buildShiftReport({ id:"room", type:"asset" }, sample(), now);
    expect(report.entries).toEqual([]);
    expect(report.latest).toBeUndefined();
    expect(report.coverage).toBeNull();
    expect(report.inventoryComplete).toBe(false);
  });
  it("交接文件保留指令关联，限制公式和越界内容", () => {
    const csv = exportShiftCsv(buildShiftReport(scope, sample(), now), "+站点");
    expect(csv).toContain("cmd1");
    expect(csv).not.toContain("cmd3");
    expect(csv).toContain("'+站点");
    expect(csv).toContain("'=test");
  });
});

it("天骄九台机组与 2D 绑定逐台一致，不按名称猜测", () => {
  const bindings = JSON.parse(fs.readFileSync(path.resolve(process.cwd(),
    "public/seed/tianjiao-heatpump-2d-bindings.json"), "utf8"));
  const ids = Array.from({ length: 9 }, (_, i) =>
    bindings.entityAliases["alias_tj_hp_0" + (i + 1)].filter.singleEntity.id);
  expect(new Set(ids).size).toBe(9);
  expect(ids.every(isCarrierUnit)).toBe(true);
  expect(isCarrierUnit("1# 开利风冷热泵")).toBe(false);
});
