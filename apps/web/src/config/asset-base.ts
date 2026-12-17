/**
 * 静态资源基址（2026-12-04）。
 *
 * <h2>为什么需要这一层</h2>
 *
 * <p>目前 `/models` `/sites` `/template-packs` `/docs` 都是**站点相对路径**，
 * 由同域的 `energy-static` 容器承接。将来要搬到腾讯云 COS，
 * 而且是**分桶存储** —— 模型、图片、模板包可能落在三个不同的桶（甚至不同域名）。
 *
 * <p>如果没有这一层，搬家时要做两件危险的事：
 * <ol>
 *   <li>改十几处硬编码字符串；</li>
 *   <li>重写库里已经存好的场景文档（`modelUrl: "/models/x.glb"`）。</li>
 * </ol>
 * 第二件尤其糟：存量数据一旦改错，用户打开大屏就是白屏，且无法回滚。
 *
 * <h2>设计约束（改这里之前先读完）</h2>
 *
 * <ol>
 *   <li><b>默认空 → 行为完全不变</b>。没配环境变量时，`assetUrl("/models/x.glb")`
 *       必须原样返回，与改造前逐字节一致。</li>
 *   <li><b>只在 fetch 点应用</b>。场景文档、db 记录、模板清单里存的
 *       **仍是站点相对路径** —— 那是可移植的配置，不是运行时地址。</li>
 *   <li><b>前缀白名单</b>。只有登记过的前缀会被改写。
 *       `/api/...`（尤其是 `/api/energy/topology-assets?objectKey=…` 这种
 *       模型下载接口）绝不能被送去 CDN —— 它需要鉴权头，CDN 上没有。</li>
 *   <li><b>绝对 URL 原样返回</b>。平台已经给出 `https://…` 或 `//cdn…` 时，
 *       再拼前缀会得到 `https://base/https://…`。</li>
 * </ol>
 *
 * <h2>环境变量</h2>
 *
 * ```
 * VITE_ASSET_BASE=https://cos.example.com          # 全局基址
 * VITE_ASSET_BASE_MODELS=https://bucket-a.example.com   # 只覆盖 /models
 * VITE_ASSET_BASE_SITES=https://bucket-b.example.com    # 只覆盖 /sites
 * VITE_ASSET_BASE_TEMPLATE_PACKS=https://bucket-c.example.com
 * ```
 *
 * <p>分桶覆盖优先于全局基址。都为空时全部走站点相对路径。
 *
 * <p>⛔ 不要再把这些值写进 `.env.local` 提交到仓库 —— 它只是地址不是密钥，
 * 但换环境时改错会导致全站图片 404，写进文档比写进仓库安全。
 */

/** 会被基址改写的前缀。新增静态目录时在这里登记，否则 `assetUrl` 不会处理。 */
export const ASSET_PREFIXES = [
  "/models",
  "/sites",
  "/template-packs",
  "/docs",
  "/seed",
  "/dictionaries",
] as const;

export type AssetPrefix = (typeof ASSET_PREFIXES)[number];

/**
 * 读环境变量。
 *
 * <p>包一层 try：`import.meta.env` 由 Vite 注入，
 * 在纯 Node 脚本或某些测试上下文里访问可能抛错。
 * 拿不到就当作「没配」—— 那样会回落到站点相对路径，正是我们要的默认行为。
 */
function readEnv(name: string): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, unknown> }).env;
    const raw = env?.[name];
    return typeof raw === "string" ? raw.trim() : "";
  } catch {
    return "";
  }
}

/** 去掉尾部斜杠（`https://x/` → `https://x`），并合并中间的重复斜杠。 */
function normalizeBase(base: string): string {
  return base.trim().replace(/\/+$/, "");
}

/**
 * 前缀 → 环境变量名。
 *
 * <p>集中在这里，避免「映射表写了三份、改一处忘两处」。
 * `/template-packs` 带连字符，不能走通用规则（会得到 TEMPLATE-PACKS）。
 */
function prefixEnvName(prefix: string): string {
  if (prefix === "/template-packs") return "VITE_ASSET_BASE_TEMPLATE_PACKS";
  return `VITE_ASSET_BASE_${prefix.replace(/^\//, "").replace(/-/g, "_").toUpperCase()}`;
}

/** 全局基址。 */
export function assetBaseUrl(): string {
  /*
   * 优先级：VITE_ASSET_BASE（显式指定，如 COS）> Vite 的 BASE_URL（部署子路径）。
   *
   * <p>`BASE_URL` 由 Vite 根据 `base` 配置自动注入：
   * dev 时为 `/`，`base: "/ngx/"` 构建后为 `/ngx/`。
   *
   * <p>★ 为什么必须读它（2026-12-04）：
   * 3d-ngx 现在通过 nginx 挂在 `/ngx/` 子路径下（静态由 energy-static 直出，
   * 接口仍走 guard-server 的 `/api`），
   * `public/models/*.glb` 实际由服务器从 `/ngx/models/…` 提供。
   * 而本模块拼出的是 `/models/…` 这种**绝对路径**，Vite 不会自动加 base ——
   * 不读 BASE_URL 的话，所有模型、图片、模板包在子路径部署下全部 404，
   * 且开发环境完全看不出问题（dev 的 base 就是 `/`）。
   */
  const explicit = normalizeBase(readEnv("VITE_ASSET_BASE"));
  if (explicit) return explicit;
  const viteBase = normalizeBase(readEnv("BASE_URL"));
  /* `/` 归一后是空串，正好表示「不改写」 */
  return viteBase;
}

/** 某个前缀的基址：分桶变量优先，其次全局，最后空（= 站点相对）。 */
export function assetBaseFor(prefix: string): string {
  return normalizeBase(readEnv(prefixEnvName(prefix))) || assetBaseUrl();
}

/**
 * 是否为「已经可以直接 fetch」的绝对地址。
 *
 * <p>协议相对（`//cdn/x`）也算 —— 浏览器会按当前页面协议补全，
 * 再去拼基址就变成 `https://base//cdn/x`。
 */
export function isAbsoluteUrl(path: string): boolean {
  return /^([a-z][a-z0-9+.-]*:)?\/\//i.test(path) || /^data:/i.test(path) || /^blob:/i.test(path);
}

/**
 * 纯函数版：把站点相对路径拼到给定基址上。便于单测，不读环境。
 *
 * @param path 站点相对路径，如 `/models/x.glb`
 * @param base 基址，空串表示不改写
 * @param prefixBases 按前缀覆盖（分桶）
 */
const STALE_COS_STATIC_URL_RE =
  /^https?:\/\/([^/]+\.cos\.[^/]+)\/(?:ngx\/)?((?:models|sites|template-packs|docs|seed|dictionaries)(?:\/.*)?)$/i;

export function assetUrlWithBase(
  path: string,
  base: string,
  prefixBases: Record<string, string> = {},
): string {
  let raw = String(path ?? "").trim();
  if (!raw) return raw;

  const normalized = normalizeBase(base);
  const cosMatch = STALE_COS_STATIC_URL_RE.exec(raw);
  if (cosMatch?.[1] && cosMatch[2]) {
    const cosHost = cosMatch[1].toLowerCase();
    const isArrearsBucket = cosHost.startsWith("nyws-1253430769.");
    const hasActiveCosBase =
      /\.cos\./i.test(normalized) ||
      Object.values(prefixBases).some((b) => /\.cos\./i.test(String(b ?? "")));
    if (isArrearsBucket || !hasActiveCosBase) {
      raw = `/${cosMatch[2]}`;
    }
  }

  /* 已经能直接 fetch 的地址不动 */
  if (isAbsoluteUrl(raw)) return raw;

  /* 命中分桶覆盖 */
  for (const prefix of ASSET_PREFIXES) {
    const scoped = normalizeBase(prefixBases[prefix] ?? "");
    if (!scoped) continue;
    if (raw === prefix || raw.startsWith(`${prefix}/`)) {
      return `${scoped}${raw}`;
    }
  }

  if (!normalized) return raw;

  /* 只改写白名单前缀。`/api/...` 之类原样返回 —— 见文件头约束 3。 */
  for (const prefix of ASSET_PREFIXES) {
    if (raw === prefix || raw.startsWith(`${prefix}/`)) {
      return `${normalized}${raw}`;
    }
  }
  return raw;
}

/**
 * 静态资源地址。**所有真正要 fetch 静态文件的地方都走这里。**
 *
 * <p>不适用于：写入场景文档的值、`/api/...` 接口、已经带绝对协议的 URL。
 * 这三类调用会被原样返回（前者是设计意图，后两类是白名单与绝对地址规则）。
 */
export function assetUrl(path: string): string {
  const prefixBases: Record<string, string> = {};
  for (const prefix of ASSET_PREFIXES) {
    const scoped = normalizeBase(readEnv(prefixEnvName(prefix)));
    if (scoped) prefixBases[prefix] = scoped;
  }
  return assetUrlWithBase(path, assetBaseUrl(), prefixBases);
}

/**
 * 将 COS 静态资源解析桥挂载到宿主 Window（及同源 3D iframe contentWindow），
 * 供 `public/twin-api-bridge-v3.js` 与 `public/twin-visual-v3.html` 在首次请求前直接消费。
 */
export function installGlobalAssetUrlBridge(targetWin?: Window | null): void {
  const win = (targetWin ?? (typeof window !== "undefined" ? window : null)) as
    | (Window & {
        __NGX_ASSET_BASE?: string;
        __NGX_ASSET_URL?: (rawPath: string) => string;
      })
    | null;
  if (!win) return;
  try {
    win.__NGX_ASSET_BASE = assetBaseUrl();
    win.__NGX_ASSET_URL = assetUrl;
  } catch {
    /* ignore cross-origin or frozen window */
  }
}
