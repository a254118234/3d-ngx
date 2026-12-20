// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOAD_TIMEOUT_MS } from "../../constants/load-timeout";
import { riskCalendarPath } from "../diagnosis/RiskCalendarLink";
import { parseRiskFocus, RiskLocation } from "./RiskLocation";

const sceneId = "12222222-3333-4444-8888-012345678901";
const siteId = "12222222-3333-4444-8888-012345678902";
const deviceId = "12222222-3333-4444-8888-012345678903";
const date = "2026-12-18";
const focus = { sceneId, siteId, deviceId, date };

describe("设备诊断与三维定位", () => {
  it("只接受一次且明确的设备定位请求，返回路径固定到风险日历", () => {
    expect(parseRiskFocus(sceneId, new URLSearchParams({ siteId, focusDeviceId:deviceId, date }))).toEqual(focus);
    expect(parseRiskFocus(sceneId, new URLSearchParams({ focusDeviceId:deviceId }))).toMatchObject({deviceId});
    for (const suffix of ["&siteId=wrong", "&focusDeviceId=" + siteId, "&siteId=" + siteId + "&siteId=" + siteId]) {
      expect(parseRiskFocus(sceneId,new URLSearchParams("focusDeviceId=" + deviceId + suffix))).toBeNull();
    }
    expect(parseRiskFocus("other",new URLSearchParams({focusDeviceId:deviceId}))).toBeNull();
    expect(riskCalendarPath({siteId,deviceId:"../unsafe"})).toBeNull();
    expect(riskCalendarPath({siteId,deviceId,date:"2026-02-30",at:Date.parse("2026-02-28T16:05:00Z")}))
      .toBe("/ai-expert/calendar?siteId=" + siteId + "&deviceId=" + deviceId + "&date=2026-03-01");
  });

  const iframe = document.createElement("iframe");
  const container = document.createElement("div");
  let root: ReturnType<typeof createRoot>;
  let consume = vi.fn();
  const post = vi.fn();
  const fetch = vi.fn();
  const render = async (props: Partial<Parameters<typeof RiskLocation>[0]> = {}) => {
    await act(async () => root.render(createElement(RiskLocation, {
      focus, consume, frame:{current:iframe}, active:true,
      sceneId, ready:sceneId, activeScene:sceneId, activeSite:siteId, ...props,
    })));
  };
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
    document.body.append(iframe);
    iframe.contentWindow!.postMessage = post;
    root = createRoot(container);
    consume = vi.fn();
    fetch.mockResolvedValue(Response.json({items:[{id:sceneId}]}));
    vi.stubGlobal("fetch", fetch);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    iframe.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("等模型就绪，再经受权接口确认，拒绝外部、不相关和过期回执，消费一次定位", async () => {
    await render({ready:undefined});
    expect(fetch).not.toHaveBeenCalled();
    await render();
    expect(fetch).toHaveBeenCalledWith("/api/energy/ai-expert/scenes?siteId=" + siteId + "&deviceId=" + deviceId,
      expect.objectContaining({method:"GET"}));
    expect(post).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      type:"3d-visual-scene-cmd",cmd:"focus-device",deviceId,sceneId,siteId,
    }),window.location.origin);
    const ack = (origin=window.location.origin,source=iframe.contentWindow,extras={}) =>
      window.dispatchEvent(new MessageEvent("message", { origin, source,
        data:{...post.mock.calls[0]![0], type:"3d-visual-focus-result",status:"focused",...extras} }));
    ack("https://example.invalid");
    ack(undefined, window);
    ack(undefined,undefined,{requestId:"stale"});
    ack(undefined,undefined,{siteId:deviceId});
    expect(consume).not.toHaveBeenCalled();
    await act(async () => {ack();});
    await render({focus:null});
    expect(container.textContent).toContain("已定位设备");
    expect(container.querySelector("a")!.getAttribute("href")).toEqual(riskCalendarPath(focus));
    ack();
    expect(consume).toHaveBeenCalledOnce();
    await render({focus:null,activeSite:deviceId});
    expect(container.textContent).toBe("");
  });

  it("未发布、撤绑、无权限时不发送任何场景命令", async () => {
    fetch.mockResolvedValueOnce(Response.json({items:[]}));
    await render();
    expect(post).not.toHaveBeenCalled();
    expect(consume).toHaveBeenCalledOnce();
    expect(container.textContent).toContain("无法核实");
    fetch.mockResolvedValueOnce(Response.json({}, {status:403}));
    await render({focus:{...focus}});
    expect(post).not.toHaveBeenCalled();
  });

  it("等待期间切换项目空间会废弃尚未返回的绑定查询", async () => {
    let release!: (response:Response) => void;
    fetch.mockImplementationOnce(() => new Promise<Response>(resolve => { release=resolve; }));
    await render();
    await render({activeSite:deviceId});
    await act(async () => release(Response.json({items:[{id:sceneId}]})));
    expect(consume).toHaveBeenCalledOnce();
    expect(post).not.toHaveBeenCalled();
  });

  it("模型超时仍保留原日历入口，延迟就绪不会触发定位", async () => {
    vi.useFakeTimers();
    await render({ready:undefined,activeScene:undefined,activeSite:undefined});
    await act(async () => {await vi.advanceTimersByTimeAsync(LOAD_TIMEOUT_MS);});
    expect(container.textContent).toContain("定位超时");
    expect(container.querySelector("a")!.getAttribute("href")).toEqual(riskCalendarPath(focus));
    await render({focus:null});
    expect(consume).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
  });
});
