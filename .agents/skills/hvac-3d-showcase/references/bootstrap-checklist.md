# 拿一个空白 GLB 复现这套界面 —— 操作清单

> 目标：**新模型 + 同一套界面**，做完的页面要和 `https://emc.guotai.work/3d/` 视觉一致。
> 用法：从第 0 步开始，一步不跳；每步末尾都有「检查点」，没过就不要进下一步。

---

## 第 0 步：先别写代码，先探模型

新 GLB 拿到手，**第一个动作永远是探测**，因为后面所有决定都取决于它：

```pwsh
# 把路径换掉，其余照抄
node -e "
const fs=require('fs');
const p='D:\\新模型.glb';
const buf=fs.readFileSync(p);
let off=12, chunks=[];
while(off<buf.length){ const len=buf.readUInt32LE(off); const t=buf.readUInt32LE(off+4);
  chunks.push({len,type:t.toString(16),dataOff:off+8}); off+=8+len; }
const jc=chunks.find(c=>c.type==='4e4f534a');
const g=JSON.parse(buf.slice(jc.dataOff,jc.dataOff+jc.len).toString('utf8'));
const nodes=g.nodes||[]; const meshes=g.meshes||[];
console.log('节点数', nodes.length, '| mesh', meshes.length, '| 材质', (g.materials||[]).length);
console.log('动画', (g.animations||[]).length);
// 节点命名规律
const names=nodes.map(n=>n.name||'');
console.log('前 30 个节点名:'); names.slice(0,30).forEach(n=>console.log('  '+n));
// 是否带 UV
const withUV=(g.meshes||[]).filter(m=>(m.primitives||[]).some(pr=>pr.attributes && pr.attributes.TEXCOORD_0));
console.log('带 TEXCOORD_0 的 mesh:', withUV.length, '/', meshes.length);
// 动画 clip 名 + 通道
(g.animations||[]).slice(0,5).forEach(a=>{
  console.log('clip:', a.name, '| channels', (a.channels||[]).length);
  (a.channels||[]).slice(0,6).forEach(c=>{
    const t=nodes[c.target.node];
    console.log('    -> ', (t&&t.name)||'?', '.'+c.target.path);
  });
});
"
```

### 检查点 0（把答案记下来，后面要用）

| 要回答的问题 | 影响后面的哪一步 |
|---|---|
| 有多少节点 / mesh / 材质 / 动画？ | 决定要不要合并几何、要不要降材质 |
| 节点命名有没有规律（如 `L-101-2`、`模块机7`、`设备`）？ | **第 2 步设备清单**全靠它 |
| 有没有 `*_pipe` 结尾的管身节点？ | **有 → 能做管道上色 + 贴面箭头；没有 → 只能上普通材质** |
| 带 UV 的 mesh 占多少？ | 管身必须有 UV 才能反推管轴画箭头 |
| 有没有 `*_flow` 节点？ | 有 → 记得藏掉（凸出的白锥） |
| 动画 clip 名 vs 节点名是否一致？ | **决定风扇联动能不能按名字匹配** |
| 一个 clip 驱动几个节点？ | 决定合并保护的写法（一个 clip 驱动两个节点是常见坑） |

---

## 第 1 步：搭壳（先让页面能跑起来，不接模型）

把项目骨架复制过来，只做三件事：

1. `index.html` / `css/style.css` / `js/ui.js` / `js/main.js` / `js/scene.js` **先照抄**
2. `js/data.js` 的 `EQUIPMENT` 先清空（或填占位数据）
3. `index.html` 里 `MODEL_URL` 指向新模型

```pwsh
# 起服务（必须 HTTP，不能双击 html）
node server.mjs
# 浏览器开 http://127.0.0.1:8848/
```

**检查点 1**：页面能打开、能看到顶栏/双面板/底部条、控制台无报错（此时 3D 是空的或只有网格）。

> 这一步的意义：**界面和模型解耦**。界面先立住，模型怎么换都不影响它。

---

## 第 2 步：定设备清单（`data.js`）

打开探测结果里的节点树，找出「设备容器节点」——通常长这样：

```
根
├── 设备            ← 这一层的每个子节点 = 一台设备
│   ├── 900冷吨
│   ├── 模块机1
│   └── ...
├── 管线
└── (其他)
```

写进 `data.js`：

```js
export const EQUIPMENT = [
  {
    id: 'chiller-1',
    name: '900冷吨离心机',        // 列表与详情显示的正式名
    shortName: '900冷吨离心机',
    model: '900冷吨 · 磁悬浮变频',
    category: 'chiller',          // 对应 CATEGORIES 的 key
    status: 'running',            // 初始状态（要在第 7 步统一下发）
    nodeNames: ['900冷吨'],        // ★ 与 GLB 节点名一字不差
    metrics: [ ... ],             // 详情页的指标条
    params: [ ... ],              // 技术参数表
    desc: '...',
  },
  // ...
];
```

### 命名不确定时的兜底

| 情况 | 办法 |
|---|---|
| 节点名是乱码 / 纯数字 | 按**包围盒位置**匹配：`buildDeviceMap` 里改成「找距离给定坐标最近的节点」 |
| 一台设备被拆成多个节点 | `nodeNames` 放多个名字，`buildDeviceMap` 用 `nodeNames.includes` 匹配 |
| 不知道该填几台 | 先按节点树的可见子节点全列出来，再删掉明显是结构件的 |

**检查点 2**：左侧列表能显示所有设备名，数量与预期一致（少一两台通常是 `nodeNames` 没对上）。

---

## 第 3 步：摆场景（**一字不改地抄**）

`js/scene.js` 的参数**不要自己调**，直接沿用：

```js
renderer.toneMapping = ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
renderer.shadowMap.enabled = false
camera.fov = 35

new HemisphereLight(0xffffff, 0x8a96a0, 0.55)
new DirectionalLight(0xffffff, 1.3).position.set(-6, 12, 8)
// 环境：three 自带 RoomEnvironment
scene.environmentIntensity = 1.0

scene.background = 0x0B1728            // 深色主题
scene.fog = null                        // 不要雾
bloom = new UnrealBloomPass(v2, 0.10, 0.45, 0.97)
composer RT: { type: HalfFloatType, samples: 4 }   // ★ MSAA 必须显式给

// 底座：单层 GridHelper，没有地坪
size = max(盒宽, 盒深) * 1.6
divs = clamp(round(size), 8, 60)
```

**检查点 3**：模型能看清、不发灰、不偏色；拉远边缘不糊；**没有一层蓝罩**。

> 如果这一步做完画面偏蓝 → 检查是不是自己加了彩色点光 / 彩色主光（这是第一版翻车的根因）。

---

## 第 4 步：材质策略

```
设备（有 equipId）  → enhanceMaterial：envMapIntensity 0.82、metalness/roughness 微调
                      ★ 不抬亮近黑（0.01~0.02 的壳体就让它黑）
环境件（管道/法兰）  → 略压暗 0.92（让设备当主角）
```

**检查点 4**：冷机/水泵这类深色机器**看起来是黑的**（不是中灰）。

---

## 第 5 步：几何合并（性能）

```
分组键 = 材质 uuid + 设备 id（设备必须能单独隔离，不能跨设备合并）
跳过：多材质槽、透明、已保护节点
保护集合 = 所有 clip 名 ∪ 所有动画 channel 的 target 节点名（★ 两者都要）
每桶 ≥2 才合并
```

**检查点 5**：
- 控制台打印「6772 → 1254 mesh」这种量级下降
- **风扇、柜门、表针这类会动的部件没有消失**
- 帧率明显上升

> ★ 只按 clip 名保护是**不够的**：一个 clip 可能驱动两个节点（`_fan` + `_fan_2`），后者会被合走 → 屏幕上「只有一个风扇转」。

---

## 第 5.5 步：判断「要不要补结构」

**先问一句：新模型自己有没有建筑 / 楼板 / 平台？**

| 模型情况 | 做法 |
| --- | --- |
| 只有设备和管网（如冷热源机房的 10# 楼模型） | 保留 `scene.add(buildStructure())`，补出二层平台 |
| **自带完整场景**（建筑、支吊架、平台都在模型里） | **删掉这行调用**，否则会凭空多出一块平台（天骄科技园就踩过这条） |

**判断方法**：加载后执行 `d.s3d.scene.getObjectByName("structure")`。
如果模型里并没有平台、但画面上出现了一块 → 就是 `buildStructure()` 补的。

---

## 第 6 步：管道（**有 `*_pipe` 才做**）

| 情况 | 做法 |
|---|---|
| 有 HMI 画面清单（`pipes` 段，含 `paint/fluid/dn/medium`） | 生成 `data-pipes.js`，按节点名匹配上色 → 颜色立刻变成彩色 |
| 只有 GLB | 用 GLB 原色（可能是一片灰，或干脆不压暗） |
| 管身有 UV | 调 `enrichPipeGeometry` 反推管轴 → 上贴面箭头 |
| 有 `*_flow` 节点 | **藏掉**（那是凸出管面的实体套筒） |

**检查点 6**：
- 管道是彩色（不是一片灰）
- 管道上**没有凸起的白锥**
- 拉近能看到贴着管面流动的白色箭头

---

## 第 7 步：状态联动（**最容易漏**）

```js
// 命名规则（按自己模型的实际情况调整）
动作 clip = `<设备节点名>_spin_fan`
LED 节点  = `<设备节点名>_status_led_*`

// 加载完成后必须统一下发一次初始状态
applyAllStatuses(deviceRuntime);
```

**检查点 7**：
- 标签写「停止」的设备，风扇**确实停着**
- 点「运行」→ 风扇转；点「停止」→ 停
- 报警/故障 → 停转 + 灯闪

> 漏了「统一下发」就会出现「7 号机显示停止、风扇还在转」——因为 mixer 把全部 `spin_fan` 都播了。

---

## 第 8 步：界面对齐

照 `SKILL.md` 第三、五节逐块核对：

- [ ] 顶栏：标题 / 副标题 / 分段组 / FPS / 时钟 / ◈ / ?
- [ ] 左面板：「设备列表」标题 + tab + 搜索 + 列表项三元素
- [ ] 右面板：头部 / 负载率 / 描述 / 技术参数 / 按钮行 / **运行状态（在按钮下方）**
- [ ] 顶部工具条：悬停滑下
- [ ] 底部条：设备控制 / 运行状态 / 四个 KPI / 收起圆点
- [ ] 浮动层：设备标签 / 引导卡 / 图例卡（默认收起）/ Toast

---

## 第 9 步：交互逐条打勾

见 `SKILL.md` 第七节表格。**一条都不能少**，少一条用户就会问「这个怎么点不了」。

重点自查：
- [ ] 左右面板都能折叠（右侧要 `#panel-right.collapsed{width:auto}`）
- [ ] 底部能收起（`#dock` 不要写 `position:relative`）
- [ ] 顶部悬停（`animation: none !important`）
- [ ] 隔离：只剩一台，**平台/管道/其他设备全没**
- [ ] 三态可切

---

## 第 10 步：验收 + 发布

**验收**见 `SKILL.md` 第十节清单。

**发布到 124**（本项目用的通道）：

| 步骤 | 做法 |
|---|---|
| 传代码 | 打包 `index.html js css vendor` → base64 → `gt-run.ps1 -Target 124` 解压到 `/www/gtenergy-3d/` |
| 传模型 | 大文件**分块 5MB** base64 追加（`scp` 在内网不可用） |
| nginx | 在站点 server 块里 `location /3d/ { alias /www/gtenergy-3d/; index index.html; }` + `.glb` 的 `default_type model/gltf-binary` |
| ⚠ 位置 | 插入点必须在**兜底 `location /` 之前**，插到它内部会继承 `auth_request` → 302 到登录页 |
| 冒烟 | `curl -sk --resolve 域名:443:127.0.0.1` 逐资源验证状态码与 MIME |

---

## 附：常见「新模型水土不服」速查

| 现象 | 原因 | 处理 |
|---|---|---|
| 设备列表是空的 | `nodeNames` 与新模型节点名对不上 | 回第 2 步，按探测结果改名字 |
| 点不中设备 | 设备是空心装配体 | 加包围盒代理（×0.88） |
| 设备全黑看不清 | 光照没照抄 / 环境贴图丢了 | 回第 3 步 |
| 设备发灰 | 抬亮了近黑材质 | 第 4 步，去掉抬亮 |
| 风扇不转 | 动画 clip 名与节点名不匹配 | 第 7 步，打印 clip 名逐个对 |
| 只有一个风扇转 | 合并保护漏了 track target | 第 5 步 |
| 管道没颜色 | 拿不到画面清单 | 用 GLB 原色，或手工配色表 |
| 管道上有白锥 | `_flow` 没藏 | 第 6 步 |
| 场景发蓝 | 加了彩色光 | 第 3 步 |
| 拉远发糊 | 雾 / bloom / 无 MSAA | 第 3 步 |
