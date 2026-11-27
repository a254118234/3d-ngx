# 界面骨架与样式规格（可直接复制）

> 对应 `SKILL.md` 第三、五节。这里给的是**能直接粘的 DOM 结构与 CSS 片段**，
> 不是描述。数值全是本项目实测值。

---

## 一、`index.html` 整体骨架

顺序很重要：`#app` 里依次是 加载遮罩 → HUD → 左面板 → 右面板 → 工具条 → 底部 → 图例 → 浮层。

```html
<body>
  <div id="app">
    <canvas id="scene"></canvas>

    <!-- ① 加载遮罩（最高层） -->
    <div id="loading-screen">
      <div class="load-inner">
        <div class="load-logo">
          <span class="load-ring"></span>
          <span class="load-glyph">❄</span>
        </div>
        <h1 class="load-title">冷热源机房</h1>
        <p class="load-sub">DIGITAL TWIN · REAL-TIME 3D</p>
        <div class="load-bar"><i id="load-bar-fill"></i></div>
        <div class="load-meta">
          <span id="load-status">正在初始化渲染引擎…</span>
          <span id="load-pct">0%</span>
        </div>
        <p id="load-tip" class="load-tip">首次加载模型解析时间较长，请耐心等待</p>
      </div>
    </div>

    <!-- ② 顶栏 HUD -->
    <header id="hud">
      <div class="hud-left">
        <div class="hud-mark">❄</div>
        <div class="hud-titles">
          <h1 id="brand-title">冷热源机房<span class="hud-dot"></span></h1>
          <p id="brand-sub">冷热源系统数字孪生</p>
        </div>
      </div>

      <div class="hud-center">
        <div id="look-group" class="seg-group">
          <button class="seg on" data-look="solid">实体</button>
          <button class="seg" data-look="glass">透明</button>
          <button class="seg" data-look="cut">剖面</button>
        </div>
        <div id="theme-group" class="seg-group">
          <button class="seg on" data-theme="dark">深色</button>
          <button class="seg" data-theme="light">浅色</button>
        </div>
      </div>

      <div class="hud-right">
        <div id="source-badge" class="badge badge-loading" title="模型数据来源">
          <i class="badge-dot"></i><span id="source-text">模型加载中</span>
        </div>
        <span id="fps-badge" class="fps-badge" title="实时帧率 / 渲染批次">FPS <b id="fps">—</b></span>
        <div id="clock" class="clock">--:--:--</div>
        <button id="btn-legend" class="icon-btn" title="图例" aria-expanded="false">◈</button>
        <button id="btn-guide" class="icon-btn" title="操作引导">?</button>
      </div>
    </header>

    <!-- ③ 左侧：设备列表 -->
    <aside id="panel-left" class="panel">
      <div class="panel-head">
        <h2 class="panel-title"><i class="tick"></i>设备列表</h2>
        <button class="panel-toggle" data-target="panel-left" title="折叠">‹</button>
      </div>
      <div class="list-tools">
        <div id="list-tabs" class="tabs"></div>
        <input id="list-search" type="search" placeholder="搜索设备名称 / 型号 / 编号…" autocomplete="off" />
      </div>
      <ul id="device-list" class="device-list"></ul>
      <div class="list-foot">
        <span id="list-count">共 0 台设备</span>
        <button id="btn-locate" class="link-btn">⌖ 点击定位</button>
      </div>
    </aside>

    <!-- ④ 右侧：设备详情 -->
    <aside id="panel-right" class="panel panel-detail">
      <div class="panel-head">
        <h2 class="panel-title"><i class="tick"></i>设备详情</h2>
        <button class="panel-toggle" data-target="panel-right" title="折叠">›</button>
      </div>
      <div id="detail-empty" class="detail-empty">…未选择设备…</div>
      <div id="detail-body" class="detail-body" hidden>
        <div class="detail-hero">
          <div id="detail-icon" class="detail-icon">❄</div>
          <div class="detail-titles">
            <h3 id="detail-title">—</h3>
            <p id="detail-model" class="detail-model">—</p>
          </div>
        </div>
        <div class="detail-badges">
          <span id="detail-badge" class="status-badge">—</span>
          <span id="detail-cat" class="cat-badge">—</span>
        </div>
        <div id="detail-metrics" class="metrics"></div>
        <p id="detail-desc" class="detail-desc">—</p>

        <h4 class="section-title">技术参数</h4>
        <table id="detail-params" class="param-table"></table>

        <div class="detail-actions">
          <button id="detail-focus" class="btn btn-primary">聚焦查看</button>
          <button id="detail-iso" class="btn">隔离显示</button>
        </div>

        <!-- ★ 运行状态必须在按钮行【下方】 -->
        <div class="detail-section detail-runtime">
          <h4 class="section-title">运行状态</h4>
          <div id="detail-runtime" class="runtime-btns"></div>
          <p class="runtime-hint">切换后模型上的<b>风扇启停</b>与<b>状态灯颜色</b>会立即同步</p>
        </div>
      </div>
    </aside>

    <!-- ⑤ 顶部工具条（默认收起，悬停滑下） -->
    <div id="toolbar">
      <div id="view-presets" class="preset-group"></div>
      <span class="tool-sep"></span>
      <button id="btn-rotate" class="tool" title="自动旋转 (R)"><i>⟳</i><b>自转</b></button>
      <button id="btn-labels" class="tool active" title="显示标注 (L)"><i>◎</i><b>标注</b></button>
      <button id="btn-flow" class="tool active" title="管线流动 (F)"><i>⇢</i><b>水流</b></button>
      <button id="btn-reset" class="tool" title="复位视角 (0)"><i>⌂</i><b>复位</b></button>
      <button id="btn-fullscreen" class="tool" title="全屏 (Enter)"><i>⛶</i><b>全屏</b></button>
    </div>

    <!-- ⑥ 底部：控制 / 状态 / 指标（可收起） -->
    <div id="dock">
      <button id="dock-tab" class="dock-tab" type="button" title="收起 / 展开底部面板" aria-expanded="true"><i></i></button>

      <div id="ctrl-row" class="dock-row">
        <span class="dock-label">设备控制</span>
        <button id="btn-start" class="ctrl-btn ctrl-on" title="让选中设备进入运行状态"><i>▶</i><b>启动</b></button>
        <button id="btn-stop" class="ctrl-btn ctrl-off" title="让选中设备停止"><i>■</i><b>停止</b></button>
        <span id="ctrl-target" class="ctrl-target">未选中设备</span>
      </div>

      <div id="state-row" class="dock-row">
        <span class="dock-label">运行状态</span>
        <div id="state-btns" class="state-btns"></div>
      </div>

      <div id="kpi-row" class="dock-row kpi-row">
        <div class="kpi"><span class="kpi-label">运行设备</span><span class="kpi-value" id="stat-online">—</span></div>
        <div class="kpi"><span class="kpi-label">设备总数</span><span class="kpi-value" id="stat-total">—</span></div>
        <div class="kpi"><span class="kpi-label">系统告警</span><span class="kpi-value" id="stat-alarm">—</span></div>
        <div class="kpi"><span class="kpi-label">总冷负荷</span><span class="kpi-value" id="stat-load">—</span></div>
      </div>
    </div>

    <!-- ⑦ 图例（默认收起） -->
    <div id="legend" class="legend is-hidden">
      <h4>图例</h4>
      <ul id="legend-list"></ul>
      <div class="legend-foot"><span id="draw-calls">—</span></div>
    </div>

    <!-- ⑧ 浮层 -->
    <div id="toast" class="toast"><span id="toast-text"></span></div>
    <div id="hover-tip" class="hover-tip"><b id="hover-name"></b><span id="hover-meta"></span></div>
    <div id="label-layer" class="label-layer"></div>
    <div id="guide-card" class="guide-card" hidden>…操作引导…</div>
  </div>

  <script type="importmap">{ "imports": { "three": "./vendor/three.module.js",
    "three/addons/": "./vendor/addons/" } }</script>
  <script type="module" src="./js/main.js"></script>
</body>
```

---

## 二、关键 CSS（按模块）

### 2.1 分段按钮组（顶栏 实体/透明/剖面、深色/浅色）

```css
.seg-group {
  display: flex; align-items: center; gap: 2px;
  padding: 3px; border-radius: 11px;
  border: 1px solid var(--line-soft);
  background: rgba(8, 14, 22, 0.46);
}
.seg {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 5px 11px; border: 1px solid transparent; border-radius: 8px;
  background: transparent; color: var(--text-2);
  font-size: 12px; font-family: inherit; cursor: pointer;
  transition: all .18s ease;
}
.seg.on {
  color: #04121a; font-weight: 600;
  background: linear-gradient(135deg, #22d3ee, #2dd4bf);
  box-shadow: 0 4px 14px -6px rgba(34, 211, 238, .8);
}
```

### 2.2 面板（左右通用）

```css
.panel {
  position: absolute;
  top: calc(var(--hud-h) + 18px);
  bottom: var(--panel-bottom);
  z-index: var(--z-panel);
  width: var(--panel-w);
  display: flex; flex-direction: column; min-height: 0;
  border-radius: var(--radius);
  border: 1px solid var(--line);
  background: linear-gradient(180deg, rgba(15,23,36,.84) 0%, rgba(10,16,26,.76) 100%);
  backdrop-filter: var(--blur); -webkit-backdrop-filter: var(--blur);
}
#panel-left  { left: var(--gap);  animation: panelInLeft .72s cubic-bezier(.22,.61,.36,1) .08s both; }
#panel-right { right: var(--gap); width: var(--panel-w-r);
               bottom: calc(var(--panel-bottom) + var(--legend-h) + 12px);
               --accent: #22d3ee; }

/* ★ 折叠态：右侧必须补 ID 版，否则缩不回去 */
.panel.collapsed { bottom: auto; width: auto; max-width: 62vw; }
.panel.collapsed > :not(.panel-head) { display: none !important; }
.panel.collapsed .panel-head { border-bottom-color: transparent; padding: 9px 12px; }
.panel.collapsed .panel-toggle { transform: rotate(180deg); }
#panel-right.collapsed { width: auto; bottom: auto; }
```

### 2.3 列表项

```css
.device-item {
  display: flex; align-items: center; gap: 9px;
  padding: 9px 12px; cursor: pointer;
  border-left: 3px solid transparent;
  background: rgba(255,255,255,.01);
  transition: background .16s ease, border-color .16s ease;
}
.device-item:hover { background: rgba(34,211,238,.07); }
.device-item.selected {
  border-left-color: var(--accent);
  background: rgba(34,211,238,.1);
}
.dev-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--c); box-shadow: 0 0 8px var(--c); }
.dev-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dev-name  { font-size: 12.5px; line-height: 1.4; color: var(--text);
             overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dev-model { font-size: 11px; color: var(--text-3); }
.dev-state { font-size: 10.5px; padding: 2px 7px; border-radius: 6px;
             color: var(--c); border: 1px solid color-mix(in srgb, var(--c) 40%, transparent);
             background: color-mix(in srgb, var(--c) 14%, transparent); }
```

### 2.4 参数表 / 按钮行 / 运行状态

```css
.param-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.param-table th { text-align: left; font-weight: 400; color: var(--text-3); padding: 7px 0; }
.param-table td { text-align: right; padding: 7px 0; color: var(--text);
                  border-bottom: 1px dashed var(--line-soft); }
.param-table td b { font-weight: 600; }
.param-table td i { font-style: normal; font-size: 10px; color: var(--text-3); margin-left: 3px; }

/* 按钮行：不是吸底，因此不要深色遮挡背景 */
#detail-body .detail-actions {
  position: relative !important;
  bottom: auto !important;
  margin-top: 2px; padding: 10px 0 6px;
  display: grid; grid-template-columns: 1fr 1fr; gap: 8px;
  background: none !important;
  box-shadow: none !important;
}
.btn { height: 34px; display: inline-flex; align-items: center; justify-content: center;
       border-radius: var(--radius-sm); border: 1px solid var(--line);
       background: rgba(255,255,255,.03); color: var(--text-2); font-size: 12px; cursor: pointer; }
.btn-primary { color: #04121a; font-weight: 600; border-color: transparent;
               background: linear-gradient(135deg, #22d3ee, #2dd4bf); }

.runtime-btns { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 6px; }
.runtime-btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 5px 11px; border-radius: 8px; border: 1px solid var(--line-soft);
  background: rgba(148,163,184,.07); color: var(--text-2);
  font-size: 12px; font-family: inherit; cursor: pointer;
  transition: all .16s ease;
}
.runtime-btn i { width: 7px; height: 7px; border-radius: 50%;
                 background: var(--c); box-shadow: 0 0 8px var(--c); }
.runtime-btn.on {
  color: #fff; border-color: var(--c);
  background: color-mix(in srgb, var(--c) 58%, transparent);
  box-shadow: 0 0 16px -4px var(--c);
}
```

### 2.5 顶部工具条（悬停滑下）

```css
#toolbar {
  position: absolute; top: calc(var(--hud-h, 64px) + 8px);
  left: 50%; z-index: var(--z-toolbar);
  display: flex; align-items: center; gap: 8px;
  padding: 8px 10px; border-radius: 16px;
  border: 1px solid var(--line); background: var(--glass);
  backdrop-filter: var(--blur);

  /* ★ 关键：原入场动画 animation ... both 会锁死 transform，必须先掐掉 */
  animation: none !important;
  transform: translate(-50%, calc(-100% - var(--hud-h, 64px) - 12px));
  opacity: 0; pointer-events: none;
  transition: transform .3s cubic-bezier(.22,.61,.36,1), opacity .22s ease;
}
#toolbar.hot { transform: translate(-50%, 0); opacity: 1; pointer-events: auto; }
```

### 2.6 底部面板 + 收起把手

```css
/* ★ 不要写 position —— 原值是 absolute，写 relative 会整块跑到页面顶部 */
#dock {
  position: absolute; left: 50%; bottom: 14px;
  transform: translateX(-50%);
  z-index: var(--z-toolbar, 40);
  display: flex; flex-direction: column; gap: 7px;
  padding: 10px 16px 11px; border-radius: 16px;
  border: 1px solid var(--line); background: var(--glass);
  backdrop-filter: var(--blur);
  transition: transform .34s cubic-bezier(.22,.61,.36,1);
}
#dock.is-down { transform: translate(-50%, calc(100% - 18px)) !important; }

.dock-tab {
  position: absolute; top: -10px; left: 50%; transform: translateX(-50%);
  width: 46px; height: 16px; padding: 0;
  display: flex; align-items: center; justify-content: center;
  border-radius: 9px; border: 1px solid var(--line);
  background: linear-gradient(180deg, rgba(15,23,36,.96), rgba(10,16,26,.92));
  cursor: pointer; z-index: 4;
}
.dock-tab i {
  width: 7px; height: 7px; border-radius: 50%;
  background: var(--c-cyan); box-shadow: 0 0 9px var(--c-cyan);
  transition: transform .3s ease;
}
#dock.is-down .dock-tab i { transform: rotate(180deg) scale(1.15); }
```

### 2.7 图例（默认收起）

```css
#legend.is-hidden { display: none !important; }
#legend:not(.is-hidden) { animation: legendIn .24s cubic-bezier(.22,.61,.36,1) both; }
@keyframes legendIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
```

### 2.8 设备标签（3D 投影）

```css
.label-layer { position: absolute; inset: 0; pointer-events: none; z-index: var(--z-label); }
.label3d {
  position: absolute; transform: translate(-50%, -100%);
  padding: 4px 9px; border-radius: 8px;
  border: 1px solid rgba(34,211,238,.3);
  background: rgba(8,14,22,.86);
  backdrop-filter: blur(8px);
  transition: opacity .2s ease;
  pointer-events: none; white-space: nowrap;
}
.label3d-name { font-size: 12px; color: var(--text); }
.label3d-meta { font-size: 10px; color: var(--text-3); }
/* ★ 隐藏必须 !important：JS 每帧写内联 opacity 做距离淡出 */
.label3d.hide { opacity: 0 !important; pointer-events: none !important; }
```

---

## 三、浅色主题覆盖（必须写 `!important`）

原样式里大量文字用 **ID 选择器**写死了浅色（如 `#panel-left .dev-name{color:#E8F4FF}`），
specificity 高于 `html[data-theme="light"] .dev-name`，**不加 `!important` 压不住**。

```css
html[data-theme="light"] #panel-left .dev-name,
html[data-theme="light"] #panel-left .panel-title,
html[data-theme="light"] #detail-title,
html[data-theme="light"] #brand-title,
html[data-theme="light"] .kpi-value,
html[data-theme="light"] .param-table td { color: #12202e !important; }

html[data-theme="light"] .dev-model,
html[data-theme="light"] #brand-sub,
html[data-theme="light"] .clock,
html[data-theme="light"] .param-table th { color: #55677a !important; }

html[data-theme="light"] #panel-left,
html[data-theme="light"] #panel-right {
  background: rgba(255,255,255,.84) !important;
  backdrop-filter: blur(16px) !important;
}
html[data-theme="light"] #hud,
html[data-theme="light"] #toolbar,
html[data-theme="light"] #dock { background: rgba(255,255,255,.9) !important; }
```

**验证办法**：切浅色后逐个面板截图看，不要只看"主体"——**顶栏右上角的 FPS/时钟/图标按钮最容易漏**。

---

## 四、Z 轴层级（照抄，别乱改）

```
canvas 0 → 暗角 2 → 标签 5 → 面板 30 → 图例 35 → 工具条 40 → 引导卡 50 → 顶栏 60 → toast 70 → 提示 90 → 加载遮罩 200
```

---

## 五、响应式断点

| 断点 | 变化 |
|---|---|
| `≤1440px` | 左 282 / 右 302，gap 16 |
| `≤1180px` | 侧面板自动折叠成窄条；顶栏 FPS 徽章隐藏 |
| `≤760px` | 侧面板变为底部抽屉；工具条全宽 |

**注意**：`autoCollapseForNarrow()` 只在用户**没手动操作过**面板时才自动折叠（`state.userToggledPanel`）。
