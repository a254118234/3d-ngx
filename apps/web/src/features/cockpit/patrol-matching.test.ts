import { describe, expect, it } from "vitest";
import { matchPatrolItems } from "./patrol-matching";

const devices = [
  { id: "d1", label: "一号机", siteId: "plant" },
  { id: "d2", name: "二号机", siteId: "plant" },
];
const alarm = { id: "a1", originatorId: "d1", cleared: false, type: "流量异常" };
const advice = { id: "p1", deviceId: "d1", status: "pending", title: "复核水温" };

describe("按设备回放巡检记录", () => {
  it("保留授权设备顺序，丢弃无 ID 的设备并按 ID 去重，同名不合并", () => {
    const rows = [{}, { id: " " }, ...devices, { id: " d1 " }, { id: "d3", label: "一号机" }];
    const items = matchPatrolItems(rows, [alarm], [], true);
    expect(items.map(({ id, name, kind }) => [id, name, kind])).toEqual([
      ["d1", "一号机", "alert"], ["d2", "二号机", "clear"], ["d3", "一号机", "clear"],
    ]);
    expect(matchPatrolItems([], [alarm], [advice], true)).toEqual([]);
  });

  it("设备告警按事件去重，已确认未解除仍需跟进，告警优先且保留待办链接", () => {
    const issues = [alarm, { ...alarm }, { ...alarm, id: "a2", acknowledged: true },
      { ...alarm, id: "a3", cleared: true }];
    const [item] = matchPatrolItems(devices, issues, [advice], true);
    expect(item).toMatchObject({ kind: "alert", reason: "2 条未解除 · 流量异常", prescriptionId: "p1" });
  });

  it("已解除告警不遮挡待办，按返回顺序选第一条待办", () => {
    const [item] = matchPatrolItems(devices, [{ ...alarm, cleared: true }],
      [{ ...advice, status: "dismissed" }, advice, { ...advice, id: "p2" }], true);
    expect(item).toMatchObject({ kind: "advice", reason: advice.title, prescriptionId: advice.id });
    const [closed] = matchPatrolItems(devices, [{ ...alarm, cleared: true }],
      ["dismissed", "verified", "tuning_applied"].map(status => ({ ...advice, status })), true);
    expect(closed?.kind).toBe("clear");
    expect(closed).not.toHaveProperty("prescriptionId");
  });

  it("不分摊项目空间级策略，不凭设备名或其他设备的 ID 关联记录", () => {
    const items = matchPatrolItems(devices, [{ ...alarm, originatorId: "outside", deviceId: "d1" }], [
      { siteId: "plant", deviceName: "一号机", status: "pending" },
      { ...advice, deviceId: "outside", deviceName: "二号机" },
    ], true);
    expect(items.map(i => i.kind)).toEqual(["clear", "clear"]);
  });

  it("项目空间归属冲突时不展示其他范围的详情或待办链接", () => {
    const [item] = matchPatrolItems(devices, [{ ...alarm, siteId: "campus" }],
      [{ ...advice, siteId: "campus" }], true);
    expect(item?.kind).toBe("unknown");
    expect(item).not.toHaveProperty("prescriptionId");
    expect(item?.reason).not.toContain(advice.title);
    expect(item?.reason).not.toContain(alarm.type);
  });

  it("分页或接口缺数仅保留已证实的待办和未解除告警", () => {
    const items = matchPatrolItems([...devices, { id: "d3" }], [alarm],
      [{ ...advice, deviceId: "d2" }], false);
    expect(items.map(i => i.kind)).toEqual(["alert", "advice", "unknown"]);
  });

  it("非布尔解除标记和未知处方状态不推断为告警或无待办", () => {
    const items = matchPatrolItems(devices, [{ ...alarm, cleared: "false" }],
      [{ ...advice, deviceId: "d2", status: "unrecognized" }], true);
    expect(items.map(i => i.kind)).toEqual(["unknown", "unknown"]);
  });
});
