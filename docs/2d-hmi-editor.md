# 2D 工艺组态（原 2d-ngx）合并说明

> 2026-12-03。记录 2D 工艺组态编辑器并入 3D 平台的**结构决策**与**踩过的坑**。
> 改这块代码前请先读完第 2 节（三个机制性约束）。

---

## 1. 结构

```
apps/web/src/features/hmi-editor/      ← 2D 编辑器的 UI 层（原 components/sites）
  hmi.css                              ← 原 globals.css，已剥离 shadcn 层
  HmiEditorPage.tsx                    ← 路由入口，只负责 import hmi.css + 渲染 StudioShell
  components/                          ← 27 个组件，Tailwind 类名逐字保留
  api/platform.ts                      ← 场站 / 设备 / 指标位号（直连平台）

apps/web/public/sites/                 ← 素材库，231 个文件 / 52MB
  ui-assets/    150 个（背景 47MB 占大头、按钮、边框、图标、标签、SVG 图标）
  process/       46 个动画图标
  inline/all/    33 个内联图形（数据面板、按钮、胶囊…）

packages/hmi-core/                     ← 15,352 行纯逻辑（原 src/lib/sgue）
  src/{model,pipeline,project-json,…}.ts
  types/                               ← 生成的 .d.ts（不入库）

apps/web/src/auth/adopt-session-from-url.ts  ← 从 URL 接管平台身份

路由：/studio/hmi/:hmiId?               ← app-routes.tsx，RequireTenant + lazy
```

### 为什么 hmi-core 单独成包

- 它几乎不依赖 React（24 个文件里只有 4 处 hook），也没有任何 DOM/Next 依赖；
- 独立成包后，2D 编辑器和将来的「工艺图预览 / 导出」可以共用，不必复制；
- 用 `./xxx` 深路径导出（`@idt/hmi-core/model`），与原来的 `@/lib/sgue/model`
  **1:1 对应**，迁移时只改了 import 前缀，零语义改动。

### 为什么 hmi-editor 不单独成包

它依赖 `@/core/vfsClient`、`@/stores/useStudioBusStore` 这些 apps/web 内部别名。
做成包就得把那几个接口抽出来注入，改动面远大于收益。放在 feature 目录下即可。

---

## 2. 三个必须知道的机制

### 2.1 hmi-core 的类型检查走 `.d.ts` 屏障

`apps/web/tsconfig.json` 里有一条映射：

```json
"@idt/hmi-core/*": ["../../packages/hmi-core/types/*"]
```

tsc 因此只读**生成的类型声明**，不会用 apps/web 的严格选项重新检查 15,352 行实现。

**为什么需要**：`tsconfig.base.json` 开了 `noUncheckedIndexedAccess`，而 hmi-core 的代码
在一个未开启该选项的工程里开发、验证过。开启后会凭空多出 137 处「possibly undefined」
—— 全部是 `arr[i]` 形态，不是真 bug。要么逐处加 137 个 `!`（噪音且可能掩盖真问题），
要么让两边严格度各自成立。选了后者。

**代价**：改了 hmi-core 的导出签名后，必须重新生成声明，否则 apps/web 看到的是旧类型：

```bash
pnpm build:types        # 或在根目录 pnpm typecheck 会自动先跑这一步
```

`packages/hmi-core/types/` 已在 `.gitignore`，不随代码入库 —— 正是为了让「忘重建」
表现为明确的编译失败，而不是静默用旧类型。

### 2.2 Tailwind 的隔离靠「分层 + 按需加载」

`hmi.css` 头部的三条 import 是有意为之，**不要改成 `@import "tailwindcss"`**：

```css
@import "tailwindcss/theme.css";
@import "tailwindcss/preflight.css" layer(hmi-base);   /* ← 进层 */
@import "tailwindcss/utilities.css";                    /* ← 不进层 */
```

- **preflight 进 `layer(hmi-base)`**：CSS 规范规定未分层样式优先于所有分层样式，
  而 `antd/dist/reset.css` 是未分层的 ⇒ **antd 天然赢过 preflight**。
  这就是「Tailwind 不会把 antd 的 button 背景重置成透明」的机制保证。
- **utilities 不进层**：2D 的控件大量用 `text-[#e0e9f4]` 这类工具类，而 antd 有
  `input, button { color: inherit }` 这样的元素级 reset。utilities 若也在层里会被压住
  ⇒ 2D 界面全花。不放进层后，工具类是 class（特异性 0,1,0），自然高过元素（0,0,1）。

另外 `HmiEditorPage` 由 `lazy()` 引用，所以这份 CSS 只在进入 `/studio/hmi` 时才加载，
**不进 3D 大屏的首屏 bundle**。构建产物里能看到它独立成 `HmiEditorPage-*.css`。

⛔ 不要把 `hmi.css` 改到 `main.tsx` 里全局 import。

#### `@source` 必须限定扫描范围

```css
@source "./**/*.{ts,tsx}";
@source not "../../../node_modules";
@source not "../../../public";
```

Tailwind 4 默认扫描项目根。3D 工程根下有 57MB 的 `public/`（GLB、PDF）和 pnpm 的
符号链接迷宫，**实测会让 `tailwindcss-oxide` 的原生扫描器跑到 99% CPU 且永不结束**
（`sample` 采样全是它，两分钟未完成）。限定后构建 7 秒。

新增会用到 Tailwind 类的目录时，记得同步加 `@source`，否则那段样式**静默不生成**
（不报错，页面上就是没样式）。

### 2.3 rem 基准必须固化（最容易踩、症状最像「没生效」的一条）

Tailwind 的间距 / 字号 / 圆角**全部是 rem**。而 3d-ngx 的设计系统把根字号设成了 13px：

```css
html, body, #root { font-size: var(--ngx-fs-body) }   /* = 13px */
```

2d-ngx 原版根字号是 16px。直接合并的后果是 **2D 界面整体缩到 81.25%**：

```
                    合并初期      原版 2d-ngx
工具栏高度           36px      →   44px
工具栏按钮           22.75px   →   28px
gap-3 间距           9.75px    →   12px
画布区               786×649   →   786×632（高度差来自 hmi.css 外的工具栏）
```

修法写在 `hmi.css` 的 `@theme` 块里 —— **把用到的 theme 变量按 16px 基准固化成 px**：

```css
@theme {
  --spacing: 4px;        /* 原 0.25rem */
  --text-xs: 12px;       /* 原 0.75rem */
  --radius-lg: 8px;
  /* …共 22 个变量 */
}
```

固化后 rem 变成 px 常量，不再受根字号影响，2D 恢复绝对尺寸，而 3D 的 13px 一行没动。

#### ⛔ 这个 `@theme` 的位置不能动

它必须**紧跟 `@import "tailwindcss/theme.css"`、排在 preflight / utilities 之前**。

实测把它写在文件后半段时，Tailwind **不处理它**：`@theme` 被原样输出到产物 CSS，
浏览器当作未知 at-rule 直接忽略 —— 表现是「改了 CSS、dev 也热更了，
但 `getComputedStyle(html).getPropertyValue('--spacing')` 还是 0.25rem」，
极易误判成缓存问题。判据：产物里若还能 grep 到 `@theme` 字样，就是没被处理。

同理，用 `:root:root {}` 手工提高特异性也**不能**修 Tailwind 生成的 `calc()` 工具类，
因为 `gap-3` 在构建期就算好了 `calc(var(--spacing) * 3)`，只改变量不重算工具类里的
`--text-*--line-height` 之类派生值。

#### 新增 rem 工具类时怎么办

`@theme` 里只固化了当前用到的 22 个变量。以后在 2D 界面里新增 `w-96`（container）、
`text-6xl` 这类**没固化过**的类，仍会按 13px 缩水。两种处理：

1. 在 `@theme` 里补一条对应 px 值（推荐，一次到位）；
2. 或改用任意值写法（`w-[384px]`），不经过 rem。

判据永远是**同一视口下和原版比几何**，见第 4 节的对比方法。

---

## 3. 后端：只有一个（guard-server）

**3d-api（Python/FastAPI）已废弃，不再使用。** guard-server 是 3D 与 2D 的唯一后端。

开发环境的代理配置在 `apps/web/vite.config.ts`，目标地址来自 `.env.local`：

```bash
# .env.local（不入库）
VITE_TB_BASE_URL=https://43.143.117.44     # 腾讯云交付环境
# 本机跑 guard-server 时改成 http://127.0.0.1:8090，不必改 vite.config.ts
```

两个必须保留的代理选项：

- `ws: true` —— 遥测走 `ws://host/api/ws`。漏了会表现为「页面有数但实时性变差、
  每 3 秒还在轮询」，很难联想到是代理没转发升级请求。
- `secure: false` —— 腾讯云用自签证书（`NYWS Local CA`）。Node 侧代理默认拒绝，
  表现为「登录一直失败」。**只对这一条代理放行**，不是全局
  `NODE_TLS_REJECT_UNAUTHORIZED=0`（那会把本进程所有 HTTPS 一起降级）。

## 3.1 身份与取数

2D 编辑器不再有自己的后端代理（原来那套 Next route handler 随合并一起没了）。
改为与 3D 一致的**浏览器直连平台**：

```
组件 → api/platform.ts → fetch("/api/energy/...") 带 X-Authorization: Bearer <jwt>
```

身份从 `useStudioBusStore((s) => s.auth)` 取 —— 那是 3D 的单一真相源
（`ClosedLoopStudioPage` 用同一个 store 的 `setRole` 同步会话）。

### 3.1 URL 凭证接管（`adopt-session-from-url.ts`）

guard-server 的菜单项勾 `setAccessToken` 后，打开时会把当前登录者的 JWT 拼进地址：

```
https://host/studio/hmi?accessToken=<jwt>&refreshToken=<rt>
```

`adoptSessionFromUrl()` 在 `AppProviders` 里、`restoreGuardConnection()` **之前**调用：

1. 解析 URL 里的 accessToken / refreshToken；
2. **先** `history.replaceState` 抹掉地址栏（即使后续失败，凭证也不残留）；
3. 用 token 调 `/api/auth/user` 问出 username（`connectGuard` 要求该字段）；
4. `connectGuard({ apiBase:"/api", username, token, refreshToken })`。

**accessToken 不落任何持久存储** —— `guard-session.ts` 头部的约定是硬性的；
refreshToken 按既有约定写 sessionStorage。

无参数时是空操作（幂等），本地直接打开页面不受影响。

### 3.2 `api/platform.ts` 为什么没塞进 vfsClient

`vfsClient.ts` 只封装 3D 场景用到的端点。场站/设备/指标是 2D 作图才需要的，
放一起只会让那个文件继续膨胀。两者形状一致（入参 auth、抛 HTTP 错误）。

---

## 3.2 端到端验收（2026-12-03 首次验收）

> 这一节是**合并当时**的记录。同日晚些时候又做了全量复核（第 4 节）。
> 两节里的场站名不一致（这里「生产园区 / 办公园区」，第 4 节「三相园区·平台演示中心」），
> 原因是**云端租户下的演示数据换过**，不是代码问题 —— 以第 4 节为准。

用 headless Chrome + CDP 在真实腾讯云环境跑过一遍，全部通过：

| 项 | 结果 |
| --- | --- |
| 登录 | `tenant@126.com` → 跳转 `/customers` |
| 2D 编辑器挂载 | `main.studio` 出现，5 个 rail 入口齐全 |
| 平台面板 | 「已连接 · TENANT_ADMIN · 全租户视野」，场站=生产园区/办公园区 |
| 设备清单 | 23 / 23，无错误 |
| 放置到画布 | 「已添加 天骄-PLC网关·生产园区」，状态栏 6→7 台设备 |
| 管线工具 | 点击后激活态正确 |
| 属性面板 | 选中对象后显示导出选项与属性 |
| 保存工程 JSON | 产出 21,504 字节（与原工程字节数一致） |
| antd 未被污染 | 有/无 hmi.css 两页 computed style 逐属性对比，完全一致 |
| 运行时异常 | 0 |

### 踩到的竞态（已修）

`auth` 在挂载后很快变一次（store 初始 token 为 null → `setRole` 写入真实 token），
于是两个 `loadSites` 并发，先发的那个必然 401，会把后发成功的结果**覆盖**成红字。
修法：`PlatformLibrary` 里加请求序号，过期响应不写状态。

## 3.3 场站 / 分组 / 设备绑定（2026-12-03，客户明确要求）

> 客户原话：「无论是 3d 还是 2d 可视化都是要和场站或者和场站里的分组绑定，
> 然后选择设备绑定时候也是对应场站或分组下面的设备」。

### 三级结构

```
场站（energyIsSite = true 的资产）
 └─ 分组（用能分项 / 区域 / 用能性质 / 空间位置，四个维度之一）
     └─ 设备（Contains 关系挂在分组下）
```

### 2D 侧实现

| 环节 | 取数 |
| --- | --- |
| 场站 | `GET /api/energy/visible-sites`，筛 `energyIsSite` |
| 分组 | `GET /api/energy/topologies/scope-options?siteId=&viewType=` |
| 场站设备 | `GET /api/energy/site-devices?siteId=` |
| 分组设备 | `GET /api/relations/info/from/ASSET/{groupId}` 取设备 id，与场站设备求交 |

分组的四项视图（`item` / `area` / `nature` / `space`）里，**物理结构视图没有分组维度**
（`dimension: false`）—— 此时分组下拉整块隐藏，而不是给一个空下拉。

**为什么不改 Java**：`site-devices` 只支持场站级过滤，没有分组参数；但 TB 内核的关系接口
本来就按资产树组织，拿它取分组设备是零成本的。加后端参数反而要多维护一套。

### 3D 侧实现

3D 早就有 `document.platform.roots`（分组根数组），但**设备候选只按场站收窄**。
本次补上分组这一层：

- `RealtimeDeviceQuery` 加 `roots?: string[]`
- `listRealtimeDevicesFrom` 里与场站集合求交
- `device.store` 从 `platform.roots` 透传

多个分组取**并集**（勾两个分项时想看这两块的合集，交集通常是空）。

### 绑定信息存在哪

**不写进工程 JSON** —— 那份 JSON 的契约是「能被原工艺站打开」，加顶层字段就破坏了。
绑定信息跟着平台资产走（`additionalInfo` 的 `siteId` / `siteName` / `groupId` /
`groupName` / `viewType`）。

代价：本地导出的 JSON 文件**不带**绑定（换台机器打开本地文件时绑定会丢）。
这是有意的取舍 —— 要跨设备，用「保存到平台」。

### ★ 两端绑定模型的差异（2026-12-03 代码核对，**尚未统一**）

两端都满足「按场站 / 分组收窄设备」，但**存储载体和多根能力不同**，
后面要做「一套绑定两端共用」时必须先处理这里：

| | 2D 平台图纸 | 3D 场景 |
| --- | --- | --- |
| 载体 | TB 资产 `additionalInfo` | 场景 JSON / 拓扑卡的 `platform` |
| 字段 | `siteId` / `siteName` / `groupId` / `groupName` / `viewType` | `siteId` / `viewType` / `roots[]` / `rootNames[]` |
| 分组数 | **单分组**（`groupId`） | **多根**（`roots[]`，取并集） |
| 契约位置 | `features/hmi-editor/api/projects.ts`（`PlatformProject.binding`） | `packages/shared-types/src/scene.ts` 的 `ScenePlatformRef` + `packages/scene-schema/src/index.ts` 的 `platformSchema` |

`platformSchema` 用 zod，**未声明的字段会被 strip 掉且不报错** —— 往 3D 场景里加绑定字段
必须同时改 `ScenePlatformRef` 和 `platformSchema` 两处（注释里已踩过 `customerId` 的坑）。

两端共用的**只有业务概念**（场站 → 分组 → 设备，`Contains` 关系挂在分组下），
取数接口是同一个 guard-server，但**互不读取对方的绑定记录**。

若要把 2D 图纸升级成「多分组」，最小改动是把 `binding.groupId` 扩成 `groupIds[]`，
并在 `fetchPlatformScopeOptions` / `filterDevicesByGroup` 上调成并集 —— 语义与 3D 的
`roots` 对齐。这是产品决策，不要擅自改 2D 的 `additionalInfo` 结构（列表页在读它）。

## 4. 审计与验收记录（2026-12-03 全量复核）

### 4.1 源码逐文件对照：2d-ngx 的 61 个 src 文件去哪了

| 类别 | 数量 | 结论 |
| --- | --- | --- |
| `src/lib/sgue/**` | 24 | 全部 → `packages/hmi-core/src/`，逐文件 sha256 比对，仅 2 个文件因改路径/别名有差异 |
| `src/components/sites/**` | 27 | 全部 → `features/hmi-editor/components/`，文件清单一一对应 |
| `src/components/ui/button.tsx` | 1 | **未迁移**：全项目无引用（死代码，来自 shadcn 脚手架） |
| `src/lib/utils.ts` | 1 | **未迁移**：同上，`cn()` 无引用 |
| `src/app/api/**` | 8 | **未迁移**：Next Route Handler，浏览器端改为直连 guard-server + vite 代理 |

⇒ **没有功能缺失**。所有「看起来少了」的东西都能在上述三类里找到归属。

### 4.2 功能实测清单（浏览器内真实操作，非代码推断）

| 功能 | 验证方式 | 结果 |
| --- | --- | --- |
| 5 个 rail 入口 | 逐个点击，数面板内按钮 | UI 素材 / 工艺 / 图层 / 工程 / 平台 全在 |
| 撤销 / 重做 | Ctrl+Z、Ctrl+Shift+Z，看对象数 12→11→12 | ✓ |
| 素材点卡添加 | 点素材卡，看状态栏文案 | ✓「已添加 主按钮」 |
| 素材拖入画布 | 派发带 `application/hmi-asset` 的 DragEvent，看状态栏 | ✓「已添加 主按钮」（原生 HTML5 DnD，合成 pointer 事件无效） |
| 收藏 | 点星标，读 `localStorage['hmi-ui-favorites']` | ✓ 写入 `["主按钮"]` |
| 导出菜单 | 展开工具栏导出 | SVG / PNG / GIF / MP4 齐全（ZIP 是序列帧内部打包） |
| 草稿恢复 | 查 IndexedDB | `hmi-process-studio` 存在 |
| 属性面板 | 选中对象后看选项卡 | 导出选项卡出现 |
| 右键菜单 | 画布右键 | 仅液体绘制态生效 —— **原站设计**（`CanvasScene.tsx:1215` `if (!liquidArmed) return;`），非缺陷 |
| 运行时异常 | 全程收集 `window.onerror` / console | 0 条 |

### 4.3 像素级几何对比（样式是否忠实的唯一硬判据）

CDP 连 `--remote-debugging-port=9888`，**同视口 1440×900** 分别打开
`http://127.0.0.1:5288/studio/hmi`（合并后）与 `http://127.0.0.1:3000/workbench`（原版），
对同一选择器取 `getBoundingClientRect()`：

```
                  合并后                    原版
main              1440x900              1440x900   ✓
sgue 外壳          830x715               830x715   ✓
画布              786x632               786x632   ✓
工具栏            1440x44               1440x44    ✓
资源面板           258x715               258x715   ✓
面板按钮（逐个数高度）  69 个全等；0 个零尺寸             ✓
```

修复前是 `36 / 786x649 / 40` 等一串偏差，根因见 2.3。
**唯一有意保留的差异**：工程面板多 4 个按钮（刷新 / 打开 / 删除 / 保存到平台），
是本次新增的「平台图纸」功能，不是缺失。

复现已脚本化，**回归时直接跑它，不要再手搓 CDP 脚本**：

```bash
# 1) 两个 dev server：原版 2d-ngx(npm run dev, :3000) + 合并后(npx vite --port 5288)
# 2) 开 Chrome 的 CDP，登录态自己先点好（脚本不代办）
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --remote-debugging-port=9888 --user-data-dir=/tmp/hmi-geo about:blank
# 3) 对比
node scripts/verify-hmi-geometry.mjs \
  --a http://127.0.0.1:5288/studio/hmi --b http://127.0.0.1:3000/workbench
```

输出里 `rootFont(13px vs 16px)` 与 `spacing(4px vs .25rem)` **恒为不同，是预期的** ——
前者是 3d 的设计系统、后者是同一数值的两种写法；脚本把它们单列为「预期不同」，不判失败。
退出码 0 = 其余全部一致。

### 4.4 3D 侧绑定 guard-server 的端到端实测

不经过 UI，直接在页面上下文动态 import 封装层调用（能同时验证「接口 + 过滤」两段）：

```js
const ds = await import('/src/services/device/deviceService.ts');
await ds.listDevices({ siteId });                    // 22 台
await ds.listDevices({ siteId, roots: [groupId] });   // 2 台
// → 智能空开 / 正泰三相电表 DTSD3366D
```

底层接口同口径（场站 23 / 动力分组 3），差额来自 `isRealtimePlatformDevice` 过滤，属预期。

链路各段都有代码对应：

```
scene.document.platform.roots
  → stores/device.store.ts          (siteId/topologyId/customerId/roots 一起透传)
  → services/device/deviceService.ts (listDevices → listRealtimeDevices)
  → data-adapter/list-realtime.ts    (roots 逐个 listGroupDeviceIds，多根取并集，再与 siteId 求交)
  → GET /api/relations/info/from/ASSET/{id}
```

关系接口不可用（400/404）时 `allowed` 保持不变、退化成场站级，**不静默返回空列表** ——
空列表会让人误判「这分组没设备」。

### 4.5 后端接口（腾讯云 https://43.143.117.44，实测返回形状）

| 用途 | 端点 | 返回要点 |
| --- | --- | --- |
| 登录 | `POST /api/auth/login` | `{token(620), refreshToken}` |
| 场站 | `GET /api/energy/visible-sites` | `{restricted, assets:[{id:{entityType,id}, energyIsSite,…}]}` ← id 是嵌套对象 |
| 分组 | `GET /api/energy/topologies/scope-options?siteId=&viewType=item` | 6 个分组：动力/照明/给排水/蒸汽/锅炉/其他 |
| 场站设备 | `GET /api/energy/site-devices?siteId=` | 23 台 |
| 分组设备 | `GET /api/relations/info/from/ASSET/{groupId}` | 关系的 `to` 里筛 `DEVICE` |
| 工程存档 | `GET /api/tenant/assets`、`POST /api/asset`、`SERVER_SCOPE` 属性 | 零 Java 改动 |

---

### 4.6 交互功能实测（2026-12-03 第二轮，CDP 合成事件）

> ⚠️ 方法说明：本轮 headless Chrome 的 `Input.dispatchMouseEvent` **在该实例里完全不投递**
> （连 `click` 计数都是 0，已用页面内监听器证伪）。因此交互用**合成 DOM 事件**
> （`PointerEvent`/`MouseEvent`，`bubbles: true`）触发。React 17+ 在 root 上做事件委托，
> 合成事件能正常走完组件逻辑；但**「浏览器原生 DnD / 真实指针」这一类行为不能靠它证明**，
> 那部分用文件输入（`DOM.setFileInputFiles`）和状态栏文案佐证。判读时请保留这个边界。

| 功能 | 实测手法 | 结果 |
| --- | --- | --- |
| 内联文字编辑 | 双击对象 → `textarea[aria-label="直接编辑画布文字"]` 出现 | ✓ 预填当前文本、尺寸 101×24 与对象精确重合、自动获得焦点 |
| └ 提交 | 改字 → `blur()` | ✓ 编辑器关闭，**属性面板「文字内容」同步变为新值**（证明写进对象模型，不只是 DOM） |
| 撤销 | Ctrl+Z | ✓ `内联编辑提交OK` → 回到上一版文本 |
| 上传素材 | `DOM.setFileInputFiles` 塞入 64×40 PNG | ✓ 对象进画布（18→19），状态栏「已添加 test-upload.png」，渲染 36×22（画布缩放后，比例 64:40 一致） |
| 分组收窄 | 生产园区：整个场站 → 动力 | ✓ **23/23 → 3/23**，设备名与 API 直查一致 |
| 无分组场站 | 办公园区（0 分组） | ✓ 分组下拉退化为只有「（整个场站）」，设备 4/4，无报错 |
| 非场站资产 | 总部（`energyIsSite=false`） | ✓ 不在场站下拉里 —— 该资产 0 设备，本就不是场站 |

**内联编辑的判据**（`CanvasScene.tsx:1585`）：只有 `ui.kind === "text"` 或 `ui.text` 是字符串
才可编辑。双击**按钮/面板类对象不会进编辑态**，这是正确行为，不是失效。

### 4.7 网络层实测（CDP `Network` 域抓包）

**鉴权头是 `X-Authorization: Bearer <jwt>`**，不是 `Authorization`。这点容易搞错：
guard-server 是 ThingsBoard 4.4 内核，TB 的 REST 约定就是 `X-Authorization`。
排查时如果按 `Authorization` 去 grep 会误判成「没带鉴权」。

```
切场站（生产园区 → 办公园区）触发的请求：
  +59ms  /api/energy/site-devices?siteId=…&pageSize=200   X-Auth=有
  +59ms  /api/energy/metric-params?siteId=…&energyOnly    X-Auth=有
  +60ms  /api/energy/topologies/scope-options?siteId=…    X-Auth=有
→ 3 个请求**完全并行**（同一毫秒级），不是串行 waterfall
```

**切分组只发 1 个请求**（`/api/relations/info/from/ASSET/{groupId}`）——
场站设备已经缓存，分组只是在本地按 id 求交，**没有 N+1**。

### 4.8 分页缺口（本轮发现并已修）

`/api/energy/site-devices` 是**分页接口**，`pageSize` 只是「这一页取多少」。
原实现固定 `pageSize: 500` 且**只取一页**：

- 场站设备 > 500 台时，面板会**静默只显示前 500 台**，无报错、无「还有更多」提示；
- `totalElements` 是后端真实总数，所以 UI 会出现「500 / 800」这种分子分母不符，
  但不等于用户能看懂。

**修法**（与 3D 侧 `listSiteDeviceIds` 的写法对齐）：新增 `fetchAllPlatformDevices`，
小页（200）+ 硬上限 50 页，循环跟随 `hasNext`，合并去重后仍返回原结构
（`totalElements` 保持后端真实值，不拿 `data.length` 顶替）。

实测（`pageSize: 5` 强行制造多页）：

```
单页 fetchPlatformDevices({pageSize:5})  → data=5,  hasNext=true,  total=23
全量 fetchAllPlatformDevices({pageSize:5}) → data=23, hasNext=false, total=23
                                          去重后 id 数 = 23（无重复）
```

### 4.9 分组只取一层 —— **已确认为设计口径**（2026-12-03 客户定案）

`filterDevicesByGroup`（2D）与 `listGroupDeviceIds`（3D）都只读
`GET /api/relations/info/from/ASSET/{groupId}` 的**直接**关系，不递归子资产。

客户原话：
> 「2D 和 3D 的分组设备查询都只取一层直接关系，这个可以，子分组也可以创建
> 2d 或 3d 大屏，如果想看子分组的大屏，可以通过点击跳转到子分组大屏」

⇒ **单层查询保持不动**。子分组是独立的绑定单位，不是父分组的设备来源。

#### 为什么这个口径成立（关键事实）

后端 `collectCategoryOptions` 是**真递归**（栈迭代、depth ≤ 16、seen 防环），
把整棵子树**展平**进同一个 options 数组，并给每项附上 `path` 与 `level`：

```
动力                       level=0  path="动力"
  └ 一号车间               level=1  path="动力 / 一号车间"
      └ 空压机             level=2  path="动力 / 一号车间 / 空压机"
```

所以「给子分组单独建大屏」**不需要任何后端改动** —— 它本来就在下拉里。
缺的只是「看得出谁是子级」和「能跳过去」，见 4.11。

⚠️ 一个容易搞错的推论：既然 options 里已经展平了整棵树，
**判断「B 是不是 A 的后代」只需字符串前缀比较**（`b.path.startsWith(a.path + " / ")`），
不需要再发关系请求 —— 也就不会把「设备单层」和「分组层级」两件事混在一起。

### 4.10 3D 多分组并集实测

4 个分组各自直接设备：动力 3 + 照明 1 + 蒸汽 1 + 锅炉 1 = 6 台。实测：

```
listDevices({siteId})                → 22 台（场站级）
listDevices({siteId, roots:[动力]})   →  2 台
listDevices({siteId, roots:[4 个分组]}) → 5 台，去重后仍 5 台
```

差的 1 台是「虚拟三相表·动力电能表」—— 被 `isRealtimePlatformDevice`
（= `!isVirtualPlatformDevice`）过滤掉。虚拟表用于能耗归集，不是物理设备，
不进 3D 实时可视化候选。**这是设计，不是漏算**。

### 4.11 子分组大屏的层级显示与跳转（本轮新增）

客户口径见 4.9。落地两件事：**让层级看得见**、**能点过去**。

#### 前端类型曾是漏的

后端早就在 `scope-options` 里返回 `path` / `type` / `level`，
但前端 `TbScopeOption` 只声明了 `id` / `name` —— 三个字段被**静默丢弃**。
（纯 TS 接口不会 strip，只是代码拿不到，等于白给。）
本轮补齐，与 `@idt/data-adapter` 的 `TopologyScopeOption` 对齐
（3D 那边一直是全的，所以 3D 创建向导早就显示「子分项（动力 / 子分项）」）。

#### 层级怎么显示

| 端 | 做法 | 效果 |
| --- | --- | --- |
| 2D | 下拉选项前加全角空格缩进 + `└` | `　└ 测试子分项` |
| 3D | 括号里跟完整 path（已有实现） | `测试子分项（动力 / 测试子分项）` |

2D 用全角空格是因为原生 `<select>` 的 `<option>` 会折叠普通空格，缩进会失效。

#### 跳转怎么实现

「平台」面板里，选定一个分组后，下方出现 **子分组大屏** 区块，
列出它**后代分组中已经建了图**的那些，点击 → `navigate('/studio/hmi/{id}')`。

判据是两段拼起来的，都不发额外请求：

```
① 是后代吗     b.level > a.level  &&  b.path.startsWith(a.path + " / ")
② 有图吗       projects.some(p => p.binding.groupId === b.id)
```

未选分组（整个场站）时降级为「本场站的大屏」，列出该场站所有已建图的分组。

**排除自己**：当前正在编辑的那张会从列表里剔除 —— 否则点它 URL 不变、
什么也不发生，看起来像坏了（实测确认过这个现象）。

#### 实测记录（造了真实子分组走完整条链路）

造数据：在「动力」下建子分项 `测试子分项`（`POST /api/asset` + `POST /api/relation`），
`scope-options` 立刻返回 `path="动力 / 测试子分项"`、`level=1` ✓

```
1. 打开「动力大屏」            → 分组下拉 = 动力
2. 面板出现「子分组大屏」       → ZZ子分组屏 · 测试子分项 ↗
3. 点击                        → URL 变 /studio/hmi/e0d007e0…
4. 发出的请求                  → 工程 JSON + /api/asset/{id}（取绑定）
5. binding                     → groupId=测试子分项 ✓
6. 分组下拉                    → "　└ 测试子分项" ✓
7. 设备数                      → 0/23（该子分组下确无设备，符合单层口径）
```

测试数据（1 个子分组资产 + 2 张图纸）已全部删除，`scope-options` 回到 6 个扁平分组。

#### 顺带修掉三个真实 bug（都是这轮撞出来的）

> ⚠️ **读完这节务必接着看 4.13。** 下面的 ① 与 ② 只解决了「读不到 / 被自己清掉」，
> 但同一个症状（打开后分组为空）还有**第二个更深的根因** —— 绑定写进来之后又被
> 选场站 effect 清掉。4.13 #1 才是完整修复。这里保留原记录是为了说明排查路径。

**① 从 URL 打开图纸时绑定丢失。**
`/studio/hmi/:hmiId` 的自动加载只读工程 JSON（`hmiProject` 属性），
不读绑定（`additionalInfo`），所以从外部链接进来「平台」面板停在默认场站、分组为空。
→ 新增 `loadHmiProjectBinding`，与工程本体 `Promise.all` 并行取，取不到不阻断打开。

**② `selectSite` 会清空分组。**
`binding.store` 的 `selectSite` 语义是「换场站 → 旧分组 id 无意义 → 清掉」，
但面板初始化时也无条件调它，把刚回填的分组清掉了。
→ 改成：同场站只补 `siteName`（`setBinding`），真换场站才 `selectSite`。

**③ 绑定里 `siteName` 恒为空。**
选场站 effect 里读 `sites` 拿到的是闭包旧值（空数组），而 `sites` 被故意排除在
依赖外（避免重拉设备），于是 `siteLabel` 永远是 `""`。
→ 在 `loadSites` 里直接写（那里 `onlySites` 刚到手），并用 `sitesRef` 兜底。

#### 3D 侧现状（**未加跳转入口，性质不同**）

3D 的绑定是 `platform.roots[]`（**多根**），一个场景可以同时框多个分组，
「子分组」与「场景」不是 1:1，跳转语义因此不明确（跳到哪个子分组？）。
另外 3D 的场景列表在 `customers/:customerId/scenes`，
`studio/scenes` 已重定向 —— 列表本身就能直接进入任意场景。

所以 3D 侧当前**已满足**「子分组可独立建大屏 + 能进去看」，
只是没有「从父场景跳到子场景」的便捷入口。要不要加，取决于是否接受
「多根场景只跳其中一个根」这个歧义 —— 这是产品决策，不是技术障碍。

### 4.12 运营配置（2026-12-03 新增，整合原 3d-api「系统设置」）

原 3d-api 的「系统设置」有三块：**过场动画**、**AI 大模型**、**和风天气**。
迁到 3d-ngx 后统一收进租户控制台的「⚙ 运营配置」，下面是三个子菜单。

```
⚙ 运营配置（src/modules/TenantConsolePanel.tsx）
  ├ 🎬 加载动画   → 复用 SceneTransitionSettingsPanel（本来就有）
  ├ 🤖 AI 模型    → provider / Base URL / Key / Model
  └ 🌤 和风天气   → 数据源 / API Host / Key / 启用开关
```

#### 存储位置没变，所以 guard-server 零改动

全部落在 **`TENANT / SERVER_SCOPE`** 属性里：

```
GET  /api/plugins/telemetry/TENANT/{tid}/values/attributes/SERVER_SCOPE?keys=…
POST /api/plugins/telemetry/TENANT/{tid}/attributes/SERVER_SCOPE
```

这是 ThingsBoard 内核自带的能力，不需要在 Java 侧加任何端点。
3d-api 当年也是写这里（它那侧还有自己的 SQLite 镜像，所以两处都存过）。

#### 双 key 兼容

历史写入用过两套 key，读的时候两个都看，写的时候两个都写：

| 语义 | key A | key B |
| --- | --- | --- |
| 服务商 | `llm_provider` | `provider` |
| 模型 | `llm_model` | `default_text_model` |
| 天气 Host | `qweather_api_host` | `qweather_base_url` |

#### ★ 三个导致「保存一直失败」的真 bug（本轮修复）

**① `tenantId` 是假值，guard-server 直接 400。**

`useStudioBusStore` 的 `tenantId` 默认值就是**字面量 `"tenant-001"`**（mock 时代遗留）。
拼进 URL 后 ThingsBoard 报：

```
400 Invalid UUID string: tenant-001
```

3d-api 时代没暴露，因为它写自己的 SQLite，对 id 格式无所谓。换成真 TB 就必然失败。

→ `vfsClient.ts` 新增 `resolveTenantId()`：**优先从 JWT 的 `tenantId` 取**
（TB 的 token 里就是真 UUID，实测 `709215f0-d2bd-…`），
`auth.tenantId` 仅在形如 UUID 时兜底，否则宁可抛明确错误也不发无效请求。

**② 保存成功却报「Unexpected end of JSON input」。**

TB 的写属性接口成功时返回 **200 + 空 body**，而公共函数 `apiJson` 无条件 `res.json()`。
于是数据明明写进去了，调用方收到异常。

→ `apiJson` 改为先读文本、空体返回 `undefined`。
⚠️ 这是**公共函数**，影响所有调用方，改动时要意识到波及面。

**③ 保存失败没有任何反馈。**

`handleSaveSettings` 没有 try/catch，① 的错误直接变成 unhandled rejection，界面无提示。
→ 补捕获，成功/失败都写进 `notice`。

#### 实测（真实腾讯云，非 mock）

```
读取   → qweather_api_key / llm_model / weather_provider 全部回填
保存   → POST TENANT/709215f0-…/SERVER_SCOPE 200
提示   → ✓ 运营配置已保存到平台（TENANT / SERVER_SCOPE）
读回   → 值一致
```

#### ⚠️ 现状：能存，但还没有消费端

LLM 与天气这两组配置在 3d-ngx 里**只存不用** ——
`grep` 全仓，除表单外没有任何代码读取 `llm_base_url` / `qweather_api_key` 去发请求。
真正消费它们的是原 3d-api（`app/routers/ai_studio.py` 的 `/llm/test`、`/weather/test`）。

保留表单是为了**不丢既有配置、留好落点**。要让它真正生效，需要另做一件事：
在 guard-server 加代理端点（或前端直连，但会暴露 Key）。这是独立任务，不在本次范围。

### 4.13 绑定同步的四个缺陷（2026-12-03 审查+修复）

4.11 的子分组跳转依赖 `binding.groupId` 正确，独立审查发现四处会让
「**界面所见 ≠ 落库的绑定**」的缺口。全部已修并实测。

| # | 缺陷 | 根因 | 后果 |
| --- | --- | --- | --- |
| 1 | 从 URL 打开图纸，分组被清空 | 选场站 effect **无条件** `setGroupId("")`；绑定同时写 site+group 时，跟随 effect 刚设好就被清 | 图对了、分组空了；binding 里其实还有 |
| 2 | 打开无绑定图纸继承旧绑定 | `if (bindingInfo) setBinding(...)`，null 时什么都不做 | 上一张图的绑定残留，接着保存就写给新图 |
| 3 | 保存用陈旧闭包绑定 | `handleSaveToPlatform` 依赖数组缺 `binding` | 改完分组直接保存，写入旧值 |
| 4 | 清空分组不回写 binding | `if (!groupId) { setDevices(...); return; }` 直接返回 | 界面「整个场站」，保存却写旧分组 |

**修法**：
1. 只在 `binding.siteId !== siteId`（真换场站）时才清空分组；
2. 无绑定时 `resetBinding()`；
3. 依赖数组补 `binding`；
4. 清空分组时 `selectGroup("", "")`（先比较再写，避免无谓渲染）。

**实测**（造真实子分组 + 图纸走完整链路）：

```
从 URL 直进  → 分组下拉 "　└ 回归子分项" ✓（修复前是「整个场站」）
切到整个场站 → binding.groupId 同步变空 ✓（修复前保留旧值）
立即保存     → 平台 additionalInfo.groupId = "" ✓（修复前写回旧分组）
```

## 5. 现状与未完成

**已完成并验证**：结构合并、类型零污染、构建隔离、路由挂载、样式像素对齐、
工程存档、场站/分组/设备绑定（2D 与 3D 各自）、内联编辑、撤销、上传素材、
分组收窄、无分组场站边界、鉴权头、请求并行度、分页翻取、
子分组层级显示与跳转、运营配置（动画/AI/天气）读写、绑定同步四缺陷修复
—— tsc 0 错误，测试 97 文件 / 1003 全绿。

**已定案的口径**（不必再问）：

- **分组设备只取一层直接关系**（4.9）。子分组是独立绑定单位，需要时单独建屏、点进去看。
- **AI 404 不处理**，已有优雅降级即可。

**未完成 / 需产品决策**：

1. **3D 侧是否也加「父子场景跳转」（4.11 末）**。3D 已能用子分组建场景、能直接进去；
   没加的是「从父场景跳到子场景」的入口。障碍不是技术，而是 `roots[]` 是多选 ——
   一个场景可能框多个分组，跳转要跳到哪个根，语义得先定。

2. **AI 助手不可用（已明确降级，客户说不必处理）**。原 2d-ngx 的 `/api/ai/chat`、
   `/api/ai/transcribe` 是 Next 服务端代理，合并后无 Next runtime，guard-server 也无对应端点
   ⇒ 404。已做 `AiEndpointUnavailableError` + `aiUnavailable` 状态，输入框禁用、提示清晰、不崩。
   要恢复需反代一个 AI 网关或接平台自己的 AI 端点。

3. **两端绑定模型未统一**（详见 3.3 末的差异表）。2D 单分组、3D 多根，互不读取对方记录。
   要跨端共用绑定需先扩 2D 的 `groupId → groupIds[]`。

4. **2D 编辑器仍无自动化测试**（原项目就是 0 个）。回归只能靠 4.3 的几何对比 + 4.2/4.6 的手工清单。
   要补的话优先补 `packages/hmi-core` 的纯函数（`project-json`、`pipeline`），它们无 DOM 依赖。

5. **图标未统一**。2D 用 `lucide-react`，3D 用 `@ant-design/icons`。客户已明确
   「3d 的 icons 不好，后面要统一替换」，故迁移保留 2D 的 lucide，暂不混用。

6. **`tailwindcss-oxide` 的 `@source` 限制**（见 2.2）。新增目录忘加 `@source` 时样式
   静默不生成，不报错，排查成本高。

7. **运营配置「能存不能用」（4.12 末）**。AI 模型与和风天气的参数已经能正确存取，
   但**没有任何代码消费它们**。要真正生效需在 guard-server 加代理端点
   （`/llm/test`、`/weather/test` 之类），或前端直连（会暴露 Key，不推荐）。

8. **3d-api 是否删除 —— 待决策**。代码层面 3d-ngx 已零依赖（只剩 3 处注释提及），
   删掉不影响构建。**但它不是纯代理**：
   - `app/routers/ai_studio.py` 有 `/llm/test`、`/weather/test` 的真实现（第 7 条缺的消费端）
   - `data/tb_mock.db` 339M，是 TB 的本地 mock（31 资产 / 4 看板 / 462 属性）

   判断口径：如果这三项配置只是「保留现场、以后再接」→ 现在就能删；
   如果指望 AI/天气**现在就能用** → 删了功能就没了。
   建议先留 2-3 周观察，它不在构建链里，留着不碍事。

---

## 6. 交接速查

### 改这块代码前必须知道的六件事

| # | 事项 | 违反后果 | 位置 |
| --- | --- | --- | --- |
| 1 | `@theme` 必须紧跟 theme.css、在 preflight/utilities 之前 | 整块被浏览器忽略，2D 缩水 18.75%，且不报错 | `hmi.css` 2.3 |
| 2 | `main.studio` 上的 `line-height: normal` 不能删 | 工具栏、状态栏等靠行高撑开的盒子变矮 | `hmi.css` 2.3 |
| 3 | `hmi.css` 三条 import 不能合成 `@import "tailwindcss"` | antd 被 Tailwind 重置，或 2D 工具类被压住 | 2.2 |
| 4 | `@source` 必须限定，不能扫全项目 | `tailwindcss-oxide` 99% CPU 卡死 | 2.2 |
| 5 | 改 `hmi-core` 导出签名后要 `pnpm build:types` | apps/web 看到旧类型，编译结果与源码不符 | 2.1 |
| 6 | 拼 tenantId 进 URL 前必须取真实 UUID | `auth.tenantId` 默认是 `"tenant-001"`，TB 直接 400 | 4.12 ① |

### 验证方法速查

```bash
# 类型 + 测试（改任何代码后）
pnpm typecheck
pnpm -r test --run

# 样式是否忠实（需要原版 2d-ngx 在 3000、合并后在 5288、Chrome 开 9888）
node scripts/verify-hmi-geometry.mjs \
  --a http://127.0.0.1:5288/studio/hmi --b http://127.0.0.1:3000/workbench
```

**手工验收最短路径**（约 4 分钟，覆盖主要链路）：

1. 登录 → `/studio/hmi`
2. 左栏「平台」→ 选场站 → 选分组 → 设备数应从「N / N」变成「M / N」（M < N）
3. 「UI 素材」→ 拖一张到画布 → 状态栏出现「已添加 xxx」
4. 双击画布上的文字对象 → 出现虚线编辑框 → 改字 → 点空白 → 右侧「文字内容」同步
5. Ctrl+Z → 文字回退
6. 「工程」→ 保存到平台 → 刷新后「打开」能读回
7. **子分组**：若该场站有子分组（下拉里带 `　└` 缩进）——
   在父分组下保存一张图，切回「平台」→ 应出现「子分组大屏」区块列出子分组已建的图 →
   点击 → URL 变成 `/studio/hmi/{目标 id}`，且分组下拉自动切到该子分组

> 第 7 步需要数据里有子分组。演示环境默认是扁平的（6 个 level=0 分组），
> 造法见 4.11「实测记录」：`POST /api/asset` 建一个 `type=分项` 的资产，
> 再 `POST /api/relation` 用 `Contains` 挂到父分组下。验完记得删。

### 排障对照表

| 症状 | 先查这里 |
| --- | --- |
| 2D 界面整体偏小/偏挤 | `@theme` 是否还在产物里（`grep @theme dist/assets/*.css`） |
| 工具栏/状态栏比原版矮几像素 | `main.studio { line-height }` 是否还在 |
| 某个 Tailwind 类完全没样式 | 该目录是否在 `@source` 范围内 |
| 设备列表比实际少 | 分页（4.8）、分组过滤、`isRealtimePlatformDevice` 是否把虚拟设备滤掉 |
| 选分组后设备没变 | 关系接口是否 200；`filterDevicesByGroup` 是否拿到 DEVICE 关系 |
| 请求 401 | 头名是 `X-Authorization`，不是 `Authorization`（4.7） |
| 分组下拉看不出谁是子级 | 后端 `path`/`level` 是否被前端类型丢掉（4.11） |
| 切换场站后分组被清空 | 这是**设计**（换场站旧分组无意义）；若不该清，查 4.13 #1 的条件判断 |
| 图纸列表里场站名是空 | `loadSites` 里有没有把 `siteName` 写进绑定（4.11 ③） |
| 运营配置保存报 400 `Invalid UUID string` | `tenantId` 用了 `auth.tenantId`（字面量 `tenant-001`），应走 `resolveTenantId()` 从 JWT 取（4.12 ①） |
| 保存成功却提示 `Unexpected end of JSON` | `apiJson` 没容忍 200+空 body（4.12 ②） |
| 从链接打开图纸后分组被清空 | 选场站 effect 是否无条件 `setGroupId("")`（4.13 #1） |
| 改完分组保存，落库还是旧绑定 | `handleSaveToPlatform` 依赖数组缺 `binding`（4.13 #3） |
| 界面「整个场站」但保存写了分组 | 清空分组时没 `selectGroup("", "")`（4.13 #4） |
