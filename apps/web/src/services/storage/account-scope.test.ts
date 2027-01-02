import { beforeEach, describe, expect, it, vi } from "vitest";

const cleared: string[] = [];
const deletedAssets: string[][] = [];

vi.mock("./db", () => {
  const table = (name: string) => ({ clear: vi.fn(async () => { cleared.push(name); }) });
  const assets = [
    { id: "baseline-1", metadata: { baseline: true, source: "baseline" } },
    { id: "public-1", metadata: { source: "public" } },
    { id: "upload-1", metadata: { source: "platform" } },
    { id: "upload-2" },
  ];
  return {
    db: {
      scenes: table("scenes"),
      versions: table("versions"),
      prefs: table("prefs"),
      devices: table("devices"),
      assets: {
        filter: (fn: (a: (typeof assets)[number]) => boolean) => ({
          primaryKeys: async () => assets.filter(fn).map((a) => a.id),
        }),
        bulkDelete: vi.fn(async (ids: string[]) => { deletedAssets.push(ids); }),
      },
      transaction: async (_mode: string, _tables: unknown, fn: () => Promise<void>) => fn(),
    },
  };
});

import {
  ACCOUNT_SCOPE_KEY,
  clearAccountScopeOnLogout,
  ensureAccountScope,
} from "./account-scope";

function memoryStorage(seed: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(seed));
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => { map.delete(k); },
    setItem: (k, v) => { map.set(k, String(v)); },
  };
}

describe("本机缓存按账号隔离", () => {
  beforeEach(() => {
    cleared.length = 0;
    deletedAssets.length = 0;
  });

  it("首次登记只记身份，不清草稿", async () => {
    const storage = memoryStorage({ "3dvisual.hmiScreens.v1": "{}" });
    expect(await ensureAccountScope({ username: "Tenant@126.com" }, storage)).toBe(false);
    expect(storage.getItem(ACCOUNT_SCOPE_KEY)).toBe("tenant@126.com");
    expect(storage.getItem("3dvisual.hmiScreens.v1")).toBe("{}");
    expect(cleared).toEqual([]);
  });

  it("同一账号就算角色字段不同也不清", async () => {
    const storage = memoryStorage({ [ACCOUNT_SCOPE_KEY]: "tenant@126.com" });
    expect(await ensureAccountScope({ username: "tenant@126.com", role: "tenant", customerId: "c1" }, storage)).toBe(false);
    expect(cleared).toEqual([]);
  });

  it("换账号时清掉草稿和上传模型，保留内置模型", async () => {
    const storage = memoryStorage({
      [ACCOUNT_SCOPE_KEY]: "a@x.com",
      "3dvisual.hmiScreens.v1": "{}",
      "ngx.theme": "dark",
    });
    expect(await ensureAccountScope({ username: "b@x.com" }, storage)).toBe(true);
    expect(cleared.sort()).toEqual(["devices", "prefs", "scenes", "versions"]);
    expect(deletedAssets).toEqual([["upload-1", "upload-2"]]);
    expect(storage.getItem("3dvisual.hmiScreens.v1")).toBeNull();
    expect(storage.getItem("ngx.theme")).toBe("dark");
    expect(storage.getItem(ACCOUNT_SCOPE_KEY)).toBe("b@x.com");
  });

  it("没有登录名时不动任何数据", async () => {
    const storage = memoryStorage({ [ACCOUNT_SCOPE_KEY]: "a@x.com" });
    expect(await ensureAccountScope({ role: "tenant" }, storage)).toBe(false);
    expect(cleared).toEqual([]);
  });

  it("退出登录清理并忘掉身份", async () => {
    const storage = memoryStorage({ [ACCOUNT_SCOPE_KEY]: "a@x.com", "3dvisual.savedConfigs.v1": "{}" });
    await clearAccountScopeOnLogout(storage);
    expect(storage.getItem(ACCOUNT_SCOPE_KEY)).toBeNull();
    expect(storage.getItem("3dvisual.savedConfigs.v1")).toBeNull();
    expect(cleared.length).toBe(4);
  });
});
