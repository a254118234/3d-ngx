import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ENGINE_HTML = path.resolve(__dirname, "../../public/twin-visual-v3.html");

describe("三维运行态统一 API 超时护栏", () => {
  const html = fs.readFileSync(ENGINE_HTML, "utf8");

  it("所有运行态 API 请求具备可取消的默认超时", () => {
    expect(html).toContain("const API_DEFAULT_TIMEOUT_MS = 15000");
    expect(html).toContain("const controller = new AbortController()");
    expect(html).toContain("signal: controller.signal");
    expect(html).toContain("请求超时");
  });

  it("调用方可以覆盖超时并保留外部取消信号", () => {
    expect(html).toContain("Number(opts.timeoutMs) || API_DEFAULT_TIMEOUT_MS");
    expect(html).toContain("const externalSignal = opts.signal");
    expect(html).toContain("externalSignal?.removeEventListener");
  });
});
