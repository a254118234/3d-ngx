import { describe, expect, it, vi } from "vitest";

vi.mock("../asset/assetService", () => ({
  readAssetBuffer: vi.fn(async () => new ArrayBuffer(8)),
  attachRemoteAsset: vi.fn(async () => undefined),
}));

import { ensurePlatformModel } from "./platform-model-upload";

const base = { id: "a1", name: "新机房.glb", type: "glb", url: "blob:x", status: "ready", createdAt: "", updatedAt: "" } as never;
const platform = { siteId: "site-1", topologyId: "topo-1" } as never;

describe("ensurePlatformModel", () => {
  it("本机新模型上传平台并返回新 objectKey", async () => {
    const requestForm = vi.fn(async () => ({ kind: "glb", objectKey: "topology/t/new.glb", fileName: "新机房.glb" }));
    const ref = await ensurePlatformModel(base, platform, undefined, { requestForm } as never);
    expect(requestForm).toHaveBeenCalledTimes(1);
    expect(ref?.objectKey).toBe("topology/t/new.glb");
  });

  it("已在平台的模型直接复用，不重复上传", async () => {
    const requestForm = vi.fn();
    const ref = await ensurePlatformModel({ ...(base as object), metadata: { objectKey: "k1" } } as never, platform, undefined, { requestForm } as never);
    expect(ref?.objectKey).toBe("k1");
    expect(requestForm).not.toHaveBeenCalled();
  });

  it("上传失败时返回 null 并提示，调用方据此清掉旧引用", async () => {
    const warn = vi.fn();
    const requestForm = vi.fn(async () => { throw new Error("网络断开"); });
    const ref = await ensurePlatformModel(base, platform, warn, { requestForm } as never);
    expect(ref).toBeNull();
    expect(warn.mock.calls[0]?.[0]).toContain("发布大屏时会再次上传");
  });
});
