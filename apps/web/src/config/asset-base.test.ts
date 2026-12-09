import { describe, expect, it } from "vitest";
import {
  ASSET_PREFIXES,
  assetUrl,
  assetUrlWithBase,
  isAbsoluteUrl,
} from "./asset-base";

/**
 * 静态资源基址（2026-12-04）。
 *
 * <h2>这组用例保护的是什么</h2>
 *
 * <p>这一层是「为搬到腾讯云 COS 分桶做准备」而加的，但它的**首要约束是
 * 默认行为完全不变**。所以最关键的用例是第一条：没配环境变量时，
 * `assetUrl` 必须逐字节返回原路径。
 *
 * <p>如果将来有人把「默认空」改成「默认某个 CDN」，这组用例会立刻红 ——
 * 那正是我们要的，因为那会让所有本地开发和交付环境集体 404。
 */

describe("assetUrlWithBase", () => {
  it("基址为空时原样返回（默认行为不变）", () => {
    for (const path of [
      "/models/tianjiao.glb",
      "/template-packs/tpl-chiller-unit/SKILL.md",
      "/docs/30RBRQ065-750VHS-manual.pdf",
      "/seed/tb-visual-seed.json",
      "/dictionaries/metrics.dictionary.json",
    ]) {
      expect(assetUrlWithBase(path, "")).toBe(path);
    }
  });

  it("全局基址拼接到白名单前缀", () => {
    expect(assetUrlWithBase("/models/tianjiao.glb", "https://cos.example.com")).toBe(
      "https://cos.example.com/models/tianjiao.glb",
    );
    expect(assetUrlWithBase("/seed/tb-visual-seed.json", "https://cos.example.com")).toBe(
      "https://cos.example.com/seed/tb-visual-seed.json",
    );
    expect(
      assetUrlWithBase("/dictionaries/metrics.dictionary.json", "https://cos.example.com"),
    ).toBe("https://cos.example.com/dictionaries/metrics.dictionary.json");
  });

  it("基址带尾斜杠不会拼出双斜杠", () => {
    expect(assetUrlWithBase("/models/a.glb", "https://cos.example.com///")).toBe(
      "https://cos.example.com/models/a.glb",
    );
  });

  it("分桶覆盖优先于全局基址", () => {
    const out = assetUrlWithBase("/models/a.glb", "https://global.example.com", {
      "/models": "https://bucket-models.example.com",
    });
    expect(out).toBe("https://bucket-models.example.com/models/a.glb");
  });

  it("没被分桶覆盖的前缀仍用全局基址", () => {
    const out = assetUrlWithBase("/docs/a.pdf", "https://global.example.com", {
      "/models": "https://bucket-models.example.com",
    });
    expect(out).toBe("https://global.example.com/docs/a.pdf");
  });

  /*
   * 下面两条是**安全边界**，不是风格问题。
   *
   * `/api/energy/topology-assets?objectKey=…` 是模型下载接口，需要
   * `X-Authorization` 头。送去 CDN 会 401/403，且错误信息会误导排查方向
   * （看起来像文件不存在，实际是鉴权头丢了）。
   */
  it("白名单外的路径（/api/…）原样返回", () => {
    const api = "/api/energy/topology-assets?objectKey=topology%2Fx%2Finbox%2Fa.glb";
    expect(assetUrlWithBase(api, "https://cos.example.com")).toBe(api);
  });

  it("绝对 URL 不被加前缀", () => {
    for (const url of [
      "https://platform.example.com/api/x.glb",
      "//cdn.example.com/x.glb",
      "data:image/svg+xml;base64,AAAA",
      "blob:https://app/1234",
    ]) {
      expect(assetUrlWithBase(url, "https://cos.example.com")).toBe(url);
    }
  });

  it("前缀必须按路径段匹配，不能误伤同前缀名的兄弟目录", () => {
    /* `/models-backup/a.glb` 不属于 `/models` 前缀 */
    expect(assetUrlWithBase("/models-backup/a.glb", "https://cdn.example.com")).toBe(
      "/models-backup/a.glb",
    );
  });

  it("空前缀本身（/models）也算该前缀", () => {
    expect(assetUrlWithBase("/models", "https://cdn.example.com")).toBe(
      "https://cdn.example.com/models",
    );
  });

  it("空路径返回空", () => {
    expect(assetUrlWithBase("", "https://cdn.example.com")).toBe("");
  });
});

describe("isAbsoluteUrl", () => {
  it("识别协议、协议相对、data、blob", () => {
    expect(isAbsoluteUrl("https://x/y")).toBe(true);
    expect(isAbsoluteUrl("http://x/y")).toBe(true);
    expect(isAbsoluteUrl("//x/y")).toBe(true);
    expect(isAbsoluteUrl("data:text/plain,x")).toBe(true);
    expect(isAbsoluteUrl("blob:abc")).toBe(true);
  });

  it("站点相对路径不是绝对地址", () => {
    expect(isAbsoluteUrl("/models/x.glb")).toBe(false);
    expect(isAbsoluteUrl("models/x.glb")).toBe(false);
  });
});

describe("assetUrl（读环境的包装）", () => {
  it("测试环境没配 VITE_ASSET_BASE → 与改造前完全一致", () => {
    /*
     * 这条是整组用例的核心。测试环境没有 .env，`import.meta.env` 里
     * 没有 VITE_ASSET_BASE*，所以必须原样返回。
     */
    expect(assetUrl("/models/tianjiao.glb")).toBe("/models/tianjiao.glb");
    expect(assetUrl("/docs/a.pdf")).toBe("/docs/a.pdf");
    expect(assetUrl("/seed/tb-visual-seed.json")).toBe("/seed/tb-visual-seed.json");
    expect(assetUrl("/dictionaries/metrics.dictionary.json")).toBe(
      "/dictionaries/metrics.dictionary.json",
    );
    expect(assetUrl("/api/x")).toBe("/api/x");
  });

  it("白名单覆盖六个静态目录", () => {
    expect([...ASSET_PREFIXES]).toEqual([
      "/models",
      "/sites",
      "/template-packs",
      "/docs",
      "/seed",
      "/dictionaries",
    ]);
  });
});
