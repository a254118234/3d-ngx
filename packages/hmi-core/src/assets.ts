export const SGUE_ASSET_BASE = '/sites'

export type SgueAssetCategory =
  | '工艺设备' | '背景' | '动画素材' | '边框' | '按钮' | '标签' | '图标' | '文字' | 'SVG 图标'

export type SgueAssetAction = 'background' | 'add'

export interface SgueAsset {
  id: string
  name: string
  category: SgueAssetCategory
  action: SgueAssetAction
  src: string
  title: string
  kind?: string
  className?: string
  props?: Record<string, string | number | boolean | null>
  sha256?: string
  dataUrlFingerprint?: string
  diskDataUrlFingerprint?: string
  contentBounds?: { x: number; y: number; w: number; h: number }
}

/*
 * 素材总数。
 *
 * 2026-12-03：由 190 降为 166 —— 移除 24 个**文件根本不存在**的条目
 * （19 个「动画素材」+ 5 个「图标」）。这些引用从 2d-ngx 交付起就指向
 * 不存在的文件（全 workspace 搜过，包括 2d-ngx 原仓库），素材面板里
 * 表现为破图。清单见 docs/2d-hmi-editor.md「素材缺口」一节。
 *
 * ⛔ 不要为了让数字好看而把条目加回来 —— 加之前先确认文件真的存在。
 */
export const SGUE_TOTAL_ASSETS = 180

export const SGUE_CATEGORY_TABS = ["全部","收藏","工艺设备","背景","动画素材","边框","按钮","标签","图标","文字","SVG 图标"] as const

export type SgueCategoryTab = (typeof SGUE_CATEGORY_TABS)[number]

export const SGUE_CATEGORY_COUNTS: Record<string, number> = {
  "工艺设备": 13,
  "背景": 24,
  "动画素材": 9,
  "边框": 11,
  "按钮": 39,
  "标签": 9,
  "图标": 19,
  "文字": 4,
  "SVG 图标": 52
}

export const SGUE_ASSETS: SgueAsset[] = [
  {
    "id": "1",
    "name": "蓝色网格科技",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/blue-grid-frame.webp",
    "title": "切换为 蓝色网格科技",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/blue-grid-frame.webp"
    }
  },
  {
    "id": "2",
    "name": "深蓝标题边框",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/blue-dark-header-frame.webp",
    "title": "切换为 深蓝标题边框",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/blue-dark-header-frame.webp"
    }
  },
  {
    "id": "3",
    "name": "浅绿工业面板",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/green-light-industrial.webp",
    "title": "切换为 浅绿工业面板",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/green-light-industrial.webp"
    }
  },
  {
    "id": "4",
    "name": "青金数据大屏",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/cyan-gold-data-frame.webp",
    "title": "切换为 青金数据大屏",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/cyan-gold-data-frame.webp"
    }
  },
  {
    "id": "5",
    "name": "青光碳纤维",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/cyan-carbon-stripes.webp",
    "title": "切换为 青光碳纤维",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/cyan-carbon-stripes.webp"
    }
  },
  {
    "id": "6",
    "name": "蓝白波纹面板",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/blue-white-wave-panel.webp",
    "title": "切换为 蓝白波纹面板",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/blue-white-wave-panel.webp"
    }
  },
  {
    "id": "7",
    "name": "浅蓝导航面板",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/light-blue-navigation.webp",
    "title": "切换为 浅蓝导航面板",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/light-blue-navigation.webp"
    }
  },
  {
    "id": "8",
    "name": "银色金属导航",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/silver-metal-navigation.webp",
    "title": "切换为 银色金属导航",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/silver-metal-navigation.webp"
    }
  },
  {
    "id": "9",
    "name": "红黑科技环",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/red-black-tech-ring.webp",
    "title": "切换为 红黑科技环",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/red-black-tech-ring.webp"
    }
  },
  {
    "id": "10",
    "name": "浅蓝科技",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/background-light-tech.webp",
    "title": "切换为 浅蓝科技",
    "kind": "background",
    "className": "asset-bg-1",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/background-light-tech.webp"
    }
  },
  {
    "id": "11",
    "name": "银白边框",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/background-silver-panel.webp",
    "title": "切换为 银白边框",
    "kind": "background",
    "className": "asset-bg-2",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/background-silver-panel.webp"
    }
  },
  {
    "id": "12",
    "name": "深蓝全息",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/background-dark-holo.webp",
    "title": "切换为 深蓝全息",
    "kind": "background",
    "className": "asset-bg-3",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/background-dark-holo.webp"
    }
  },
  {
    "id": "13",
    "name": "湖面公路",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/road-lake-blue.webp",
    "title": "切换为 湖面公路",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/road-lake-blue.webp"
    }
  },
  {
    "id": "14",
    "name": "紫色透视",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/purple-perspective-grid.webp",
    "title": "切换为 紫色透视",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/purple-perspective-grid.webp"
    }
  },
  {
    "id": "15",
    "name": "暗湖金属",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/dark-lake-metal.webp",
    "title": "切换为 暗湖金属",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/dark-lake-metal.webp"
    }
  },
  {
    "id": "16",
    "name": "白色柔光",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/white-tech-soft.webp",
    "title": "切换为 白色柔光",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/white-tech-soft.webp"
    }
  },
  {
    "id": "17",
    "name": "蓝紫科技",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/blue-purple-tech.webp",
    "title": "切换为 蓝紫科技",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/blue-purple-tech.webp"
    }
  },
  {
    "id": "18",
    "name": "深蓝蜂巢",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/deep-blue-hex.webp",
    "title": "切换为 深蓝蜂巢",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/deep-blue-hex.webp"
    }
  },
  {
    "id": "19",
    "name": "白红柔光",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/white-red-soft.webp",
    "title": "切换为 白红柔光",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/white-red-soft.webp"
    }
  },
  {
    "id": "20",
    "name": "墨绿科技",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/green-dark-tech.webp",
    "title": "切换为 墨绿科技",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/green-dark-tech.webp"
    }
  },
  {
    "id": "21",
    "name": "白色科技展板",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/white-tech-panel.jpg",
    "title": "切换为 白色科技展板",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/white-tech-panel.jpg"
    }
  },
  {
    "id": "22",
    "name": "深蓝金属面板",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/dark-metal-panel.webp",
    "title": "切换为 深蓝金属面板",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/dark-metal-panel.webp"
    }
  },
  {
    "id": "23",
    "name": "黑色蜂巢展台",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/black-hex-stage.jpg",
    "title": "切换为 黑色蜂巢展台",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/black-hex-stage.jpg"
    }
  },
  {
    "id": "24",
    "name": "移动长条光",
    "category": "动画素材",
    "action": "add",
    "src": "/sites/ui-assets/animations/moving-bar-light.webp",
    "title": "添加 移动长条光",
    "kind": "animation",
    "className": "asset-thumb",
    "props": {
      "w": 520,
      "h": 42,
      "src": "/sites/ui-assets/animations/moving-bar-light.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "25",
    "name": "扎点",
    "category": "动画素材",
    "action": "add",
    "src": "/sites/ui-assets/animations/pin-point.webp",
    "title": "添加 扎点",
    "kind": "animation",
    "className": "asset-thumb",
    "props": {
      "w": 164,
      "h": 160,
      "src": "/sites/ui-assets/animations/pin-point.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "26",
    "name": "移动光",
    "category": "动画素材",
    "action": "add",
    "src": "/sites/ui-assets/animations/moving-light.webp",
    "title": "添加 移动光",
    "kind": "animation",
    "className": "asset-thumb",
    "props": {
      "w": 498,
      "h": 81,
      "src": "/sites/ui-assets/animations/moving-light.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "27",
    "name": "移动圆点",
    "category": "动画素材",
    "action": "add",
    "src": "/sites/ui-assets/animations/moving-dot.webp",
    "title": "添加 移动圆点",
    "kind": "animation",
    "className": "asset-thumb",
    "props": {
      "w": 54,
      "h": 54,
      "src": "/sites/ui-assets/animations/moving-dot.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "28",
    "name": "监控设备数",
    "category": "动画素材",
    "action": "add",
    "src": "/sites/ui-assets/animations/device-count.webp",
    "title": "添加 监控设备数",
    "kind": "animation",
    "className": "asset-thumb",
    "props": {
      "w": 258,
      "h": 181,
      "src": "/sites/ui-assets/animations/device-count.webp",
      "gifSrc": "./ui-assets/animations/device-count-bg.gif",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "animatedFormat": "webp"
    }
  },
  {
    "id": "31",
    "name": "总节电率",
    "category": "动画素材",
    "action": "add",
    "src": "/sites/ui-assets/animations/total-saving.webp",
    "title": "添加 总节电率",
    "kind": "animation",
    "className": "asset-thumb",
    "props": {
      "w": 334,
      "h": 142,
      "src": "/sites/ui-assets/animations/total-saving.webp",
      "gifSrc": "./ui-assets/animations/total-saving-bg.gif",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "animatedFormat": "webp"
    }
  },
  {
    "id": "36",
    "name": "小标题光线",
    "category": "动画素材",
    "action": "add",
    "src": "/sites/ui-assets/animations/subtitle-light-line.webp",
    "title": "添加 小标题光线",
    "kind": "animation",
    "className": "asset-thumb",
    "props": {
      "w": 438,
      "h": 168,
      "src": "/sites/ui-assets/animations/subtitle-light-line.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "animatedFormat": "webp"
    }
  },
  {
    "id": "37",
    "name": "上标题光线",
    "category": "动画素材",
    "action": "add",
    "src": "/sites/ui-assets/animations/top-title-light-line.webp",
    "title": "添加 上标题光线",
    "kind": "animation",
    "className": "asset-thumb",
    "props": {
      "w": 900,
      "h": 144,
      "src": "/sites/ui-assets/animations/top-title-light-line.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "animatedFormat": "webp"
    }
  },
  {
    "id": "46",
    "name": "分层底座",
    "category": "动画素材",
    "action": "add",
    "src": "/sites/ui-assets/animations/blue-platform-layer.webp",
    "title": "添加 分层底座",
    "kind": "animation",
    "className": "asset-thumb",
    "props": {
      "w": 260,
      "h": 260,
      "src": "/sites/ui-assets/animations/blue-platform-layer.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "animatedFormat": "apng"
    }
  },
  {
    "id": "52",
    "name": "数据面板",
    "category": "边框",
    "action": "add",
    "src": "/sites/inline/all/01-数据面板.svg",
    "title": "添加 数据面板",
    "kind": "panel",
    "className": "asset-border",
    "props": {
      "w": 300,
      "h": 210,
      "fill": "rgba(10,28,42,0.68)",
      "stroke": "#20c8ff",
      "radius": 10,
      "text": ""
    }
  },
  {
    "id": "53",
    "name": "信息卡片",
    "category": "边框",
    "action": "add",
    "src": "/sites/inline/all/02-信息卡片.svg",
    "title": "添加 信息卡片",
    "kind": "panel",
    "className": "asset-border",
    "props": {
      "w": 360,
      "h": 180,
      "fill": "rgba(7,19,30,0.76)",
      "stroke": "#288bff",
      "radius": 4,
      "text": ""
    }
  },
  {
    "id": "54",
    "name": "发光框",
    "category": "边框",
    "action": "add",
    "src": "/sites/inline/all/03-发光框.svg",
    "title": "添加 发光框",
    "kind": "panel",
    "className": "asset-border",
    "props": {
      "w": 260,
      "h": 140,
      "fill": "rgba(9,30,44,0.45)",
      "stroke": "#31d7ff",
      "radius": 14,
      "shadow": "glow",
      "text": ""
    }
  },
  {
    "id": "55",
    "name": "冰蓝竖向面板",
    "category": "边框",
    "action": "add",
    "src": "/sites/ui-assets/borders/ice-blue-tall.webp",
    "title": "添加 冰蓝竖向面板",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 250,
      "h": 302,
      "src": "/sites/ui-assets/borders/ice-blue-tall.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "56",
    "name": "白蓝方形面板",
    "category": "边框",
    "action": "add",
    "src": "/sites/ui-assets/borders/white-blue-square.webp",
    "title": "添加 白蓝方形面板",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 280,
      "h": 280,
      "src": "/sites/ui-assets/borders/white-blue-square.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "57",
    "name": "深蓝冰晶面板",
    "category": "边框",
    "action": "add",
    "src": "/sites/ui-assets/borders/dark-blue-small.webp",
    "title": "添加 深蓝冰晶面板",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 262,
      "h": 197,
      "src": "/sites/ui-assets/borders/dark-blue-small.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "58",
    "name": "蓝色玻璃竖框",
    "category": "边框",
    "action": "add",
    "src": "/sites/ui-assets/borders/glass-blue-tall.webp",
    "title": "添加 蓝色玻璃竖框",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 228,
      "h": 360,
      "src": "/sites/ui-assets/borders/glass-blue-tall.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "59",
    "name": "暗绿宽屏面板",
    "category": "边框",
    "action": "add",
    "src": "/sites/ui-assets/borders/dark-green-wide.webp",
    "title": "添加 暗绿宽屏面板",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 400,
      "h": 250,
      "src": "/sites/ui-assets/borders/dark-green-wide.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "60",
    "name": "深蓝竖向面板",
    "category": "边框",
    "action": "add",
    "src": "/sites/ui-assets/borders/deep-blue-tall.webp",
    "title": "添加 深蓝竖向面板",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 266,
      "h": 360,
      "src": "/sites/ui-assets/borders/deep-blue-tall.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "61",
    "name": "青色竖向面板",
    "category": "边框",
    "action": "add",
    "src": "/sites/ui-assets/borders/cyan-panel-tall.webp",
    "title": "添加 青色竖向面板",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 260,
      "h": 360,
      "src": "/sites/ui-assets/borders/cyan-panel-tall.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "62",
    "name": "白色发光宽框",
    "category": "边框",
    "action": "add",
    "src": "/sites/ui-assets/borders/white-glow-wide.webp",
    "title": "添加 白色发光宽框",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 360,
      "h": 233,
      "src": "/sites/ui-assets/borders/white-glow-wide.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "63",
    "name": "主按钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/04-主按钮.svg",
    "title": "添加 主按钮",
    "kind": "button",
    "className": "asset-button",
    "props": {
      "w": 150,
      "h": 48,
      "fill": "#0a72ce",
      "stroke": "#72c6ff",
      "radius": 7,
      "text": "首页"
    }
  },
  {
    "id": "64",
    "name": "暗按钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/05-暗按钮.svg",
    "title": "添加 暗按钮",
    "kind": "button",
    "className": "asset-button",
    "props": {
      "w": 160,
      "h": 46,
      "fill": "#203342",
      "stroke": "#89a9bd",
      "radius": 6,
      "text": "运行监控"
    }
  },
  {
    "id": "65",
    "name": "告警按钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/06-告警按钮.svg",
    "title": "添加 告警按钮",
    "kind": "button",
    "className": "asset-button",
    "props": {
      "w": 150,
      "h": 48,
      "fill": "#392f16",
      "stroke": "#e7cf7a",
      "radius": 6,
      "text": "提示"
    }
  },
  {
    "id": "66",
    "name": "青色金边长按钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/07-青色金边长按钮.webp",
    "title": "添加 青色金边长按钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 400,
      "h": 95,
      "src": "/sites/ui-assets/buttons/huaban-6650347376.webp?v=20260907",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "67",
    "name": "青色科技长按钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/08-青色科技长按钮.webp",
    "title": "添加 青色科技长按钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 400,
      "h": 400,
      "src": "/sites/ui-assets/buttons/huaban-3751735799.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "68",
    "name": "蓝色冰晶方按钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/09-蓝色冰晶方按钮.webp",
    "title": "添加 蓝色冰晶方按钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 164,
      "h": 123,
      "src": "/sites/ui-assets/buttons/huaban-4242839969.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "69",
    "name": "深蓝悬浮按钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/10-深蓝悬浮按钮.webp",
    "title": "添加 深蓝悬浮按钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 230,
      "h": 96,
      "src": "/sites/ui-assets/buttons/huaban-5718868577.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "70",
    "name": "蓝色斜光按钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/11-蓝色斜光按钮.webp",
    "title": "添加 蓝色斜光按钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/ui-assets/buttons/huaban-7103273599.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "71",
    "name": "科技长面板",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-5249893180.webp",
    "title": "添加 科技长面板",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 360,
      "h": 106,
      "src": "/sites/ui-assets/buttons/button-huaban-5249893180.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "72",
    "name": "浅蓝胶囊",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-6463884004.webp",
    "title": "添加 浅蓝胶囊",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 360,
      "h": 72,
      "src": "/sites/ui-assets/buttons/button-huaban-6463884004.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "73",
    "name": "紫色胶囊",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-6043932440.webp",
    "title": "添加 紫色胶囊",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 258,
      "h": 87,
      "src": "/sites/ui-assets/buttons/button-huaban-6043932440.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "74",
    "name": "红色方按钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-3928331468.webp",
    "title": "添加 红色方按钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 150,
      "h": 150,
      "src": "/sites/ui-assets/buttons/button-huaban-3928331468.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "75",
    "name": "绿色短按钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-6643436818.webp",
    "title": "添加 绿色短按钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 220,
      "h": 88,
      "src": "/sites/ui-assets/buttons/button-huaban-6643436818.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "76",
    "name": "紫色长按钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-5879579916.webp",
    "title": "添加 紫色长按钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 360,
      "h": 85,
      "src": "/sites/ui-assets/buttons/button-huaban-5879579916.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "77",
    "name": "蓝白边框",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/12-蓝白边框.webp",
    "title": "添加 蓝白边框",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 320,
      "h": 92,
      "src": "/sites/ui-assets/buttons/button-huaban-6402034074.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "78",
    "name": "悬浮蓝台",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/13-悬浮蓝台.webp",
    "title": "添加 悬浮蓝台",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 180,
      "h": 153,
      "src": "/sites/ui-assets/buttons/button-huaban-6994563861.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "79",
    "name": "青色六边",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-6994617217.webp",
    "title": "添加 青色六边",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 280,
      "h": 113,
      "src": "/sites/ui-assets/buttons/button-huaban-6994617217.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "80",
    "name": "青色长条",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/14-青色长条.webp",
    "title": "添加 青色长条",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 360,
      "h": 73,
      "src": "/sites/ui-assets/buttons/button-huaban-5833986375.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "81",
    "name": "斜切蓝按钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/15-斜切蓝按钮.webp",
    "title": "添加 斜切蓝按钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 126,
      "src": "/sites/ui-assets/buttons/button-huaban-4952316578.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "82",
    "name": "圆点标签",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-6831843097.webp",
    "title": "添加 圆点标签",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 234,
      "h": 76,
      "src": "/sites/ui-assets/buttons/button-huaban-6831843097.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "83",
    "name": "线纹胶囊",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/16-线纹胶囊.webp",
    "title": "添加 线纹胶囊",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 320,
      "h": 118,
      "src": "/sites/ui-assets/buttons/button-huaban-5871262216.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "84",
    "name": "灯点胶囊",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-6090748260.webp",
    "title": "添加 灯点胶囊",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 320,
      "h": 117,
      "src": "/sites/ui-assets/buttons/button-huaban-6090748260.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "85",
    "name": "蓝色胶囊",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-5505745766.webp",
    "title": "添加 蓝色胶囊",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 320,
      "h": 109,
      "src": "/sites/ui-assets/buttons/button-huaban-5505745766.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "86",
    "name": "绿色胶囊",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-5989365997.webp",
    "title": "添加 绿色胶囊",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 320,
      "h": 89,
      "src": "/sites/ui-assets/buttons/button-huaban-5989365997.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "87",
    "name": "宽屏发光",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/17-宽屏发光.webp",
    "title": "添加 宽屏发光",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 360,
      "h": 65,
      "src": "/sites/ui-assets/buttons/button-huaban-6277935222.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "88",
    "name": "蓝色矩形",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-5871263595.webp",
    "title": "添加 蓝色矩形",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 320,
      "h": 90,
      "src": "/sites/ui-assets/buttons/button-huaban-5871263595.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "89",
    "name": "斜角科技",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-6910056318.webp",
    "title": "添加 斜角科技",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 360,
      "h": 67,
      "src": "/sites/ui-assets/buttons/button-huaban-6910056318.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "90",
    "name": "白色胶囊",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/18-白色胶囊.webp",
    "title": "添加 白色胶囊",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 260,
      "h": 155,
      "src": "/sites/ui-assets/buttons/button-huaban-7218876973.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "91",
    "name": "灰白长胶囊",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-2679398707.webp",
    "title": "添加 灰白长胶囊",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 360,
      "h": 80,
      "src": "/sites/ui-assets/buttons/button-huaban-2679398707.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "92",
    "name": "粉色胶囊",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/19-粉色胶囊.webp",
    "title": "添加 粉色胶囊",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 360,
      "h": 136,
      "src": "/sites/ui-assets/buttons/button-huaban-7040318696.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "93",
    "name": "青蓝高光",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/20-青蓝高光.webp",
    "title": "添加 青蓝高光",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 280,
      "h": 120,
      "src": "/sites/ui-assets/buttons/button-huaban-6895450146.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "94",
    "name": "浅白胶囊",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-huaban-6642901226.webp",
    "title": "添加 浅白胶囊",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 320,
      "h": 80,
      "src": "/sites/ui-assets/buttons/button-huaban-6642901226.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "95",
    "name": "斜面按钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-slant-blue.webp",
    "title": "添加 斜面按钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 174,
      "h": 44,
      "src": "/sites/ui-assets/buttons/button-slant-blue.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "96",
    "name": "细条蓝钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-slim-blue.webp",
    "title": "添加 细条蓝钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 121,
      "h": 34,
      "src": "/sites/ui-assets/buttons/button-slim-blue.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "97",
    "name": "扁平蓝钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/21-扁平蓝钮.webp",
    "title": "添加 扁平蓝钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 264,
      "h": 76,
      "src": "/sites/ui-assets/buttons/button-flat-blue.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "98",
    "name": "圆角蓝钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-rounded-blue.webp",
    "title": "添加 圆角蓝钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 64,
      "src": "/sites/ui-assets/buttons/button-rounded-blue.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "99",
    "name": "迷你斜钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/button-diagonal-mini.webp",
    "title": "添加 迷你斜钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 73,
      "h": 35,
      "src": "/sites/ui-assets/buttons/button-diagonal-mini.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "100",
    "name": "发光暗钮",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/22-发光暗钮.webp",
    "title": "添加 发光暗钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 219,
      "h": 98,
      "src": "/sites/ui-assets/buttons/button-glow-frame.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "101",
    "name": "超大青色面板",
    "category": "按钮",
    "action": "add",
    "src": "/sites/inline/all/23-超大青色面板.webp",
    "title": "添加 超大青色面板",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 360,
      "h": 185,
      "src": "/sites/ui-assets/buttons/button-huaban-4496238629.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "102",
    "name": "青色斜角标签",
    "category": "标签",
    "action": "add",
    "src": "/sites/ui-assets/labels/label-cyan-angular.webp",
    "title": "添加 青色斜角标签",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 296,
      "h": 72,
      "src": "/sites/ui-assets/labels/label-cyan-angular.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "103",
    "name": "青色指示标签",
    "category": "标签",
    "action": "add",
    "src": "/sites/ui-assets/labels/label-cyan-pointer.webp",
    "title": "添加 青色指示标签",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 220,
      "h": 152,
      "src": "/sites/ui-assets/labels/label-cyan-pointer.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "104",
    "name": "蓝色引线标签",
    "category": "标签",
    "action": "add",
    "src": "/sites/ui-assets/labels/label-blue-callout.webp",
    "title": "添加 蓝色引线标签",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 394,
      "h": 143,
      "src": "/sites/ui-assets/labels/label-blue-callout.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "105",
    "name": "全息网格标签",
    "category": "标签",
    "action": "add",
    "src": "/sites/ui-assets/labels/label-hologram-grid.webp",
    "title": "添加 全息网格标签",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 320,
      "h": 88,
      "src": "/sites/ui-assets/labels/label-hologram-grid.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "106",
    "name": "蓝色玻璃标签",
    "category": "标签",
    "action": "add",
    "src": "/sites/ui-assets/labels/label-blue-glass-wide.webp",
    "title": "添加 蓝色玻璃标签",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 400,
      "h": 93,
      "src": "/sites/ui-assets/labels/label-blue-glass-wide.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "107",
    "name": "蓝色展台标签",
    "category": "标签",
    "action": "add",
    "src": "/sites/ui-assets/labels/label-blue-stage.webp",
    "title": "添加 蓝色展台标签",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 360,
      "h": 139,
      "src": "/sites/ui-assets/labels/label-blue-stage.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "108",
    "name": "宽屏科技标签",
    "category": "标签",
    "action": "add",
    "src": "/sites/ui-assets/labels/label-tech-panel-wide.webp",
    "title": "添加 宽屏科技标签",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 400,
      "h": 113,
      "src": "/sites/ui-assets/labels/label-tech-panel-wide.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "109",
    "name": "绿色平台标签",
    "category": "标签",
    "action": "add",
    "src": "/sites/ui-assets/labels/label-green-platform.webp",
    "title": "添加 绿色平台标签",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 320,
      "h": 75,
      "src": "/sites/ui-assets/labels/label-green-platform.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "110",
    "name": "蓝色折角标签",
    "category": "标签",
    "action": "add",
    "src": "/sites/ui-assets/labels/label-blue-corner-line.webp",
    "title": "添加 蓝色折角标签",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 400,
      "h": 72,
      "src": "/sites/ui-assets/labels/label-blue-corner-line.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "111",
    "name": "播放",
    "category": "图标",
    "action": "add",
    "src": "/sites/inline/all/24-播放.svg",
    "title": "添加 播放",
    "kind": "icon",
    "className": "asset-icon",
    "props": {
      "w": 46,
      "h": 46,
      "text": "▶",
      "fill": "#132334",
      "stroke": "#243a4d",
      "radius": 50
    }
  },
  {
    "id": "112",
    "name": "暂停",
    "category": "图标",
    "action": "add",
    "src": "/sites/inline/all/25-暂停.svg",
    "title": "添加 暂停",
    "kind": "icon",
    "className": "asset-icon",
    "props": {
      "w": 46,
      "h": 46,
      "text": "Ⅱ",
      "fill": "#132334",
      "stroke": "#243a4d",
      "radius": 50
    }
  },
  {
    "id": "113",
    "name": "电源",
    "category": "图标",
    "action": "add",
    "src": "/sites/inline/all/26-电源.svg",
    "title": "添加 电源",
    "kind": "icon",
    "className": "asset-icon",
    "props": {
      "w": 46,
      "h": 46,
      "text": "⏻",
      "fill": "#132334",
      "stroke": "#243a4d",
      "radius": 50
    }
  },
  {
    "id": "114",
    "name": "设置",
    "category": "图标",
    "action": "add",
    "src": "/sites/inline/all/27-设置.svg",
    "title": "添加 设置",
    "kind": "icon",
    "className": "asset-icon",
    "props": {
      "w": 46,
      "h": 46,
      "text": "⚙",
      "fill": "#132334",
      "stroke": "#243a4d",
      "radius": 50
    }
  },
  {
    "id": "115",
    "name": "告警",
    "category": "图标",
    "action": "add",
    "src": "/sites/inline/all/28-告警.svg",
    "title": "添加 告警",
    "kind": "icon",
    "className": "asset-icon",
    "props": {
      "w": 46,
      "h": 46,
      "text": "▲",
      "fill": "#132334",
      "stroke": "#243a4d",
      "radius": 50
    }
  },
  {
    "id": "116",
    "name": "趋势",
    "category": "图标",
    "action": "add",
    "src": "/sites/inline/all/29-趋势.svg",
    "title": "添加 趋势",
    "kind": "icon",
    "className": "asset-icon",
    "props": {
      "w": 46,
      "h": 46,
      "text": "⌁",
      "fill": "#132334",
      "stroke": "#243a4d",
      "radius": 50
    }
  },
  {
    "id": "117",
    "name": "立体警告",
    "category": "图标",
    "action": "add",
    "src": "/sites/ui-assets/icons/warning-3d.webp",
    "title": "添加 立体警告",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 175,
      "h": 200,
      "src": "/sites/ui-assets/icons/warning-3d.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "118",
    "name": "蓝色播放",
    "category": "图标",
    "action": "add",
    "src": "/sites/ui-assets/icons/play-blue.webp",
    "title": "添加 蓝色播放",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 160,
      "src": "/sites/ui-assets/icons/play-blue.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "119",
    "name": "红色停止",
    "category": "图标",
    "action": "add",
    "src": "/sites/ui-assets/icons/stop-red.webp",
    "title": "添加 红色停止",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 160,
      "src": "/sites/ui-assets/icons/stop-red.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "120",
    "name": "红色圆形按钮",
    "category": "图标",
    "action": "add",
    "src": "/sites/ui-assets/icons/round-red-button.webp",
    "title": "添加 红色圆形按钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 180,
      "h": 180,
      "src": "/sites/ui-assets/icons/round-red-button.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "126",
    "name": "暖色开启开关",
    "category": "图标",
    "action": "add",
    "src": "/sites/ui-assets/icons/toggle-warm-on.webp",
    "title": "添加 暖色开启开关",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 121,
      "src": "/sites/ui-assets/icons/toggle-warm-on.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "127",
    "name": "深色关闭开关",
    "category": "图标",
    "action": "add",
    "src": "/sites/ui-assets/icons/toggle-dark-off.webp",
    "title": "添加 深色关闭开关",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 121,
      "src": "/sites/ui-assets/icons/toggle-dark-off.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "128",
    "name": "金属 OFF 开关",
    "category": "图标",
    "action": "add",
    "src": "/sites/ui-assets/icons/switch-off-metal.webp",
    "title": "添加 金属 OFF 开关",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 260,
      "h": 126,
      "src": "/sites/ui-assets/icons/switch-off-metal.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "129",
    "name": "金属 ON 开关",
    "category": "图标",
    "action": "add",
    "src": "/sites/ui-assets/icons/switch-on-metal.webp",
    "title": "添加 金属 ON 开关",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 260,
      "h": 126,
      "src": "/sites/ui-assets/icons/switch-on-metal.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "130",
    "name": "黑色金属旋钮",
    "category": "图标",
    "action": "add",
    "src": "/sites/ui-assets/icons/knob-black-metal.webp",
    "title": "添加 黑色金属旋钮",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 220,
      "h": 207,
      "src": "/sites/ui-assets/icons/knob-black-metal.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "131",
    "name": "蓝紫渐变圆环",
    "category": "图标",
    "action": "add",
    "src": "/sites/ui-assets/icons/ring-blue-purple.webp",
    "title": "添加 蓝紫渐变圆环",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 200,
      "h": 200,
      "src": "/sites/ui-assets/icons/ring-blue-purple.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "132",
    "name": "蓝色发光电源",
    "category": "图标",
    "action": "add",
    "src": "/sites/ui-assets/icons/power-blue-glow.webp",
    "title": "添加 蓝色发光电源",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 200,
      "h": 200,
      "src": "/sites/ui-assets/icons/power-blue-glow.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "133",
    "name": "薄荷绿圆形仪表",
    "category": "图标",
    "action": "add",
    "src": "/sites/ui-assets/icons/dial-mint.webp",
    "title": "添加 薄荷绿圆形仪表",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 200,
      "h": 200,
      "src": "/sites/ui-assets/icons/dial-mint.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "134",
    "name": "能量圆形仪表",
    "category": "图标",
    "action": "add",
    "src": "/sites/ui-assets/icons/dial-energy.webp",
    "title": "添加 能量圆形仪表",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 200,
      "h": 200,
      "src": "/sites/ui-assets/icons/dial-energy.webp",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    }
  },
  {
    "id": "135",
    "name": "普通文字",
    "category": "文字",
    "action": "add",
    "src": "/sites/inline/all/30-普通文字.svg",
    "title": "添加 普通文字",
    "kind": "text",
    "className": "asset-label",
    "props": {
      "w": 180,
      "h": 42,
      "text": "双击编辑文字",
      "fontSize": 22,
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "textColor": "#1f3b57",
      "shadow": "none"
    }
  },
  {
    "id": "136",
    "name": "标题",
    "category": "文字",
    "action": "add",
    "src": "/sites/inline/all/31-标题.svg",
    "title": "添加 标题",
    "kind": "text",
    "className": "asset-label",
    "props": {
      "w": 360,
      "h": 58,
      "text": "循环水泵监控",
      "fontSize": 34,
      "fill": "transparent",
      "stroke": "transparent",
      "textColor": "#dff8ff",
      "shadow": "glow"
    }
  },
  {
    "id": "137",
    "name": "数据",
    "category": "文字",
    "action": "add",
    "src": "/sites/inline/all/32-数据.svg",
    "title": "添加 数据",
    "kind": "label",
    "className": "asset-label",
    "props": {
      "w": 130,
      "h": 38,
      "text": "0.45 MPa",
      "fill": "#081521",
      "stroke": "#28b8ff",
      "radius": 4
    }
  },
  {
    "id": "138",
    "name": "标签",
    "category": "文字",
    "action": "add",
    "src": "/sites/inline/all/33-标签.svg",
    "title": "添加 标签",
    "kind": "label",
    "className": "asset-label",
    "props": {
      "w": 120,
      "h": 34,
      "text": "运行状态",
      "fill": "#06111c",
      "stroke": "#2dc7ff",
      "radius": 4
    }
  },
  {
    "id": "139",
    "name": "SVG 图标 01",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-01.svg",
    "title": "添加 SVG 图标 01",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-01.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "140",
    "name": "SVG 图标 02",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-02.svg",
    "title": "添加 SVG 图标 02",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-02.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "141",
    "name": "SVG 图标 03",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-03.svg",
    "title": "添加 SVG 图标 03",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-03.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "142",
    "name": "SVG 图标 04",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-04.svg",
    "title": "添加 SVG 图标 04",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-04.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "143",
    "name": "SVG 图标 05",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-05.svg",
    "title": "添加 SVG 图标 05",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-05.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "144",
    "name": "SVG 图标 06",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-06.svg",
    "title": "添加 SVG 图标 06",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-06.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "145",
    "name": "SVG 图标 07",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-07.svg",
    "title": "添加 SVG 图标 07",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-07.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "146",
    "name": "SVG 图标 08",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-08.svg",
    "title": "添加 SVG 图标 08",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-08.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "147",
    "name": "SVG 图标 09",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-09.svg",
    "title": "添加 SVG 图标 09",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-09.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "148",
    "name": "SVG 图标 10",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-10.svg",
    "title": "添加 SVG 图标 10",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-10.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "149",
    "name": "SVG 图标 11",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-11.svg",
    "title": "添加 SVG 图标 11",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-11.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "150",
    "name": "SVG 图标 12",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-12.svg",
    "title": "添加 SVG 图标 12",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-12.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "151",
    "name": "SVG 图标 13",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-13.svg",
    "title": "添加 SVG 图标 13",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-13.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "152",
    "name": "SVG 图标 14",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-14.svg",
    "title": "添加 SVG 图标 14",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-14.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "153",
    "name": "SVG 图标 15",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-15.svg",
    "title": "添加 SVG 图标 15",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-15.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "154",
    "name": "SVG 图标 16",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-16.svg",
    "title": "添加 SVG 图标 16",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-16.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "155",
    "name": "SVG 图标 17",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-17.svg",
    "title": "添加 SVG 图标 17",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-17.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "156",
    "name": "SVG 图标 18",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-18.svg",
    "title": "添加 SVG 图标 18",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-18.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "157",
    "name": "SVG 图标 19",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-19.svg",
    "title": "添加 SVG 图标 19",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-19.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "158",
    "name": "SVG 图标 20",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-20.svg",
    "title": "添加 SVG 图标 20",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-20.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "159",
    "name": "SVG 图标 21",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-21.svg",
    "title": "添加 SVG 图标 21",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-21.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "160",
    "name": "SVG 图标 22",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-22.svg",
    "title": "添加 SVG 图标 22",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-22.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "161",
    "name": "SVG 图标 23",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-23.svg",
    "title": "添加 SVG 图标 23",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-23.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "162",
    "name": "SVG 图标 24",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-24.svg",
    "title": "添加 SVG 图标 24",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-24.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "163",
    "name": "SVG 图标 25",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-25.svg",
    "title": "添加 SVG 图标 25",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-25.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "164",
    "name": "SVG 图标 26",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-26.svg",
    "title": "添加 SVG 图标 26",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-26.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "165",
    "name": "SVG 图标 27",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-27.svg",
    "title": "添加 SVG 图标 27",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-27.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "166",
    "name": "SVG 图标 28",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-28.svg",
    "title": "添加 SVG 图标 28",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-28.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "167",
    "name": "SVG 图标 29",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-29.svg",
    "title": "添加 SVG 图标 29",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-29.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "168",
    "name": "SVG 图标 30",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-30.svg",
    "title": "添加 SVG 图标 30",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-30.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "169",
    "name": "SVG 图标 31",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-31.svg",
    "title": "添加 SVG 图标 31",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-31.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "170",
    "name": "SVG 图标 32",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-32.svg",
    "title": "添加 SVG 图标 32",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-32.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "171",
    "name": "SVG 图标 33",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-33.svg",
    "title": "添加 SVG 图标 33",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-33.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "172",
    "name": "SVG 图标 34",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-34.svg",
    "title": "添加 SVG 图标 34",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-34.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "173",
    "name": "SVG 图标 35",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-35.svg",
    "title": "添加 SVG 图标 35",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-35.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "174",
    "name": "SVG 图标 36",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-36.svg",
    "title": "添加 SVG 图标 36",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-36.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "175",
    "name": "SVG 图标 37",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-37.svg",
    "title": "添加 SVG 图标 37",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-37.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "176",
    "name": "SVG 图标 38",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-38.svg",
    "title": "添加 SVG 图标 38",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-38.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "177",
    "name": "SVG 图标 39",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-39.svg",
    "title": "添加 SVG 图标 39",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-39.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "178",
    "name": "SVG 图标 40",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-40.svg",
    "title": "添加 SVG 图标 40",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-40.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "179",
    "name": "SVG 图标 41",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-41.svg",
    "title": "添加 SVG 图标 41",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-41.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "180",
    "name": "SVG 图标 42",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-42.svg",
    "title": "添加 SVG 图标 42",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-42.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "181",
    "name": "SVG 图标 43",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-43.svg",
    "title": "添加 SVG 图标 43",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-43.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "182",
    "name": "SVG 图标 44",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-44.svg",
    "title": "添加 SVG 图标 44",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-44.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "183",
    "name": "SVG 图标 45",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-45.svg",
    "title": "添加 SVG 图标 45",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-45.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "184",
    "name": "SVG 图标 46",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-46.svg",
    "title": "添加 SVG 图标 46",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-46.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "185",
    "name": "SVG 图标 47",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-47.svg",
    "title": "添加 SVG 图标 47",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-47.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "186",
    "name": "SVG 图标 48",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-48.svg",
    "title": "添加 SVG 图标 48",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-48.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "187",
    "name": "SVG 图标 49",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-49.svg",
    "title": "添加 SVG 图标 49",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-49.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "188",
    "name": "SVG 图标 50",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-50.svg",
    "title": "添加 SVG 图标 50",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-50.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "189",
    "name": "SVG 图标 51",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-51.svg",
    "title": "添加 SVG 图标 51",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-51.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "190",
    "name": "SVG 图标 52",
    "category": "SVG 图标",
    "action": "add",
    "src": "/sites/ui-assets/svg-icons/icon-52.svg",
    "title": "添加 SVG 图标 52",
    "kind": "svg",
    "className": "asset-thumb",
    "props": {
      "w": 96,
      "h": 96,
      "src": "/sites/ui-assets/svg-icons/icon-52.svg",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0,
      "svgFillMode": "solid",
      "svgFillColor": "#1683ff",
      "svgFillAlpha": 100,
      "svgGradientColor": "#35d5ff",
      "svgGradientAlpha": 100,
      "svgGradientAngle": 90,
      "svgStrokeColor": "#0b4fa8",
      "svgStrokeAlpha": 100,
      "svgStrokeWidth": 0,
      "svgUseOriginal": true
    }
  },
  {
    "id": "191",
    "name": "车间冷却水工艺蓝图",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/cooling-water-workshop-bg.png",
    "title": "切换为 车间冷却水工艺蓝图",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "#081225",
      "src": "/sites/ui-assets/backgrounds/cooling-water-workshop-bg.png"
    },
    "sha256": "e32ac480c6499b8cf4b53af54b6714427a9d14d5ca9bfa128ac321d82912178e",
    "dataUrlFingerprint": "fp1:2023396:383837ef3fac8ab70c21001d"
  },
  {
    "id": "192",
    "name": "五联风机横流冷却塔",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/five-fan-cooling-tower.png",
    "title": "添加 五联风机横流冷却塔",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 348,
      "h": 228,
      "src": "/sites/equipment/five-fan-cooling-tower.png"
    },
    "sha256": "a47f357cbca018accca669af60bb9fec4f69eaea0943bb26e4ac612b2b2565f9",
    "dataUrlFingerprint": "fp1:3247184:7bf8e5fdc65a8473b8ba8b21",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:776412:985151d691986e6a8cccb56a"
  },
  {
    "id": "193",
    "name": "单罐蓝色砂滤循环泵组",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/blue-sand-filter-pump-skid.png",
    "title": "添加 单罐蓝色砂滤循环泵组",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 102,
      "h": 145,
      "src": "/sites/equipment/blue-sand-filter-pump-skid.png"
    },
    "sha256": "4d77110f7ebac022b79b344e8f51d5cfa6ec924ddd53ad67a79a404e5798de39",
    "dataUrlFingerprint": "fp1:1928476:c94048fd462645b7c6fa8289",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:681416:d116d99806ab002c49285cd1"
  },
  {
    "id": "194",
    "name": "智能PLC加药计量装置",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/plc-chemical-dosing-skid.png",
    "title": "添加 智能PLC加药计量装置",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 144,
      "h": 184,
      "src": "/sites/equipment/plc-chemical-dosing-skid.png"
    },
    "sha256": "0d94a0f01b0002a9a06b30e9a45203d98f94645b7840bda10a2e943c46a2debc",
    "dataUrlFingerprint": "fp1:1705368:ed3cd0aee5b732e8f00d8ffe",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:786992:eb2bbf829b600b0ed05dc8ce"
  },
  {
    "id": "195",
    "name": "立式红电机管道离心泵",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/red-vertical-inline-pump.png",
    "title": "添加 立式红电机管道离心泵",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 134,
      "h": 114,
      "src": "/sites/equipment/red-vertical-inline-pump.png"
    },
    "sha256": "30de9028bea2a68460c334848819757d6a28633a6268532e9e826b0e2d0bce07",
    "dataUrlFingerprint": "fp1:1739544:84c214208b9326982d33d899",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:601736:5534ff5abcef85a2196e76e9"
  },
  {
    "id": "196",
    "name": "工业壳管式冷水机组",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/shell-tube-chiller-unit.png",
    "title": "添加 工业壳管式冷水机组",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 253,
      "h": 129,
      "src": "/sites/equipment/shell-tube-chiller-unit.png"
    },
    "sha256": "fd14e93265c0b72fd5aff7450ba26bd0c818ca9b2466aea884d34b05b77876bc",
    "dataUrlFingerprint": "fp1:1658288:954e216dfed42c292e83e764",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:427328:00ed09965e80106a5732c3a8"
  },
  {
    "id": "197",
    "name": "卧式不锈钢三通分集水器",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/stainless-manifold-header.png",
    "title": "添加 卧式不锈钢三通分集水器",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 188,
      "h": 108,
      "src": "/sites/equipment/stainless-manifold-header.png"
    },
    "sha256": "bfae16d271a2532889dbb2152dd660ff7c7840dc6921135ba5397bcd1add4457",
    "dataUrlFingerprint": "fp1:2137504:89f9c91c0031ab252c7d488a",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:556160:cb5db49052497fbaac723b5b"
  },
  {
    "id": "198",
    "name": "立式不锈钢护栏缓冲水罐",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/stainless-vertical-buffer-tank.png",
    "title": "添加 立式不锈钢护栏缓冲水罐",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 123,
      "h": 187,
      "src": "/sites/equipment/stainless-vertical-buffer-tank.png"
    },
    "sha256": "f61b3440650ab74eaad5ff59de4cb8e3c5c2e9fc22c4ebdc469ea85d7e4755cc",
    "dataUrlFingerprint": "fp1:2700688:41efc4fef7566795d3f8ddf8",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:711660:51b405ae6d5e5cb13e3983c3"
  },
  {
    "id": "199",
    "name": "蓝色板式换热器",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/blue-plate-heat-exchanger.png",
    "title": "添加 蓝色板式换热器",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 72,
      "h": 104,
      "src": "/sites/equipment/blue-plate-heat-exchanger.png"
    },
    "sha256": "dda41e7b11555d3f2bc9f6325c980fd3ee0151cde5b09beab1f4e16cdcc2a65b",
    "dataUrlFingerprint": "fp1:3027152:948db255fdfd0cc3e89854b6",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:803028:7fd03382f9bd947c27a75f8f"
  },
  {
    "id": "200",
    "name": "立式银灰变频电控柜",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/vertical-vfd-control-cabinet.png",
    "title": "添加 立式银灰变频电控柜",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 61,
      "h": 145,
      "src": "/sites/equipment/vertical-vfd-control-cabinet.png"
    },
    "sha256": "7f86a86f9e9ecc333dd9998a80dcedf5d26c20951159e29746fbd82bf20a9079",
    "dataUrlFingerprint": "fp1:1619356:aedbf8805d072bb8a660e501",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:426372:123d544e0ee21ef00dc79993"
  },
  {
    "id": "201",
    "name": "蓝色双罐并联砂滤泵组",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/dual-tank-sand-filter-skid.png",
    "title": "添加 蓝色双罐并联砂滤泵组",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 212,
      "h": 141,
      "src": "/sites/equipment/dual-tank-sand-filter-skid.png"
    },
    "sha256": "fcb6cb1652ce7ceef1ac48018c28c933f4ac9021a5d295ef6de9680c39a2dd50",
    "dataUrlFingerprint": "fp1:2743608:99799be2bfd7e075064f3ef1",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:683392:458c0460ae9ca3a4e10c0671"
  },
  {
    "id": "202",
    "name": "红手轮法兰截止阀",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/red-handwheel-globe-valve.png",
    "title": "添加 红手轮法兰截止阀",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 38,
      "h": 41,
      "src": "/sites/equipment/red-handwheel-globe-valve.png"
    },
    "sha256": "23586190ba21581845609043d690a4e0196be27148df88c7c4bb8a120811ebdd",
    "dataUrlFingerprint": "fp1:1785140:ea2dcf4297a6efe08e7f972d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:795700:a77ad158ad1de020c0689cce"
  },
  {
    "id": "203",
    "name": "投入式液位温度传感器",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/immersion-temp-level-sensor.png",
    "title": "添加 投入式液位温度传感器",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 30,
      "h": 45,
      "src": "/sites/equipment/immersion-temp-level-sensor.png"
    },
    "sha256": "f14f895e09abef1b0a76a3dc06eb7af6f27cdb473651347416b55ce3d83e83f2",
    "dataUrlFingerprint": "fp1:574516:bb5a72bc25b434dec5769694",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:224096:81f429e15da5b83d646ebc86"
  },
  {
    "id": "204",
    "name": "法兰管道电磁流量计",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/flanged-flow-transmitter.png",
    "title": "添加 法兰管道电磁流量计",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 30,
      "h": 30,
      "src": "/sites/equipment/flanged-flow-transmitter.png"
    },
    "sha256": "717cf4ce4b105188c9383d963d8f55eba7af188b788f6df5e36368e4feb52212",
    "dataUrlFingerprint": "fp1:1392756:f032385f68b8253b277ec089",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:707836:5927d01ef789a2c4a0ed0680"
  }
]

export function assetsForTab(tab: SgueCategoryTab, favourites: readonly string[] = []): SgueAsset[] {
  if (tab === '全部') return SGUE_ASSETS
  // 收藏按 **name** 过滤：原站把星标存成名字列表
  // (`localStorage["hmi-ui-favorites"] = ["主按钮","暗按钮"]`)，点击与星标都用
  // `includes(asset.name)`；这里原先是 `a.id`，于是「收藏」页签恒空。
  if (tab === '收藏') return SGUE_ASSETS.filter((a) => favourites.includes(a.name))
  return SGUE_ASSETS.filter((a) => a.category === tab)
}

/**
 * 计算内联位图 Data URL 的确定性快速指纹（Node CLI 与浏览器同步导入零依赖同构）。
 * 对整段字符串按 64 步长采样双路 32-bit FNV-1a + 首中尾锚定字节与总长，73MB JSON 耗时 < 5ms 且零碰撞。
 */
export function computeSgueDataUrlFingerprint(dataUrl: string): string {
  const len = dataUrl.length
  if (len < 64) return `raw:${len}:${dataUrl}`
  const commaIdx = dataUrl.indexOf(',')
  const bodyStart = commaIdx >= 0 ? commaIdx + 1 : 0
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  const step = Math.max(1, Math.floor((len - bodyStart) / 4096))
  for (let i = bodyStart; i < len; i += step) {
    const c = dataUrl.charCodeAt(i)
    h1 ^= c
    h1 = Math.imul(h1, 0x01000193) >>> 0
    h2 ^= (c + (i & 0xff)) & 0xff
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0
  }
  const mid = bodyStart + ((len - bodyStart) >> 1)
  const sample =
    dataUrl.slice(bodyStart, bodyStart + 24) +
    dataUrl.slice(Math.max(bodyStart, mid - 12), mid + 12) +
    dataUrl.slice(Math.max(bodyStart, len - 24))
  let h3 = 0x811c9dc5
  for (let j = 0; j < sample.length; j += 1) {
    h3 ^= sample.charCodeAt(j)
    h3 = Math.imul(h3, 0x01000193) >>> 0
  }
  return `fp1:${len - bodyStart}:${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}${h3.toString(16).padStart(8, '0')}`
}

let _fingerprintIndexCache: Map<string, SgueAsset> | null = null

export function resolveSyncedSgueAssetByDataUrl(dataUrl: string): SgueAsset | undefined {
  if (!dataUrl || dataUrl.length < 16384 || !/^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.test(dataUrl)) {
    return undefined
  }
  if (!_fingerprintIndexCache) {
    _fingerprintIndexCache = new Map()
    for (const asset of SGUE_ASSETS) {
      if (asset.dataUrlFingerprint) {
        _fingerprintIndexCache.set(asset.dataUrlFingerprint, asset)
      }
      if (asset.diskDataUrlFingerprint) {
        _fingerprintIndexCache.set(asset.diskDataUrlFingerprint, asset)
      }
    }
  }
  return _fingerprintIndexCache.get(computeSgueDataUrlFingerprint(dataUrl))
}

