import { db } from "./db";

/**
 * 本机缓存按账号隔离（可用整改第三阶段）。
 *
 * 同一台电脑换账号登录时，上一个账号的场景草稿、上传模型和 2D 草稿
 * 不能留给下一个账号看到，也不能覆盖它从平台读到的数据。
 * 平台才是权威数据，清掉本机副本后打开大屏会重新从平台读取。
 *
 * 内置基准模型（baseline / public）不属于任何账号，保留以免重复下载几十 MB。
 */

/** 与 `@idt/hmi-core/draft` 的 DRAFT_DB_NAME 一致；不直接引用，避免启动时加载 2D 内核。 */
export const HMI_DRAFT_DB_NAME = "hmi-process-studio";

export const ACCOUNT_SCOPE_KEY = "ngx.accountScope.v1";

/** 随账号清理的 localStorage 键。外观偏好（主题等）不在此列。 */
export const ACCOUNT_LOCAL_KEYS = [
  "3dvisual.hmiScreens.v1",
  "3dvisual.savedConfigs.v1",
  "ngx.cockpit.platformTitles.v1",
];

export interface AccountIdentity {
  role?: string;
  username?: string;
  customerId?: string;
}

export function accountScopeId(identity: AccountIdentity): string | null {
  const username = identity.username?.trim();
  if (!username) return null;
  // 只用登录名：启动时会分别从会话缓存和平台连接读身份，两边的角色、客户字段
  // 可能一边有一边没有，拼进来会被误判成“换了账号”，每次打开都清一遍草稿。
  return username.toLowerCase();
}

function isSharedAsset(metadata: Record<string, unknown> | undefined): boolean {
  return metadata?.baseline === true || metadata?.source === "baseline" || metadata?.source === "public";
}

function deleteIndexedDb(name: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve();
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}

/** 清掉属于当前账号的本机数据。 */
export async function clearAccountScopedData(storage: Storage | null = safeLocalStorage()): Promise<void> {
  for (const key of ACCOUNT_LOCAL_KEYS) {
    try {
      storage?.removeItem(key);
    } catch {
      /* 受限环境 */
    }
  }
  try {
    await db.transaction("rw", [db.scenes, db.versions, db.prefs, db.devices, db.assets], async () => {
      await Promise.all([db.scenes.clear(), db.versions.clear(), db.prefs.clear(), db.devices.clear()]);
      const owned = await db.assets.filter((asset) => !isSharedAsset(asset.metadata)).primaryKeys();
      await db.assets.bulkDelete(owned);
    });
  } catch {
    /* IndexedDB 不可用时没有可清的数据 */
  }
  await deleteIndexedDb(HMI_DRAFT_DB_NAME);
}

/**
 * 登录身份和上次记录的不同就清理本机数据，返回是否清理过。
 *
 * 第一次记录（升级后首次打开）只登记不清理，避免老用户升级就丢草稿。
 */
export async function ensureAccountScope(
  identity: AccountIdentity,
  storage: Storage | null = safeLocalStorage(),
): Promise<boolean> {
  const next = accountScopeId(identity);
  if (!next || !storage) return false;
  let previous: string | null = null;
  try {
    previous = storage.getItem(ACCOUNT_SCOPE_KEY);
  } catch {
    return false;
  }
  if (previous === next) return false;
  if (previous) await clearAccountScopedData(storage);
  try {
    storage.setItem(ACCOUNT_SCOPE_KEY, next);
  } catch {
    /* 受限环境 */
  }
  return Boolean(previous);
}

/** 退出登录：清理本机数据并忘掉身份，下一个登录的人从干净状态开始。 */
export async function clearAccountScopeOnLogout(storage: Storage | null = safeLocalStorage()): Promise<void> {
  await clearAccountScopedData(storage);
  try {
    storage?.removeItem(ACCOUNT_SCOPE_KEY);
  } catch {
    /* 受限环境 */
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}
