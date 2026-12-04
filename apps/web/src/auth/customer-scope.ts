
/** 平台用于「未归属客户」的空 UUID，不是一个可管理的真实客户。 */
export const PLATFORM_NULL_CUSTOMER_ID = "13814000-1dd2-11b2-8080-808080808080";

/**
 * 全零 UUID —— **租户级登录态下的 customerId 就是它**。
 *
 * <p>实测（2026-12-03）：租户管理员登录后，JWT 里的 `customerId`
 * 不是 null，而是 `00000000-0000-0000-0000-000000000000`。
 * `packages/data-adapter/src/guard-provider.ts:68` 也有同样的说明。
 *
 * <p>⚠️ 这串值以前**没被当成空值**，后果是：
 * `customerScopePath()` 把它当成真实客户，生成了
 * `/customers/00000000-…/scenes` 这样的路由，进入后
 * `GET/PUT /api/energy/customers/00000000-…/default-scene` 一律 404
 * （平台里根本不存在这个客户）。
 */
export const ZERO_UUID_CUSTOMER_ID = "00000000-0000-0000-0000-000000000000";

export const LAST_CUSTOMER_STORAGE_KEY = "idt-3d-ngx-last-customer";

/**
 * 所有「不等于真实客户」的 id。
 *
 * <p>两套并存是历史原因：TB 内核用 `13814000-…` 表示 NULL_UUID，
 * 而租户身份的 JWT 又用全零 UUID。两个都得认，漏一个就会把它
 * 当成可管理的客户。
 */
const NON_CUSTOMER_IDS: ReadonlySet<string> = new Set([
  PLATFORM_NULL_CUSTOMER_ID,
  ZERO_UUID_CUSTOMER_ID,
]);

/**
 * 是否是一个**可管理的真实客户 id**。
 *
 * <p>这是全部「客户作用域」判断的唯一入口 —— `usableCustomerId`、
 * `resolveTenantCustomerId`、`customerScopePath` 全部走它。
 * 所以只需要在这里把空值识别全，路由与请求就不会再拿假 id 发出去。
 */
export function isUsableCustomerId(id?: string | null): id is string {
  const value = (id ?? "").trim();
  if (!value) return false;
  return !NON_CUSTOMER_IDS.has(value.toLowerCase());
}

export function usableCustomerId(id?: string | null): string | undefined {
  return isUsableCustomerId(id) ? id : undefined;
}

function defaultStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function readLastCustomerId(storage?: Storage | null): string | undefined {
  try {
    const value = defaultStorage(storage)?.getItem(LAST_CUSTOMER_STORAGE_KEY);
    return usableCustomerId(value);
  } catch {
    return undefined;
  }
}

export function writeLastCustomerId(id: string, storage?: Storage | null): void {
  if (!isUsableCustomerId(id)) return;
  try {
    defaultStorage(storage)?.setItem(LAST_CUSTOMER_STORAGE_KEY, id);
  } catch {
    /* 私密模式写不进也不要打断跳转 */
  }
}

/** 租户票里的空/公共客户不算已选；有刚才明确选过的真实客户时用它。 */
export function resolveTenantCustomerId(sessionCustomerId?: string | null, storage?: Storage | null): string | undefined {
  return usableCustomerId(sessionCustomerId) ?? readLastCustomerId(storage);
}
