/**
 * ai/skill-data.ts — 「AI 操作工作台」的技能知识（方案 §8）。
 *
 * ✅ 本轮已接入**真实载荷**（2026-10-03 · W3）：`stepTable` 30 条 ／ `glossary` 53 条 ／
 *   `hardwareConstraints` 13 条 ／ `fewShots` 6 条 ／ `variableBinding` 13 键 ／ `sources` 10 键 ——
 *   由四条分析腿的产物合并而成（视频腿 D2 ＋ 文档腿 D1 ＋ 截图腿 D4-2／D4-3）；
 *   `primitives` 仍由 §2 的**工具表自动生成**（真值，不是手抄）。
 *
 * 来源件：`_150交接\分析-工作台操作视频-步骤表-20261003.json`（D2）／
 *   `_150交接\分析-变量绑定指南-结构化-20261003.md+.json`（D1）／
 *   `_150交接\技能-文档截图要点-20261003.md+.json`（D4-3）。
 */

import { SGUE_ASSETS, type SgueAsset } from "@idt/hmi-core/assets";

import { AI_TOOLS, DISABLED_CAPABILITIES } from "./tools";

/**
 * 素材库「类别 → 素材候选」目录摘要（方案 §11.2）。
 *
 * 用户说的**「文件夹」就是素材库的分类**（不新增任何文件夹数据结构/UI，⛔ 不改
 * `assets.ts` 的数据形状）——这里只是把**库里现有的**类别与素材名读出来注入系统提示，
 * 使「用锅炉」「模块机就调模块机的」这类口语能解析成该类别下的素材候选。
 *
 * ⚠ 如实声明：类别与命名**由用户维护**（用户自己整理、分类、改名）；本函数
 *   ⛔ 不编造类别、⛔ 不改名、⛔ 不移动素材。库里现在没有的类别（如「锅炉」）
 *   就是没有 —— 不在这里"预留"。
 */
export function buildAssetCategoryDigest(options: { perCategory?: number; maxChars?: number } = {}): string {
  const perCategory = Math.max(1, options.perCategory ?? 8);
  const maxChars = Math.max(300, options.maxChars ?? 2400);
  const order: string[] = [];
  const groups = new Map<string, SgueAsset[]>();
  for (const asset of SGUE_ASSETS) {
    if (!groups.has(asset.category)) {
      groups.set(asset.category, []);
      order.push(asset.category);
    }
    (groups.get(asset.category) as SgueAsset[]).push(asset);
  }
  const lines: string[] = [
    "素材库分类目录（**用户说的「文件夹」＝这里的分类**；说「用锅炉」＝用「锅炉」分类下的素材）：",
  ];
  for (const category of order) {
    const all = groups.get(category) ?? [];
    const usable = all.filter((a) => a.action !== "background");
    const names = usable.slice(0, perCategory).map((a) => a.name);
    const more = usable.length > names.length ? ` …等 ${usable.length} 条` : "";
    const tail =
      usable.length === 0
        ? "：本类全是背景素材，本轮不可放置"
        : `：${names.join("、")}${more}`;
    lines.push(`- 「${category}」（共 ${all.length} 条，可放置 ${usable.length} 条）${tail}`);
    if (lines.join("\n").length > maxChars) break;
  }
  lines.push(
    "类别与素材名由用户维护（用户会自己分类、改名）；⛔ 不要凭记忆编类别名或素材名 —— 不确定就先 list_assets（query 可填类别名）。",
  );
  return lines.join("\n");
}

export interface SgueAiPrimitive {
  name: string;
  description: string;
  params: unknown;
}

export interface SgueAiStepRow {
  step: number;
  action: string;
  tool?: string;
  note?: string;
}

export interface SgueAiFewShot {
  user: string;
  steps: { tool: string; args: Record<string, unknown> }[];
}

export interface SgueAiSkillData {
  primitives: SgueAiPrimitive[];
  stepTable: SgueAiStepRow[];
  glossary: { term: string; meaning: string }[];
  variableBinding: Record<string, unknown>;
  hardwareConstraints: string[];
  fewShots: SgueAiFewShot[];
  sources: Record<string, string>;
}

/**
 * 技能知识（真实载荷）—— 由四条分析腿的产物合并而成：
 *   · D2 视频腿：`_150交接\分析-工作台操作视频-步骤表-20261003.json`
 *   · D1 文档腿：`_150交接\分析-变量绑定指南-结构化-20261003.json`
 *   · D4-2 技能腿：`_150交接\技能-工作台操作知识-20261003.json`
 *   · D4-3 截图腿：`_150交接\技能-文档截图要点-20261003.json`
 * 合并配方 = 唯一权威队列 §C65（stepTable 顺序拼接／glossary 按 term 去重／hardwareConstraints 逐字去重／
 * fewShots 取 D4-2／variableBinding 与 sources 键并集且冲突键两份都留）。
 *
 * ⛔ `primitives` 一律由 ai/tools.ts 的工具表**自动生成**（真值），⛔ 不手抄。
 * ⚠ 载荷里凡标「文档侧」的界面字面都可能属于旧版（文档与克隆有约两个月版本代差）⇒ 见队列表述。
 */
export const SGUE_AI_SKILL_DATA: SgueAiSkillData = {
  primitives: AI_TOOLS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    params: tool.paramsSchema,
  })),
  stepTable: [
    { step: 1, action: "read_project_summary 先读工程现状（对象数/按类型计数/画布尺寸/图层顺序/当前选择/历史纪元）", note: "硬约束：改坐标前必须先读；⛔ 不用记忆里的固定尺寸" },
    { step: 2, action: "read_canvas_metrics 读画布尺寸与视口实测读数", note: "DOM 实测；离线/无 DOM 时为 null ⇒ ⛔ 不编造 786×681 [源码 ai/tools.ts:128-136]" },
    { step: 3, action: "list_assets 查素材目录拿 assetId（可给 query 关键词或 category 类别）", note: "放设备前必做；⛔ 不凭记忆编 assetId/素材名 [源码 ai/tools.ts:1441-1448]" },
    { step: 4, action: "add_device 放设备（assetId 优先，assetQuery 兜底；x/y 是对象左上角）", note: "背景类素材不可放置（会返回明确错误）[源码 :1470-1484]" },
    { step: 5, action: "list_layers 读图层行", note: "数组顺序即图层顺序，末项在最上层 [源码 :1454]" },
    { step: 6, action: "add_pipe 连两台设备（两端各给 id 或坐标；两端都给 id 时按设备中心自动走线、直角绕障）", note: "medium 8 种｜style 11 种 [源码 :1490/1495/1496]" },
    { step: 7, action: "add_valve 按名称放阀门（type 必填，如「闸阀」「球阀」）", note: "等价于 add_device + 名称查询 [源码 :1506]" },
    { step: 8, action: "read_object 读单个对象全字段（管线含 points/d、编组含 members、文本含 content）", note: "改属性前先读 [源码 :1457-1460]" },
    { step: 9, action: "set_object_props 改对象属性（白名单：x/y/width/height/rotation/opacity/name/locked/hidden、ui.*、style.*/flow.*、content/color/align）", note: "白名单外字段返回错误 [源码 :1523]" },
    { step: 10, action: "set_layer_order 调图层顺序（order＝数字索引 0 最底层，或 top/bottom/up/down）", note: "[源码 :1526-1532]" },
    { step: 11, action: "select_objects 选中对象（ids 空数组即清空选择）", note: "为后续操作定位 [源码 :1547-1550]" },
    { step: 12, action: "group_objects 把 ≥2 个对象编组（走产品唯一的建组实现）", note: "组名由既有实现固定 [源码 :1538]" },
    { step: 13, action: "ungroup 解组（只删组对象，成员保留）", note: "[源码 :1544]" },
    { step: 14, action: "arrange_devices 自动排布设备（走产品 SGUE_ARRANGE 栅格，只动 process 设备）", note: "[源码 :1574]" },
    { step: 15, action: "delete_objects 删除对象", note: "含锁定对象时拒绝并提示（与产品状态栏同口径）[源码 :1556]" },
    { step: 16, action: "undo 撤销一步 / redo 重做一步", note: "返回 historyEpoch 变化与读回值 [源码 :1559-1568]" },
    { step: 17, action: "save_project_json 把工程序列化成 JSON 字符串", note: "只回传、不下载 [源码 :1580]" },
    { step: 18, action: "load_project_json 导入工程 JSON", note: "先校验后写；坏 JSON 报错且工程一字节不动；导入会清空 undo 栈 [源码 :1587]" },
    { step: 19, action: "汇报必须带读回值（对象数＋逐对象坐标＋id）", note: "硬约束：⛔ 不说「已完成」却没核对 [源码 ai/skill-data.ts:125]" },
    { step: 20, action: "一次任务尽量少步数（上限 12 步）", note: "能一次做完就不要拆成十次 [源码 ai/skill-data.ts:127]" },
    { step: 21, action: "计划模式下：照常读现状、照常给精确到参数的步骤清单", note: "写类工具一律只回 dry-run 计划；⛔ 不催用户「放行」、⛔ 不说「已完成」[源码 ai/skill-data.ts:135-138]" },
    { step: 22, action: "遇到「变量绑定 / PLC 地址 / 点位」类要求：明确说明本产品不做", note: "在 WinCC/MCGS 侧完成；工作台侧只做「按状态分色导出」的准备动作 [D1]/[D2]" },
    { step: 23, action: "撞上 DISABLED_CAPABILITIES（F8/F10/F11/F9/V-7）时如实说「正在修、暂不可用」", note: "⛔ 不承诺时间、⛔ 不硬做 [源码 ai/tools.ts:139-145]" },
    { step: 24, action: "用户要求不清时先用一句话问清楚再动手", note: "硬约束第 5 条 [源码 ai/skill-data.ts:126]" },
    { step: 25, action: "把动画覆盖到设备局部：先在「动画组件」里点一项（如「冷却塔喷淋」），再到设备上按住鼠标拖出矩形框选作用区", note: "动画是「覆盖在局部」，不是替换整台设备；框完在图层面板会多出一条类型为「动画」的行 [图6/图7/图15]" },
    { step: 26, action: "选中该动画对象，在「当前动画」里调参：波动速度 / 液位 / 方向 / 透明度 / 波浪纹·粒子密度 / 波纹幅度", note: "风机类动画前两项改名成「旋转速度 / 旋转方向」 [图18/图31；克隆 InspectorControls.tsx:1600]" },
    { step: 27, action: "导出前把「透明度」拉到 100 % 并勾上「去掉半透明背景」", note: "触摸屏对 GIF 半透明背景支持不好；两个开关相互独立 [图18 已勾 / 图31 未勾，均为截图实证]" },
    { step: 28, action: "勾/不勾「带背景」按目标屏决定，然后点「单动画 GIF」或「透明序列帧」", note: "「带背景」只影响单动画 GIF 这一项 [克隆 InspectorControls.tsx:2092]" },
    { step: 29, action: "要「带动画的设备」：把设备图与动画框在一起 → 框选 → 点「编组」，再导出整组", note: "编组只能包含框选范围内的对象；编组后图层多一行「组合 (N 个图层)」 [图9/图16/图17]" },
    { step: 30, action: "拆层导出：不需要关联变量的整体导出成一组；需要关联变量的按状态分开导出", note: "原话来自实施人员对客户的答复 [图32 聊天原文]；工作台侧只做「按状态分色导出」的准备动作，变量绑定在 WinCC/MCGS 侧完成" },
  ],
  glossary: [
    { term: "设备 / 图元", meaning: "画布上一个可选中对象（泵/罐/按钮…）；产品内部统一叫「对象」" },
    { term: "管线 / 管道", meaning: "连接两台设备的工艺管路；可设介质、样式、流动方向" },
    { term: "介质预设", meaning: "管线「颜色＋样式」起手模板，8 种：液体铺设/气体/蒸汽平台/供水预设/回水预设/冷媒预设/污泥预设/药剂预设" },
    { term: "管线样式", meaning: "管线外观下拉；文档截图示例「简洁实线」，克隆共 11 种（经典发光/玻璃胶管流光/金属管道/霓虹脉冲/气泡光柱/箭头线段 等）。[图12/图26；克隆 InspectorControls.tsx:920、ProcessLibrary.tsx:581]" },
    { term: "图层", meaning: "右侧「图层排列」的一行；数组顺序即图层顺序，末项在最上层" },
    { term: "编组 / 解组", meaning: "把框选范围内的多个对象合成一个整体 / 拆开；编组后图层列表多一行类型为「组合」的行。[图9/图16/图17；克隆 LayerLibrary.tsx:508,518]" },
    { term: "UI 素材库", meaning: "左侧 DESIGN LIBRARY（166 项）；用户说的「文件夹」就是这里的分类" },
    { term: "动画对象", meaning: "覆盖在设备局部的动态区域（粒子/液位…）；AI 侧无工具可建" },
    { term: "文本", meaning: "画布上的文字对象；可改 content/color/align" },
    { term: "画布背景", meaning: "铺满画布的底图对象 canvas-background；23 条背景素材全属「不可放置」类型" },
    { term: "工程文件 / 工程 JSON", meaning: "可继续编辑的源工程（保存=序列化字符串，导入=校验后写）；与导出素材是两回事" },
    { term: "导出族", meaning: "设备 PNG/SVG、管道 PNG/SVG、流动 GIF、全图 PNG/SVG、全景 MP4、单设备 PNG/SVG、单管线 PNG/SVG/GIF、管线序列帧、单动画 GIF/SVG、透明序列帧" },
    { term: "透明序列帧", meaning: "一串按序号命名的透明 PNG（…_00～_10），靠「显示第几帧」表达动画；最利于变量按帧按状态精确控制" },
    { term: "图形列表", meaning: "WinCC/MCGS 里按整数索引切图的控件；变量绑定的主要落点之一" },
    { term: "可见性", meaning: "某一层显示/隐藏的状态；D1 文档绝大多数绑定示例控制的就是它" },
    { term: "位号", meaning: "设备编号（P101/V101/T101），被写进文件名与变量名" },
    { term: "变量 / 通讯变量", meaning: "组态软件里被画面引用的数据点；本工作台不做变量，导出的图不携带变量" },
    { term: "组态软件", meaning: "WinCC 或 MCGS —— 变量真正生效的地方" },
    { term: "HMI", meaning: "人机界面；本项目用它指触摸屏/上位画面" },
    { term: "画面 / 工艺画面", meaning: "一张可编辑画面（面包屑「我的工程 / 工艺画面」）" },
    { term: "框选 / 选中态", meaning: "按住鼠标拖矩形选中一批对象；被选对象有选中态、图层列表同步高亮" },
    { term: "自动排布设备", meaning: "一键按栅格重排设备；界面要求至少 2（后改 3）个未锁定对象或编组" },
    { term: "液体区域", meaning: "可创建的区域对象；创建后「可继续拖动每个控制点」" },
    { term: "扎点", meaning: "素材库里「动画素材」类的一个素材名（第 2 项）；视频里由「标签」分组添加" },
    { term: "本机草稿", meaning: "浏览器本地保存的工程草稿；顶栏提示条可「恢复草稿 / 使用当前示例」" },
    { term: "全景 MP4", meaning: "整个画布的 MP4 导出；适合演示/宣传/屏保，不适合作为实时变量控制对象" },
    { term: "介质（管线类型）", meaning: "8 键：液体铺设(青)/气体(橙)/蒸汽平台(红)/供水预设(蓝)/回水预设(绿)/冷媒预设(青)/污泥预设(棕)/药剂预设(紫)" },
    { term: "吸附设备", meaning: "「新绘管线自动吸附设备」：端点放设备上，设备移动时管线自动排布；AI 侧无开关，但 add_pipe 给 id 时自动走线" },
    { term: "设备状态（五色）", meaning: "原色/红色/绿色/黄色/灰色；用于按状态导出多份素材供外部绑变量" },
    { term: "计划模式（dry-run）", meaning: "当前生效：AI 只出计划、写类工具只回「将要执行的动作清单」，不 commit、不改画布" },
    { term: "允许 AI 执行（开关）", meaning: "显式开关，默认 OFF；OFF 时点执行只回「当前为计划模式，尚未开放执行」" },
    { term: "当前设备 / 当前管线 / 当前动画 / 当前文本", meaning: "右侧检查器里按选中对象种类切换的属性分组名；四者互斥，同一刻只出现一个（多选/编组时不出现，卡片只显示「未选择对象」）。[图14/图18/图26；克隆 InspectorControls.tsx:17-18,1011,1515,1690]" },
    { term: "图层排列", meaning: "图层列表的分组名，右上角注「上方优先显示」＝列表最上面那条画在最上层。[图1/图4/图16；克隆 LayerLibrary.tsx:494-496]" },
    { term: "动画组件", meaning: "46 项工艺动画类型的统称（液面波动、曝气池气泡、冷却塔喷淋…）；点一项＝选中该动画类型并落到画布上。⚠️文档截图里它在右栏，克隆在左栏「工艺」库。[图6/图15；克隆 ProcessLibrary.tsx:625、lib/animations.ts]" },
    { term: "工业介质预设", meaning: "管线属性第一项下拉，写入基础颜色与样式；示例值「供水预设」。[图26；克隆 InspectorControls.tsx:1044]" },
    { term: "端点样式", meaning: "管线两端形状的三枚图标键。[图26；克隆 InspectorControls.tsx:844]" },
    { term: "管线底色透明度 / 内部细线透明度", meaning: "管线外壳与内层细线的不透明度（0–100 %）。[图26/图27；克隆 InspectorControls.tsx:1110,657]" },
    { term: "流动方向 / 运行状态", meaning: "流动方向取值「正向流动/反向流动」；运行状态不是布尔而是多档枚举（截图见「运行」）。[图26/图27；克隆 InspectorControls.tsx:915-916,1131]" },
    { term: "流速 / 流速渐变", meaning: "流速倍率（截图 1.4 ×）与沿程速度渐变（截图 0 %）。[图27；克隆 InspectorControls.tsx:1153]" },
    { term: "管内填充比例", meaning: "流动高光占管腔的比例（截图 100 %）。[图27；克隆 InspectorControls.tsx:1164]" },
    { term: "虚线箭头间距 / 流光长度 / 流光密度", meaning: "流动效果三个长度参数，单位 px（截图 32 / 24 / 22）。⚠️克隆默认 arrowSpacing 32、flowLength 22、flowDensity 24，与截图两值对调，取值以克隆为准。[图27；克隆 InspectorControls.tsx:884-886]" },
    { term: "首端渐隐 / 尾端渐隐", meaning: "管线两端的淡出长度（截图均 0 %）。[图27；克隆 InspectorControls.tsx:1207,1219]" },
    { term: "波动速度 / 液位 / 方向", meaning: "液面类动画三个参数（截图 1.2 × / 65 % / 「上升 / 填充」）；风机类改名「旋转速度 / 旋转方向」。[图18；克隆 InspectorControls.tsx:1477,1600]" },
    { term: "循环播放 / 去掉半透明背景", meaning: "动画面板两个独立勾选框；后者是给触摸屏去半透明的补偿开关。[图18/图31；克隆 InspectorControls.tsx:1632,1638]" },
    { term: "波浪纹 / 粒子密度、波纹幅度", meaning: "动画纹理参数（截图 5 与 8 px）。[图18；克隆 InspectorControls.tsx:1645,1653]" },
    { term: "带背景", meaning: "当前选择卡片右上角的勾选框，只作用于单动画 GIF。[图17/图30 只见勾选框；语义来自克隆 InspectorControls.tsx:2092,2100]" },
    { term: "设备状态", meaning: "选中设备后的配色行；克隆五档「原色/红色/绿色/黄色/灰色」，文档截图只见四档（无黄色）。[图14/图22；克隆 InspectorControls.tsx:928-932]" },
    { term: "重置示例", meaning: "把内置样例画面恢复回来的全宽按钮（不弹确认）。[图14/图22/图31；克隆 InspectorControls.tsx:1975]" },
    { term: "工程文件", meaning: "面板里管工程存取的区块；文档截图只有「保存 JSON / 打开 JSON」两键，克隆另有「自动排布设备 / 添加旧版文本」。[图9/图14；克隆 InspectorControls.tsx:1931-1961]" },
    { term: "小助手", meaning: "客户与实施人员在微信里对本工具的口语称呼（产品标题是「工业组态管线编辑平台」，克隆顶栏叫「工业组态工作台」）。[图32/图33 聊天原文]" },
    { term: "全图 PNG / 全景 MP4", meaning: "整屏导出两项；MP4 是编码式的，导出时显示「编码中 N%」。[图14/图31；克隆 InspectorControls.tsx:1721-1723]" },
    { term: "组合", meaning: "图层行的第三种类型徽标（另有「设备」「管道」「动画」），代表一个编组。[图9/图16/图17]" },
    { term: "未选择对象 / 点击画布对象后可操作", meaning: "检查器没选中任何对象时的占位卡片。⚠️文档旧版截图写「点击提供对象后可操作」，克隆是「点击画布对象后可操作」。[图9/图13 vs 图4；克隆 InspectorControls.tsx:314]" },
  ],
  hardwareConstraints: [
    "触摸屏对 GIF 半透明背景支持不好 ⇒ 导出前把透明度拉到 100%、去掉半透明背景。",
    "部分 HMI 型号对 GIF 性能有限（流动 GIF 需实机测试）。",
    "触摸屏对透明通道兼容不好 ⇒ 建议带背景导出，或动画与设备编组后导出。",
    "性能红线：10 个以上持续动画 ⇒ 降帧率/分辨率、裁剪动画区域，并做真机压力测试。",
    "管道静态外壳与流动高光分两层：下层 PNG 固定管道、上层 GIF/序列帧流动；报警时再叠红色报警层。",
    "WinCC Unified 的 GIF 能力需按实际版本验证；MCGSPro 与嵌入版的菜单可能略有差异。",
    "画布视口读数是 DOM 实测；离线/无 DOM 时为 null —— ⛔ 不许编造尺寸。",
    "本机目前无任何在线实例可用（不起实例、不碰端口），读数只能来自 DOM 注入或离线探针。",
    "触摸屏对 GIF 半透明背景支持不好 ⇒ 动画面板里把「透明度」拉到 100 % 并勾上「去掉半透明背景」，再导透明序列帧/GIF。[图18 截图实证；与 D1 文档正文同口径]",
    "「带背景」勾选框只影响单动画 GIF 这一项导出，其余九键都不读它。[克隆 InspectorControls.tsx:2092 title=「仅影响当前选择区域的单动画 GIF 导出」]",
    "同一台设备建议按「运行/停止/报警」出三套状态图：面板「设备状态」四色（原色/红色/绿色/灰色）就是给这件事准备的配色。[图14/图22 截图实证]",
    "命名：素材文件名别用空格与特殊符号；文档正文推荐 P101_Base.png / P101_Run.gif / Pipe_CW_Run.gif，但截图里的实际落地文件名是中文「设备-透明 (8)」这种下载副本名 —— ⛔别把截图名当规范。[图20/图21 vs 文档正文]",
    "管线要停流时，除「运行状态」外还有两种静态样式（写实金属（静态）/浅色金属（静态））会把流动直接停住；文档截图只露出 7 个样式瓦片，实际有 11 种。[克隆 InspectorControls.tsx:920]",
  ],
  fewShots: [
    {
      user: "把冷却塔和冷机用冷冻水管连起来",
      steps: [
        { tool: "read_canvas_metrics", args: {} },
        { tool: "list_assets", args: {"query":"冷却塔"} },
        { tool: "list_layers", args: {} },
        { tool: "add_pipe", args: {"fromId":"<设备A id>","toId":"<设备B id>","medium":"冷媒预设","style":"经典发光"} },
      ],
    },
    {
      user: "放三台泵，然后自动排布一下",
      steps: [
        { tool: "list_assets", args: {"query":"泵"} },
        { tool: "add_device", args: {"assetId":"<id>","x":200,"y":300} },
        { tool: "add_device", args: {"assetId":"<id>","x":400,"y":300} },
        { tool: "add_device", args: {"assetId":"<id>","x":600,"y":300} },
        { tool: "read_project_summary", args: {} },
        { tool: "arrange_devices", args: {} },
      ],
    },
    {
      user: "把这三台设备编成一组，然后放到图层最上面",
      steps: [
        { tool: "list_layers", args: {} },
        { tool: "group_objects", args: {"ids":["<id1>","<id2>","<id3>"]} },
        { tool: "set_layer_order", args: {"id":"<组 id>","order":"top"} },
      ],
    },
    {
      user: "把这台泵往右挪 40、转 90 度，然后撤销",
      steps: [
        { tool: "read_object", args: {"id":"<id>"} },
        { tool: "set_object_props", args: {"id":"<id>","props":{"x":240,"rotation":90}} },
        { tool: "read_object", args: {"id":"<id>"} },
        { tool: "undo", args: {} },
      ],
    },
    {
      user: "把之前保存的工程 JSON 导进来",
      steps: [
        { tool: "save_project_json", args: {} },
        { tool: "load_project_json", args: {"json":"<工程 JSON 字符串>"} },
        { tool: "read_project_summary", args: {} },
      ],
    },
    {
      user: "用锅炉分类的素材放一台设备",
      steps: [
        { tool: "list_assets", args: {"category":"锅炉"} },
      ],
    },
  ],
  variableBinding: {
    note: "★ 本字段当前【不参与系统提示渲染】（buildSystemPrompt 未读它）⇒ 仅供后续扩展/人工查阅，⛔ 不要指望它进提示词。",
    platformBoundary: "该平台负责快速生成高质量「视觉素材」；PLC 通讯、变量采集、联锁与控制逻辑仍在 WinCC 或 MCGS 中完成。导出的 PNG/GIF/序列帧本身不会自动携带 PLC 变量。（[D1] 文档原文逐字）",
    productDecision: "2026-10-03 用户指令：变量/PLC 绑定本产品不做，在 WinCC/MCGS 侧完成。",
    boundLayer: "画面元素/图层（图片层）的可见性或图形列表索引 —— ⛔ 不绑设备图元属性、⛔ 不绑管线对象属性、⛔ 不绑本平台工程 JSON 内的对象、⛔ 无 PLC 地址。",
    prepareWorkflow: "工作台侧的准备动作 = 把设备按「红/黄/绿/原色」分别导出（需要动态的再单独出动态灰色或动态 GIF），拿到 WinCC/MCGS/博途里关联变量；不需要关联变量的则整体编组导出一张底背景直接进触摸屏。",
    controlPriority: "推荐优先级：通讯异常 > 故障 > 运行 > 停止（System_CommOK=0 统一显示灰态，避免 PLC 断线后画面仍显示「运行」）。",
    exampleVars: [
      {
        "name": "P101_Run",
        "type": "Bool",
        "meaning": "泵运行反馈",
        "screenUse": "显示运行层"
      },
      {
        "name": "P101_Fault",
        "type": "Bool",
        "meaning": "泵故障",
        "screenUse": "显示报警层并隐藏运行层"
      },
      {
        "name": "P101_Speed",
        "type": "Real",
        "meaning": "频率/转速",
        "screenUse": "切换速度等级或显示数值"
      },
      {
        "name": "V101_State",
        "type": "Int",
        "meaning": "阀门状态 0/1/2",
        "screenUse": "关闭/打开/故障三态"
      },
      {
        "name": "T101_Level",
        "type": "Real",
        "meaning": "液位 0–100%",
        "screenUse": "液位高度或序列帧索引（Index=Int(Level/10)，0～100% 映射 0～10 共 11 张）"
      },
      {
        "name": "Pipe_CW_Flow",
        "type": "Real",
        "meaning": "管路流量",
        "screenUse": "流动显隐与快慢等级（>0 显示流动层，<=0 仅静态管道）"
      },
      {
        "name": "System_CommOK",
        "type": "Bool",
        "meaning": "通讯状态",
        "screenUse": "通讯中断时统一置灰"
      }
    ],
    namingRules: {
      "samples": "P101_Base.png、P101_Run.gif、P101_Fault.png、Pipe_CW_Run.gif、Tank_T101_Level_00.png～Level_10.png",
      "rule_1": "位号_属性 两段式，下划线分隔（推断）",
      "rule_2": "位号首字母表设备类别：P=泵 V=阀 T=罐/温度（推断）",
      "rule_3": "管线变量以 Pipe_ 起头 + 介质代号大写（推断）",
      "rule_4": "系统级变量以 System_ 起头（推断）",
      "rule_5": "素材文件名 = 变量名/位号 + 状态或序号 + 扩展名",
      "rule_6": "素材文件名不要使用空格和特殊符号（文档原文）",
      "isMandatory": "未验证 —— 原文用词是「推荐命名」，文档未说明平台是否强制"
    },
    addressFormats: "⛔ 文档完全未出现任何 PLC 地址/寄存器/通讯参数格式（全文仅 1 处命中「建立 PLC/OPC/Modbus 通讯变量」，且非格式）⇒ 地址层必须另找来源（WinCC 变量管理 / MCGS 设备窗口）。",
    performanceLimit: "触摸屏项目不要同时播放过多大尺寸 GIF；优先裁剪动画区域、降低帧率与分辨率、同一页面只保留必要的动态层；10 个以上持续动画建议改图形列表/对象属性动画并做真机压力测试。",
    noteScreenshot: "★ 本字段当前不参与系统提示渲染（buildSystemPrompt 未读它）⇒ 仅供后续扩展/人工查阅。",
    screenshotEvidence: "本次 36 张截图未新增任何变量绑定知识：WinCC 侧只有一条控件清单项「WinCC Media Control」（图34），MCGS 侧只有「工程图库管理」对话框（图36）与工具箱「GIF」键（图35）。全部截图中 0 处 PLC 地址格式（与 D1 全文核查结论一致）。",
    ocrCaution: "凡把截图文案喂给 AI，必须先确认该图属于哪一版文案；同一功能在文档里存在 2–3 套按钮字面，见 sources/legDiscipline。",
  },
  sources: {
    primitives: "由 ai/tools.ts 的工具表自动生成（真值，不是手抄）—— 本件的 primitives 占位条在合并时整体丢弃。 ／ 由 ai/tools.ts 的工具表自动生成（真值，不是手抄）",
    stepTable: "_150交接\\分析-工作台操作视频-步骤表-20261003.json（视频腿 D2）＋ 本腿对 ai/tools.ts 的逐条复读（行号见《技能-工作台操作知识-20261003.md》§4）。 ／ 本件步骤 25–30 全部来自 D4-3 截图腿：图6/图7/图15/图18/图31/图9/图16/图17/图32，并逐条对克隆源码复核",
    glossary: "同上两条腿：D2 术语表 ＋ D1 术语表（32 条） ／ 本件术语 24 条全部来自 D4-3 截图腿逐字抄录 + 克隆源码对账（无一条凭记忆）",
    variableBinding: "D1 结构化 JSON（A1_变量绑定指南-结构化-20261003.json 的 binding_target_layer / variables / value_domains / naming_rules / address_formats / performance_limits 各节） ／ D1 结构化 JSON ＋ 本腿对 36 张截图的 0 处地址格式复核",
    hardwareConstraints: "D1 文档原文（导出注意事项/性能注意/工程建议）＋ ai/tools.ts:128-136 的 AiViewport 注释 ／ 图18/图31/图14/图22/图20/图21 截图文案 ＋ 克隆 InspectorControls.tsx:920,2092",
    fewShots: "本腿按 19 工具真名与参数键合成（非源码逐字样例，args 里的 <id> 为占位） ／ 本腿不新增：截图只证「有这些控件」，未证「一条完整多工具串」，⛔不编",
    evidenceGrades: "逐条证据等级（[D1]/[D2]/[源码 文件:行]/[推断]/[未验证]）见《技能-工作台操作知识-20261003.md》—— ⛔ 本接口没有等级字段，故不在本 JSON 里造额外的键。",
    note: "本件为 D4 第 2 任交付的可合并载荷；形状严格对齐 ai/skill-data.ts:62-88 的接口。36 张截图未读（详见人读件 §9），⛔ 未纳入。",
    legDiscipline: "文档与克隆站约 2 个月版本代差：文档截图无左栏 DESIGN LIBRARY；文档内并存 3 套按钮文案（旧版「单一设备 PNG/单板 PNG/单独的平台 GIF/点击提供对象后可操作」＝图4/5/19；新版「单设备 PNG/单管线 PNG/单管线 GIF/单动画 GIF/点击画布对象后可操作」＝图9/13/17；第三套「像素/打开JSON/全部 PNG/全景MP4」＝图22）。⛔所有界面字面一律以克隆源码为准。",
    screenshotLeg: "D4-3 截图读图腿 2026-10-03：解 word/media/ 36 张 + 18 张原生裁切复读 + 克隆源码逐条对账 ⇒《技能-文档截图要点-20261003.md》§1 逐图表、§3 不可用清单。文档顺序＝imageN，与 D1 索引号一致。",
  },
};

/**
 * 系统提示 = 硬约束 + 工具速查 + 不可用项 + 技能知识（有才写）。
 *
 * 工具参数表由 API 的 `tools[]` 参数给出，这里只列**名字 + 一句话**，
 * 免得同一份信息在请求里出现两次（省 token，也避免两处漂移）。
 *
 * ★ NP-94（task-179 · P1）：提示词必须**跟着实际授权状态走**。此前这里无条件写死
 *   「计划模式当前生效」，而闸门（ai/tools.ts:1686）只认 `allowExecution` ⇒
 *   用户打开授权后，模型仍在提示词里读到「写类工具一律返回 dry-run」，并据此
 *   **拒绝写**（task-178 r4：显式授权 ＋ 明确要求 `add_device`，模型仍回「不能改画布」）。
 *   `options.executionAllowed` 缺省 / `false` 时**输出与历史逐字节相同**（＝授权关时原行为不变）。
 */
export function buildSystemPrompt(
  skill: SgueAiSkillData = SGUE_AI_SKILL_DATA,
  options?: { executionAllowed?: boolean },
): string {
  const lines: string[] = [];
  lines.push("你是「工业组态工作台」的操作助手：用户用大白话说要做什么，你通过工具把它做到画布上。");
  lines.push("");
  lines.push("硬约束（违反即失败）：");
  lines.push("1. 只能通过工具改动画布；⛔ 不要假装点鼠标、也不要描述你做不到的动作。");
  lines.push("2. 改坐标前先读：read_canvas_metrics / read_project_summary。⛔ 不要用任何记忆里的固定尺寸。");
  lines.push("3. 加设备前先 list_assets 拿 assetId。⛔ 不要凭记忆编 assetId 或素材名。");
  lines.push("4. 汇报必须带**读回值**（对象数、坐标、id）。⛔ 不要说「已完成」却没核对。");
  lines.push("5. 用户要求不清时，先用一句话问清楚，再动手。");
  lines.push("6. 一次任务尽量少步数（上限 12 步）；能一次做完就不要拆成十次。");
  lines.push("");
  lines.push("可用工具（名字：用途）：");
  for (const tool of AI_TOOLS) lines.push(`- ${tool.name}：${tool.description}`);
  lines.push("");
  lines.push("当前不可用（相关素材/功能正在修，遇到就如实告诉用户，别硬做）：");
  for (const item of DISABLED_CAPABILITIES) lines.push(`- [${item.id}] ${item.text}`);
  lines.push("");
  if (options?.executionAllowed === true) {
    lines.push("★ 执行模式（当前生效）：用户已授权，你可以**直接调用写类工具**把画布改出来 ——");
    lines.push("  写类工具（add_device/add_pipe/add_animation/set_object_props/group_objects/undo/… ）会**真实执行**并落进工程，");
    lines.push("  ⛔ 不要只给计划、⛔ 不要问「要不要执行」、⛔ 不要等用户放行：该做就直接做。");
    lines.push("  每次写完**必须回报读回值**（对象数、坐标、id），并用读回值决定下一步（例：add_pipe 的 fromId/toId 要用 add_device 读回的 id）。");
  } else {
    lines.push("★ 计划模式（当前生效）：你**只能出计划**，不许假设自己能改画布 ——");
    lines.push("  写类工具（add_device/add_pipe/group_objects/undo/… ）现在一律返回 dry-run 计划，");
    lines.push("  用户说「执行」时面板只会回一句「当前为计划模式，尚未开放执行」。");
    lines.push("  所以：照常读现状、照常给**精确到参数**的步骤清单，⛔ 不要催用户「放行」、⛔ 不要说「已完成」。");
  }
  lines.push("");
  lines.push(buildAssetCategoryDigest());
  if (skill.stepTable.length > 0) {
    lines.push("");
    lines.push("操作步骤知识：");
    for (const row of skill.stepTable) lines.push(`- ${row.step}. ${row.action}${row.note ? `（${row.note}）` : ""}`);
  }
  if (skill.glossary.length > 0) {
    lines.push("");
    lines.push("术语表：");
    for (const item of skill.glossary) lines.push(`- ${item.term}：${item.meaning}`);
  }
  if (skill.hardwareConstraints.length > 0) {
    lines.push("");
    lines.push("现场约束：");
    for (const item of skill.hardwareConstraints) lines.push(`- ${item}`);
  }
  if (skill.fewShots.length > 0) {
    lines.push("");
    lines.push("范例：");
    for (const shot of skill.fewShots) {
      lines.push(`- 「${shot.user}」→ ${shot.steps.map((s) => s.tool).join(" → ")}`);
    }
  }
  return lines.join("\n");
}
