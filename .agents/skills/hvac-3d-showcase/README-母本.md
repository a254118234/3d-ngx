# 3D 机房展示页套件

> 把**任意一个干净的 GLB 模型**，套成和「冷热源机房 / 天骄科技园」**一模一样**的三维展示页。
> 这个目录是可以**带走**的独立副本（原技能注册在 `C:\Users\Administrator\.agents\skills\hvac-3d-showcase`）。

---

## 一、这套东西能做出什么

一个 16 文件的纯前端页面（无构建步骤），包含：

| 模块 | 内容 |
|---|---|
| **顶栏** | 标题/副标题、实体·透明·剖面、深色·浅色、数据来源、FPS、时钟、图例、帮助 |
| **左侧** | 设备列表（分类 tab + 搜索 + 状态徽章 + 折叠） |
| **右侧** | 设备详情（负载率 + 技术参数 + 聚焦/隔离 + 运行状态六态） |
| **顶部工具条** | 6 个视角预设 + 自转/标注/水流/复位/全屏（悬停滑下） |
| **底部** | 设备控制（启停）+ 运行状态筛选 + 4 格 KPI（可下滑收起） |
| **3D 场景** | 深色科技风、彩色管网、贴面流动箭头、设备标签、单设备隔离、深浅双主题 |

**已完成的两个样板**：

| 项目 | 地址 | 规模 |
|---|---|---|
| 冷热源机房 | https://emc.guotai.work/3d/ | 33 设备 / 112 段管 / 36MB |
| 天骄科技园项目 | https://emc.guotai.work/3d/tianjiao/ | 11 设备 / 39 段管 / 6.5MB |

---

## 二、目录结构

```
SKILL\
├── README.md                    ← 本文件（总入口 + 批量套用流程）
├── 3D机房展示页套件.md            ← 主文档（规格、参数、24+ 条踩坑）
├── references\                  ← 主文档引用的三份细则
│   ├── bootstrap-checklist.md     · 拿新模型复现的逐步骤清单（含探测脚本）
│   ├── layout-spec.md             · DOM 骨架 + CSS 片段（可直接粘）
│   └── pipeline-pitfalls.md       · 加载管线 9 阶段 + 24 个坑详解
├── 模型档案\                     ← 已做模型的结构档案（对照用）
│   ├── 冷热源机房.md
│   └── 天骄科技园.md
└── 原始技能副本\                  ← 原样保留一份，防改坏
```

**看哪份**：

| 你的目的 | 看 |
|---|---|
| 要套一个新模型 | 本文件第四节 |
| 想知道某个颜色/尺寸/参数 | `3D机房展示页套件.md` 第三、四、五节 |
| 页面出问题了 | `3D机房展示页套件.md` 第八节（30 条踩坑） |
| 要看 DOM/CSS 怎么写 | `references\layout-spec.md` |
| 要对照某个模型的命名 | `模型档案\` |

---

## 三、批量套用的整体思路

```
新 GLB ──① 探测──▶ 结构报告 ──② 复制骨架──▶ 新项目目录
                                      │
                                      ├─③ 定设备清单（data.js）★人工
                                      ├─④ 调视角预设（data.js）★按包围盒算
                                      ├─⑤ 判断要不要补结构 / 有没有管道清单
                                      ▼
                              本地跑起来 ──▶ ⑥ 对照验收 ──▶ ⑦ 发布
```

**只有 ③④ 需要人工判断**（设备叫什么、参数多少），其余都能照抄。

---

## 四、套一个新模型：7 步

### 第 1 步 · 探测模型（必做，决定后面一切）

```pwsh
# 把路径换成新模型，其余照抄
node -e @"
const fs=require('fs');
const p='D:\\桌面\\AI管理\\新模型.glb';
const buf=fs.readFileSync(p); let off=12,chunks=[];
while(off<buf.length){const len=buf.readUInt32LE(off);const t=buf.readUInt32LE(off+4);
  chunks.push({len,type:t.toString(16),dataOff:off+8});off+=8+len;}
const jc=chunks.find(c=>c.type==='4e4f534a');
const g=JSON.parse(buf.slice(jc.dataOff,jc.dataOff+jc.len).toString('utf8'));
const nodes=g.nodes||[];
console.log('节点',nodes.length,'mesh',(g.meshes||[]).length,'材质',(g.materials||[]).length,'动画',(g.animations||[]).length);
const sc=g.scenes[0]; const walk=(i,d)=>{const n=nodes[i];
  console.log('  '.repeat(d)+n.name+(n.children?' ('+n.children.length+')':''));
  if(d<2&&n.children)n.children.slice(0,30).forEach(c=>walk(c,d+1));};
sc.nodes.forEach(r=>walk(r,0));
console.log('_pipe:',nodes.filter(n=>/_pipe\$/.test(n.name||'')).length,
            '| _flow:',nodes.filter(n=>/_flow\$/.test(n.name||'')).length);
(g.animations||[]).slice(0,6).forEach(a=>console.log('clip:',a.name));
"@
```

**记下四件事**：
1. **设备容器在哪一层**、每台设备叫什么 → 决定 `data.js` 的 `nodeNames`
2. **有没有 `_pipe`** → 有就能做管道三态 + 贴面箭头
3. **动画 clip 名与节点名的对应关系** → 决定状态联动能不能按名字匹配
4. **模型自带建筑/平台吗** → 决定要不要保留 `buildStructure()`

### 第 2 步 · 复制骨架

```pwsh
$src = 'D:\桌面\AI管理\冷热源机房3D'      # 用冷热源作骨架（最完整）
$dst = 'D:\桌面\AI管理\新项目名3D'
New-Item -ItemType Directory -Force -Path $dst, "$dst\models" | Out-Null
foreach ($i in @('index.html','server.mjs','启动.bat','js','css','vendor')) {
  Copy-Item -LiteralPath "$src\$i" -Destination $dst -Recurse -Force
}
Copy-Item -LiteralPath 'D:\桌面\AI管理\新模型.glb' -Destination "$dst\models\新模型.glb"
```

> **为什么用冷热源作骨架**：它的功能最全（有管道清单 + 三态 + 箭头 + 状态联动）。
> 套完再按新模型的实际情况删减，比从零加功能省事。

### 第 3 步 · 改三个地方（10 分钟）

| 文件 | 改什么 |
|---|---|
| `js/main.js` | ① `MODEL_URL` 换成 `./models/新模型.glb`　② 模型自带场景 → 注释掉 `scene.add(buildStructure())` 并从 import 去掉 `buildStructure` |
| `index.html` | `<title>`、`load-title`、`brand-title`、`brand-sub`、`meta description`、右侧空状态的 4 条提示 |
| `js/data-pipes.js` | 有管道清单就填 `PIPES`；没有就保持 `export const PIPES = {}`（管道会保留 GLB 原色，三态和箭头照常） |

**⚠ 改 `main.js` 一定用精确编辑（逐行改），不要用多行正则批量替换** —— 会把 `try/catch` 改坏（踩过）。

### 第 4 步 · 写设备清单（`js/data.js`）★人工

```js
export const EQUIPMENT = [
  {
    id: 'module-1',                    // 唯一 id，别重复
    name: '模块式风冷冷水机组',          // 正式名（详情标题）
    shortName: '模块机 1#',            // 列表显示（放不下时用这个）
    model: '130kW · 风冷双轴流',        // 型号行
    category: 'module',                // 对应 CATEGORIES 的 key
    status: 'running',                 // 初始状态：running/standby/idle/fault/alarm/maint
    pos: [0, 0, 0],                    // 占位即可，实际用 GLB 包围盒
    size: [2.6, 1.6, 1.4],             // 同上
    nodeNames: ['1130模块机', '1130模块机_model'],   // ★ 必须与 GLB 节点名一字不差
    accent: '#38bdf8',
    desc: '一段介绍文字',
    params: [ { k:'额定制冷量', v:'130', unit:'kW' } ],   // 技术参数表
    metrics: [ { k:'负载率', v:71, unit:'%', max:100 } ], // 详情顶部的进度条
  },
  // …每台设备一条
];
```

**建筑类**（办公楼、住院楼）用 `category: 'context'` + **`hidden: true`**，不进列表。

### 第 5 步 · 调视角预设（`js/data.js`）

先把项目在本地跑起来，在控制台读包围盒：

```js
// 浏览器控制台
const d = window.__DTWIN__;
d.state.modelRoot.updateMatrixWorld(true);
let min=[1e9,1e9,1e9], max=[-1e9,-1e9,-1e9];
d.state.modelRoot.traverse(o => {
  if (!o.isMesh || !o.geometry) return;
  o.geometry.computeBoundingBox();
  const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
  min = [Math.min(min[0],b.min.x), Math.min(min[1],b.min.y), Math.min(min[2],b.min.z)];
  max = [Math.max(max[0],b.max.x), Math.max(max[1],b.max.y), Math.max(max[2],b.max.z)];
});
const center = max.map((v,i)=>+((v+min[i])/2).toFixed(1));
const size = max.map((v,i)=>+(v-min[i]).toFixed(1));
console.log({ center, size });
// 相机距离 ≈ max(size.x, size.z) * 1.4（fov 35）
```

然后按 `center / size` 填 `VIEW_PRESETS`，**至少要有 `overview`**（复位按钮要用它）。

### 第 6 步 · 本地跑起来 + 对照验收

```pwsh
cd 'D:\桌面\AI管理\新项目名3D'
node server.mjs 8860
# 浏览器打开 http://127.0.0.1:8860/
```

**验收 9 条**（全过才算像）：

- [ ] 控制台 0 报错、0 异常
- [ ] 左侧设备数与预期一致
- [ ] 深色：背景深蓝黑，**没有一层蓝罩**
- [ ] 浅色：纯白底 + 浅灰网格，**底座不发蓝**
- [ ] 黑机器还是黑的（不发灰）
- [ ] 拉远不糊、模型上有贴面箭头、**没有凸起的白锥**
- [ ] 状态与风扇一一对应（显示"停止"的风扇确实停）
- [ ] 复位能回到总览、隔离只剩一台（平台/管道全没）
- [ ] 实体/透明/剖面、深色/浅色都能切

### 第 7 步 · 发布（到 124 服务器）

| 步 | 做法 |
|---|---|
| 传代码 | tar 打包 `index.html js css vendor` → base64 → `gt-run.ps1 -Target 124` 解压到 `/www/gtenergy-3d/<子目录>/` |
| 传模型 | **分块 5MB** base64 追加（`scp` 内网不可用） |
| nginx | **不用改**：现有 `location /3d/ { alias /www/gtenergy-3d/; }` 自动服务子目录；`.glb` 的 MIME 规则 `^/3d/(.+\.glb)$` 也覆盖子路径 |
| 冒烟 | `curl -sk --resolve 域名:443:127.0.0.1` 逐资源看状态码与 Content-Type |
| 校验 | 两端模型 **MD5 必须一致** |

**子目录命名建议**：用项目英文短名，如 `/3d/tianjiao/`、`/3d/pump-room/`。

---

## 五、交付标准（"像不像"就看这 6 条）

| # | 标准 | 做不到就是没做完 |
|---|---|---|
| 1 | **光照是中性白**（白+灰半球光、白平行光、`RoomEnvironment`），**不加任何彩色光** | 加一条彩色点光 → 整屏泛蓝 |
| 2 | **不抬亮近黑材质** | 抬亮 → 黑机器变灰 |
| 3 | **没有地坪平面**，底座只有一层 `GridHelper` | 铺地坪 → 浅色下底座发蓝 |
| 4 | **雾 0、bloom 0.10/0.97、composer 带 `samples:4`** | 拉远就糊 |
| 5 | **`_flow` 实体箭头藏掉**，用着色器画贴面箭头 | 管子上长白锥子 |
| 6 | **状态与风扇严格对应**（运行才转，报警/故障停转） | 状态和动画两套数据 |

这 6 条的具体数值都在 `3D机房展示页套件.md` 第四、五节，**直接抄，不要自己调**。

---

## 六、常见问题

| 现象 | 去哪找原因 |
|---|---|
| 设备列表空的 | `data.js` 的 `nodeNames` 与 GLB 节点名对不上（第 1 步探测结果） |
| 点不中设备 | 空心装配体 → 加包围盒代理（套件已内置，检查 `proxy` 是否生成） |
| 风扇不转 | clip 名与节点名不匹配；或忘了加载后"统一下发一次状态" |
| 只转一个风扇 | 合并保护只按 clip 名，漏了 `_spin_fan_2` |
| 隔离后还有东西 | ① 按 mesh 自身 `equipId` 遍历 ② `structure` 组单独隐藏 |
| 复位跑到别处 | `resetView()` 里还留着硬编码坐标，要用 `VIEW_PRESETS` 的 overview |
| 点"水流"机器全停 | 用了 `mixer.timeScale`，应只控管道相位 |
| 全屏按钮文字不变 | 没监听 `fullscreenchange` |
| 管道没颜色 | 没有 HMI 画面清单，`PIPES` 为空 → 用 GLB 原色 |
| 凭空多一块平台 | 模型自带场景，要删 `scene.add(buildStructure())` |

---

## 七、一句话总结

**新模型套进来 = 探测 → 复制骨架 → 改 3 个文件 → 写设备清单 → 调视角 → 验收 → 发布。**

其中光照、配色、管道、状态联动、界面布局**全都是现成的，照着抄即可**；
只有**设备叫什么、参数是多少、模型有没有管道清单**这三件事需要看模型实际情况定。
