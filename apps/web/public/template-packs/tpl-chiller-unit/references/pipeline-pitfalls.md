# 加载管线与 24 个坑（详解版）

> 对应 `SKILL.md` 第二、四、六、八节。这里给每一步的**具体实现要点**和坑的**完整复盘**。

---

## 一、加载管线的 9 个阶段

`js/loader.js` 的 `loadGLBModel()` 按顺序做：

```
① GLB 下载（带百分比进度）
② 移除不要的节点（如柜门开合 swing_door）
③ 设备索引（节点 → 设备 id + 包围盒 + mesh 列表）
④ 材质增强（enhanceMaterial）
⑤ 管道上色（*_pipe 按清单 paint）
⑥ 藏掉 _flow 实体箭头
⑦ 几何合并（按 材质uuid + 设备id）
⑧ 建 AnimationMixer
⑨ 返回 { root, mixer, actions, stats }
```

### ① 下载与进度

```js
loader.load(url, resolve, (evt) => {
  let pct = 0;
  if (evt.total > 0) pct = Math.min(96, Math.round((evt.loaded / evt.total) * 96));
  else if (evt.loaded > 0) pct = Math.min(96, Math.round((evt.loaded / 预估字节) * 96));
  onProgress(pct, '正在加载模型文件');     // ★ 只给百分比，不给 MB
}, reject);
```

**进度分段**（`main.js` 侧）：下载 4~88% → 解析 92% → 就绪 100%。

### ③ 设备索引

```js
// GLB 层级：根 → "设备" → 每台设备一个节点 → xxx_model → 零件
const eq = equipment.find(e => (e.nodeNames || []).includes(child.name));
child.traverse(o => { if (o.isMesh) { o.userData.equipId = eq.id; meshes.push(o); } });
// ★ 包围盒必须在合并前算（合并会把 mesh 移出原节点）
const box = new THREE.Box3().setFromObject(child);
```

### ④ 材质增强（`enhanceMaterial`）

```js
m.envMapIntensity = 0.82;
if (m.metalness > 0.5) m.roughness = Math.max(0.2, m.roughness * 0.9);
else                   m.roughness = Math.min(0.92, m.roughness);

// ★ 不抬亮近黑材质（只在 <0.012 时补一丝丝，防止纯黑没轮廓）
const lum = 0.2126*c.r + 0.7152*c.g + 0.0722*c.b;
if (lum < 0.012) c.multiplyScalar(Math.min(0.012 / (lum || 1), 2));
else if (lum > 0.55) c.multiplyScalar(0.9);   // 亮面稍压，防过曝
```

### ⑦ 几何合并（`mergeStaticGeometry`）

```js
// 分组键：材质 uuid + 设备 id（设备必须能单独隔离，不能跨设备合并）
const key = mat.uuid + '|' + equipId;

// 跳过：多材质槽 / 透明 / 变形目标 / 已保护节点
if (Array.isArray(o.material)) return;
if (mat.transparent && mat.opacity < 0.99) return;
if (isProtected(o)) return;

// ★ 保护集合：clip 名 ∪ 所有动画 channel 的 target 节点名（两者都要！）
for (const clip of clips) {
  protectedNames.add(clip.name);
  for (const track of clip.tracks) {
    const head = track.name.split('.')[0];
    protectedNames.add(head);
  }
}
// track 里可能是 uuid，遍历一次节点翻译成 name
root.traverse(o => { if (trackRefs.has(o.uuid)) protectedNames.add(o.name); });

// 每桶 ≥2 才合并；镜像缩放(det<0) 的不合并（会翻转法线）
```

**合并产物要打标记**（否则隔离/拾取会漏）：
```js
out.name = 'merged:' + b.equipId;
if (b.equipId !== '__env__') out.userData.equipId = b.equipId;
else out.userData.isEnv = true;
```

---

## 二、24 个坑（完整复盘）

### 坑 1｜整个画面「套了一层蓝」

**症状**：深色主题下所有东西都偏青蓝，浅色主题下偏蓝灰。
**根因**：三个叠加 —— ① 青蓝主光 `#BFD8F5` ② 4 个彩色点光（青/橙/靛紫/青绿）③ 自建环境贴图里塞了冷色窗光 `#2F6F96`。
**修法**：全部换成中性白。

```js
new HemisphereLight(0xffffff, 0x8a96a0, 0.55)
new DirectionalLight(0xffffff, 1.3).position.set(-6, 12, 8)
pmrem.fromScene(new RoomEnvironment(), 0.04)   // three 自带，无色偏
// 不加任何点光/轮廓光/补光
```

> 「紫色反光」= 那个靛紫色点光 `#818CF8` 照在地面上。同一个根因。

---

### 坑 2｜浅色主题底座发蓝

**根因**：铺了一块 `110×110` 的地坪平面，浅色下是 `#cfd8e3`（蓝灰）。
**修法**：**删掉地坪**，只留 `GridHelper`，背景色直接露出来（这也是国泰引擎的做法）。

---

### 坑 3｜黑机器被洗成灰色 ⭐

**症状**：磁悬浮离心机、水泵本来应该是黑的，变成了中灰。
**根因**：早期为了「深色背景下看得清」，把近黑材质从 `0.01` 抬到 `0.075`（最多 ×6）。等光照换成中性白以后，这个补偿就变成纯粹的「洗白」。
**修法**：不要抬亮。真要防止纯黑没轮廓，只在 `<0.012` 时补到 `0.012`。

**判断标准**：`dark` 材质应该是 `#1a1d21`（lum≈0.012），不是 `#4a4a4a`（lum≈0.075）。

---

### 坑 4｜拉远就糊（用户描述："是不是有一层什么阴影照的"）

**根因**：三个糊源叠加。
| 源 | 值 | 后果 |
|---|---|---|
| 雾 `FogExp2` | `0.0105` | 40m 处衰减到 84%、60m 只剩 64% |
| Bloom | `strength 0.58 / threshold 0.86` | 亮部大面积溢出 |
| 后处理丢 MSAA | composer RT 默认 `samples: 0` | 边缘全是硬锯齿 |

**修法**：
```js
scene.fog = null;                                    // 或 density ≤0.0035
new UnrealBloomPass(v2, 0.10, 0.45, 0.97);
new EffectComposer(renderer, new WebGLRenderTarget(w, h, {
  type: THREE.HalfFloatType, samples: 4              // ★ MSAA
}));
camera.fov = 35;                                     // 44 太散
```

---

### 坑 5｜模块机只转一个风扇 ⭐

**症状**：标签写"运行"，但一台模块机只有一半风扇在转。
**根因**：几何合并的保护集合**只按 clip 名**。而一个 clip 可能驱动**两个节点**：
```
"模块机7_spin_fan" → 模块机7_spin_fan.rotation
                   → 模块机7_spin_fan_2.rotation     ← 这个名字不在保护集合里，被合并走了
```
于是 `_spin_fan_2` 节点变成空壳，动画照转但屏幕上没有。

**修法**：保护集合取 **所有动画 channel 的 target 节点名**（不只是 clip 名）。
**验证**：遍历所有 `*spin_fan*` 节点，检查 `children.length`（应该都 > 0）。

---

### 坑 6｜隔离后平台还在 ⭐

**两个原因叠加**：
1. **合并后原 mesh 引用失效** —— `deviceMap.info.meshes` 存的是合并前的原 mesh，它们已经被移出场景，设 `visible=false` 没有任何效果。真正渲染的是 `merged:<equipId>`。
2. **屋面平台不在 modelRoot 里** —— 它是 `buildStructure()` 单独生成、直接 `scene.add()` 的 `structure` 组。

**修法**：
```js
// ① 按每个 mesh 自己的 equipId 遍历整棵树
this.root.traverse(o => {
  if (!o.isMesh) return;
  const eid = o.userData?.equipId;
  if (eid == null) o.visible = !isolatedId;
  else o.visible = !isolatedId || eid === isolatedId;
});

// ② 结构组单独处理
const structureNode = s3d.scene.getObjectByName('structure');
if (structureNode) structureNode.visible = !id;
```
**保留底座网格**（base-grid）作参照，否则设备漂在纯黑里。

---

### 坑 7｜管壁颜色全是灰的

**根因**：HMI 平台导出的 GLB **把管壁颜色抹成统一色**了，真色在平台的画面清单里。
**修法**：从清单生成 `data-pipes.js`，按节点名匹配 `paint` 上色。
**识别特征**：管身节点名以 `_pipe` 结尾，同一管线被三通/弯头分段（`L-101-1`、`L-101-2`）。
**拿不到清单时**：用 GLB 原色 + 手工配色表，或者干脆不压暗（保持原色）。

---

### 坑 8｜管道上长白锥子

**根因**：用了 GLB 自带的 `*_flow` 节点 —— 那是**凸出管面的实体套筒**。
**修法**：藏掉 + 用着色器画贴面箭头。
```js
root.traverse(o => { if (/_flow$/.test(o.name)) o.visible = false; });
```
**前提**：`*_pipe` 有 UV 且 `uv.u` 就是沿管参数（`enrichPipeGeometry` 靠这个反推轴心/切线/半径）。

---

### 坑 9｜面板折叠没反应（只有右侧） ⭐

**根因**：CSS 优先级。
| 规则 | specificity | 效果 |
|---|---|---|
| `#panel-right { width: var(--panel-w-r) }` | (1,0,0) | 340px |
| `.panel.collapsed { width: auto }` | (0,2,0) | **被压住** |

内容藏了、宽度没缩 → 看起来"没反应"。左侧能收是因为 `#panel-left` 没单独写宽度。

**修法**：补 `#panel-right.collapsed { width: auto; bottom: auto; }`。

---

### 坑 10｜按钮条中间一块黑底

**根因**：`聚焦查看/隔离显示` 那一条本来是**吸底**的，带深色遮挡背景（防止滚动内容从底下漏出）。把「运行状态」挪到它下面后不吸底了，但 `background` / `box-shadow` 忘了去掉。
**修法**：
```css
#detail-body .detail-actions {
  position: relative !important;   /* 取消吸底，但保留 ::before 定位基准 */
  bottom: auto !important;
  background: none !important;
  box-shadow: none !important;
}
```
> 用 `relative` 不用 `static`：`::before` 那条青色分隔线需要它当定位基准。

---

### 坑 11｜底部面板跑到页面顶部

**根因**：给它写了 `position: relative`，覆盖了原有的 `position: absolute` → 掉出绝对定位 → 跑到文档流顶部。
**修法**：删掉那行。`absolute` 本身就能作为内部绝对定位元素的父级。

---

### 坑 12｜顶部工具条不动 / 滑不下来

**根因**：原样式有入场动画 `animation: toolbarIn .72s ... both`，`both` 会把 `transform` 锁在动画终态，你后面写的 `transform` 统统无效。
**修法**：
```css
#toolbar {
  animation: none !important;
  transform: translate(-50%, calc(-100% - var(--hud-h) - 12px));
  opacity: 0; pointer-events: none;
  transition: transform .3s, opacity .22s;
}
#toolbar.hot { transform: translate(-50%, 0); opacity: 1; pointer-events: auto; }
```
**注意**：它靠 `translateX(-50%)` 居中的，写位移时必须 `translate(-50%, Y)` 一起写。

---

### 坑 13｜设备标签全堆在原点

**根因**：`Box3.setFromObject()` 之前没调 `root.updateMatrixWorld(true)`，世界矩阵还是单位矩阵。
**修法**：先更新世界矩阵再算包围盒。

---

### 坑 14｜标注关不掉

**根因**：每帧给标签写内联 `opacity`（做距离淡出），`.hide` 类的 CSS 压不住内联样式。
**修法**：
```css
.label3d.hide { opacity: 0 !important; pointer-events: none !important; }
```
并在 JS 里：`.hide` 时跳过距离计算。

---

### 坑 15｜相机飞行变慢动作

**根因**：`dt` 被 clamp 后又重置成 `0.016`，导致累加时间比真实时间慢。
**修法**：用 `performance.now()` 做绝对时间 tween：
```js
const t0 = performance.now();
const dur = 900;
function step() {
  const k = Math.min(1, (performance.now() - t0) / dur);
  // 插值...
  if (k < 1) requestAnimationFrame(step);
}
```

---

### 坑 16｜点不中设备

**根因**：设备是空心装配体（如定压补水装置），射线打不到薄壁。
**修法**：加**不可见包围盒代理**：
```js
const proxy = new THREE.Mesh(new BoxGeometry(sx*0.88, sy*0.88, sz*0.88), mat);
proxy.material.visible = false;
proxy.userData.equipId = id;
```
拾取顺序：真实几何优先 → 失败回退代理。

---

### 坑 17｜加载卡死

**根因**：`onBeforeCompile` 修改了着色器但没给 `customProgramCacheKey`，three 给每个材质都重新编译一次。
**修法**：
```js
m.customProgramCacheKey = () => 'pipefx-' + (m.userData.pipeLook || 'solid') + (chev ? '-chev' : '');
```

---

### 坑 18｜双击 `index.html` 白屏

**根因**：`file://` 协议下 ES Module 被 CORS 拦（`Access to script blocked by CORS policy`）。
**修法**：必须走 HTTP。页面上加个协议检测：
```html
<script>
if (location.protocol === 'file:') {
  document.body.innerHTML = '<div style="…">请通过启动.bat 或 npm start 打开</div>';
}
</script>
```

---

### 坑 19｜`启动.bat` 中文乱码 / 报"不是内部或外部命令"

**根因**：文件是 UTF-8，而 cmd 默认代码页 936（GBK）；用 `chcp 65001` 补救反而会破坏 cmd 读批处理文件的**字节偏移**。
**修法**：**纯 ASCII + CRLF + 无 BOM**。所有提示文字用英文，或者用 `echo` 输出到文件再延时显示。

**验证**：`(Get-Content 文件 -Raw) -match '[^\x00-\x7F]'` 应该为 false。

---

### 坑 20｜`getComputedStyle` 读到旧值 ⭐

**症状**：CSS 明明生效了，但 `getComputedStyle(el).color` 还是旧值；`el.matches()` 返回 true 却没应用。
**根因**：无头浏览器里没有强制重排时，computed style 可能是缓存值。
**修法**：读之前 `void el.offsetHeight;`。

> 这个坑骗了我两次：一次是 LED 颜色，一次是 toolbar 的 opacity。**先怀疑测量，再怀疑代码。**

---

### 坑 21｜无头浏览器里 `transition` 不动

**症状**：点了按钮，`getBoundingClientRect()` 返回的还是旧位置（滞后一拍），但截图是对的。
**根因**：headless 下 `requestAnimationFrame` 被节流，CSS transition 的中间帧不推进。
**修法**：**以截图判定**。要用数值就设 `Emulation.setEmulatedMedia({features:[{name:'prefers-reduced-motion',value:'no-preference'}]})` 并配合强制 reflow。

---

### 坑 22｜中文路径下 PowerShell 读脚本报错

**症状**：`[IO.File]::OpenRead('D:\桌面\…')` 报 `Illegal characters in path`。
**根因**：Windows PowerShell 5.1 按系统代码页（GBK）读 UTF-8 的 `.ps1`，中文路径变乱码。
**修法**：① 中转用 ASCII 路径 ② 或改用 `pwsh`（PowerShell 7，默认 UTF-8）③ 或给 `.ps1` 加 UTF-8 BOM。

---

### 坑 23｜浅色主题下文字看不见

**根因**：原样式大量使用 **ID 选择器**写死浅色（`#panel-left .dev-name{color:#E8F4FF}`），specificity 高于 `html[data-theme="light"] .dev-name`。
**修法**：覆盖规则加 `!important`。**逐个面板块验证**，最容易漏的是顶栏右上角的 FPS / 时钟 / 图标按钮。

---

### 坑 24｜大文件传不上服务器

**症状**：`scp` 不可用（内网环境）；单个 base64 太大导致 ssh 超时。
**修法**：**分块 5MB**，每块生成一个 `base64 -d >> 目标文件 <<'EOF'` 脚本，逐块 `bash -s` 追加。
```bash
# 第一块用 > （覆盖），后续用 >> （追加）
base64 -d >> "/path/model.glb" <<'B64EOF'
<base64 内容>
B64EOF
```
**验证**：传完对比两端 MD5 必须一致。

---

## 三、验证脚本要点（自动化）

用 CDP（Chrome DevTools Protocol）驱动，项目里常用的两个动作：

```js
// 1. 等加载完成
for (let i = 0; i < 120; i++) {
  await sleep(1000);
  const m = await ev('window.__DTWIN__ ? window.__DTWIN__.state.mode : null');
  if (m && m !== 'loading') break;
}

// 2. 读计算样式（★ 先强制 reflow）
const color = await ev(`(() => {
  const el = document.querySelector('#device-list .dev-name');
  void el.offsetHeight;
  return getComputedStyle(el).color;
})()`);
```

**必查项**：
- `Runtime.exceptionThrown`（JS 异常）
- `Runtime.consoleAPICalled` 里的 `error`（含 shader 编译错）
- 截图（唯一可信的渲染结果）
