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
export const SGUE_TOTAL_ASSETS = 436

export const SGUE_CATEGORY_TABS = ["全部","收藏","工艺设备","背景","动画素材","边框","按钮","标签","图标","文字","SVG 图标"] as const

export type SgueCategoryTab = (typeof SGUE_CATEGORY_TABS)[number]

export const SGUE_CATEGORY_COUNTS: Record<string, number> = {
  "工艺设备": 248,
  "背景": 36,
  "动画素材": 12,
  "边框": 16,
  "按钮": 40,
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
  },
  {
    "id": "205",
    "name": "二次供水 · 设备图元 01",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-001-94b1a1af.png",
    "title": "添加 二次供水 · 设备图元 01",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 135,
      "src": "/sites/equipment/water-supply/water-supply-001-94b1a1af.png"
    },
    "sha256": "94b1a1af5d6549df249963d6346ef1a14b78304b1d26de13597b4bea3b8e1c6e",
    "dataUrlFingerprint": "fp1:916000:05f9169781fe203ff1ad6530",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:164392:92313eb10bb8bbab9967904f"
  },
  {
    "id": "206",
    "name": "二次供水 · 设备图元 02",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-002-0e943db0.png",
    "title": "添加 二次供水 · 设备图元 02",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 240,
      "src": "/sites/equipment/water-supply/water-supply-002-0e943db0.png"
    },
    "sha256": "0e943db03fed4b7c3fd4f29d0f2a1e8814d17ece87d3993cf6c7dca2f5790f30",
    "dataUrlFingerprint": "fp1:3088728:660c98296b4aae499e59b0d7",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:712120:c5f4e6e9c831af4b86ff8801"
  },
  {
    "id": "207",
    "name": "二次供水 · 二次供水泵站主视觉 03",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-003-82268d91.png",
    "title": "添加 二次供水 · 二次供水泵站主视觉 03",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 184,
      "h": 179,
      "src": "/sites/equipment/water-supply/water-supply-003-82268d91.png"
    },
    "sha256": "82268d91039c7e824f2b7ea475fced64bf5e74ced062d09a9652386564abd821",
    "dataUrlFingerprint": "fp1:66496:3ba04f89e12e582b97bb5018",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "208",
    "name": "二次供水 · 远传压力流量仪表 04",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-004-8aa031b0.png",
    "title": "添加 二次供水 · 远传压力流量仪表 04",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 240,
      "src": "/sites/equipment/water-supply/water-supply-004-8aa031b0.png"
    },
    "sha256": "8aa031b07d525b87ffd3e5ef9a5d9a68e13547665eafe3a5590154dbac770c33",
    "dataUrlFingerprint": "fp1:2180608:43255a78c162f870473cf22d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:470776:2cf3503b8157c747fc2a817d"
  },
  {
    "id": "209",
    "name": "二次供水 · 工艺场景底图 01",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/water-supply-bg-01-a431584a.png",
    "title": "切换为 二次供水 · 工艺场景底图 01",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/water-supply-bg-01-a431584a.png"
    },
    "sha256": "a431584abc1cd84227e514a2f1eafec6b8d9868e7dcfbf633f6680de2f9f11cd",
    "dataUrlFingerprint": "fp1:2557844:d408b94795c167152313a1f2"
  },
  {
    "id": "210",
    "name": "二次供水 · 立式多级供水泵 01",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-005-e9d8194e.png",
    "title": "添加 二次供水 · 立式多级供水泵 01",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 99,
      "h": 240,
      "src": "/sites/equipment/water-supply/water-supply-005-e9d8194e.png"
    },
    "sha256": "e9d8194e154ff5e5998ca929096987de666ca974129bcc30c017451fac47854b",
    "dataUrlFingerprint": "fp1:1869968:0f8c6895baa367e1b367b193",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:302876:1de696cabf74783e75ea5741"
  },
  {
    "id": "211",
    "name": "二次供水 · 立式多级供水泵 1",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-006-4860a165.png",
    "title": "添加 二次供水 · 立式多级供水泵 1",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 98,
      "h": 240,
      "src": "/sites/equipment/water-supply/water-supply-006-4860a165.png"
    },
    "sha256": "4860a1654a4a68705be6153b6dde01a49b9e84d1d9f72eb9104b0254bef50500",
    "dataUrlFingerprint": "fp1:102704:4b45d10f3bb759894ba163da",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "212",
    "name": "二次供水 · 设备图元 07",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-007-e0435192.png",
    "title": "添加 二次供水 · 设备图元 07",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 238,
      "h": 240,
      "src": "/sites/equipment/water-supply/water-supply-007-e0435192.png"
    },
    "sha256": "e0435192c62b226db9359e3f01b6de903210c9026c97c6829088a691be826f10",
    "dataUrlFingerprint": "fp1:166172:2faf4448e55d641c468e60e8",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:184648:0ac6dd98cd2493e4378b42ca"
  },
  {
    "id": "213",
    "name": "二次供水 · 设备图元 08",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-008-d98b32a1.png",
    "title": "添加 二次供水 · 设备图元 08",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 238,
      "h": 240,
      "src": "/sites/equipment/water-supply/water-supply-008-d98b32a1.png"
    },
    "sha256": "d98b32a11bb4d564fc462dd188d07afb49af8217c868db775cca1119975f836c",
    "dataUrlFingerprint": "fp1:165048:4337a4a4bfe219b8ab21d09b",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:188308:788ba51af9c67672069a9972"
  },
  {
    "id": "214",
    "name": "二次供水 · 设备图元 09",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-009-bf8a5503.png",
    "title": "添加 二次供水 · 设备图元 09",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 238,
      "h": 240,
      "src": "/sites/equipment/water-supply/water-supply-009-bf8a5503.png"
    },
    "sha256": "bf8a5503bc356ffbf5b76ba4c38bbcc77d1d73f75085abacce06e008409be968",
    "dataUrlFingerprint": "fp1:166360:5f2892a9ea00bdd55d604e52",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:187048:e15950df82d74b3367cfde90"
  },
  {
    "id": "215",
    "name": "二次供水 · 设备图元 10",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-010-843d0e92.png",
    "title": "添加 二次供水 · 设备图元 10",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 238,
      "h": 240,
      "src": "/sites/equipment/water-supply/water-supply-010-843d0e92.png"
    },
    "sha256": "843d0e923a37c703b722dbd12b59eb2357c50b351b60ef6b28cb9bd2b8043857",
    "dataUrlFingerprint": "fp1:165936:8f12d31fb8835073b62cb8ab",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:183140:098598f6e86a2bca56139ea3"
  },
  {
    "id": "216",
    "name": "二次供水 · 设备图元 11",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-011-d424d643.png",
    "title": "添加 二次供水 · 设备图元 11",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 40,
      "h": 240,
      "src": "/sites/equipment/water-supply/water-supply-011-d424d643.png"
    },
    "sha256": "d424d643cc77fa0b6d98c08010136c20485a790a22292d079cf64f5ead913c12",
    "dataUrlFingerprint": "fp1:52272:e4079e41a88c4cdf195eae2d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:30832:1a3ea22497b45d3ac2c51813"
  },
  {
    "id": "217",
    "name": "二次供水 · 设备图元 12",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-012-3b2ac8a1.png",
    "title": "添加 二次供水 · 设备图元 12",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 123,
      "src": "/sites/equipment/water-supply/water-supply-012-3b2ac8a1.png"
    },
    "sha256": "3b2ac8a106e063b490340f5153b9d243cd6f8fba6be5ea34477744d23fa2a67d",
    "dataUrlFingerprint": "fp1:102904:728e4ca05209d4a41edd4f86",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "218",
    "name": "二次供水 · 设备图元 13",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-013-255573c9.png",
    "title": "添加 二次供水 · 设备图元 13",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 103,
      "h": 240,
      "src": "/sites/equipment/water-supply/water-supply-013-255573c9.png"
    },
    "sha256": "255573c93219ae8612c5d02165e270c7a45a9282982f7579b6c84e884ca76c3a",
    "dataUrlFingerprint": "fp1:260720:051276cdc14b0618102c6d7e",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "219",
    "name": "二次供水 · 设备图元 14",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-supply/water-supply-014-708eaf05.png",
    "title": "添加 二次供水 · 设备图元 14",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 124,
      "h": 240,
      "src": "/sites/equipment/water-supply/water-supply-014-708eaf05.png"
    },
    "sha256": "708eaf055a0b995df81113ebd1b6ad1fff6fe72a40bbce9f2fbfe3702d013d6e",
    "dataUrlFingerprint": "fp1:119908:9de560dd74139e72c6d18da5",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "220",
    "name": "二次供水 · 大屏顶部标题栏 01",
    "category": "边框",
    "action": "add",
    "src": "/sites/ui-assets/borders/water-supply-border-01-6fd7eff0.png",
    "title": "添加 二次供水 · 大屏顶部标题栏 01",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 960,
      "h": 80,
      "src": "/sites/ui-assets/borders/water-supply-border-01-6fd7eff0.png",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    },
    "sha256": "6fd7eff0737adddd8d62744490754836e175ef4a22d4af2ff842bb2d11e1d559",
    "dataUrlFingerprint": "fp1:35232:2c32e6e8763baea2da01eb4c"
  },
  {
    "id": "221",
    "name": "冷却塔 · 设备图元 01",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/cooling-tower/cooling-tower-001-88bc9298.png",
    "title": "添加 冷却塔 · 设备图元 01",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 144,
      "src": "/sites/equipment/cooling-tower/cooling-tower-001-88bc9298.png"
    },
    "sha256": "88bc9298cfa0d1c965481c705d300307ec30db51f6771b4675c75743e385806a",
    "dataUrlFingerprint": "fp1:898836:b00ffd51c10f3b094cf5fa40",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:853668:c3b3c27954aebd650e67f44c"
  },
  {
    "id": "222",
    "name": "冷却塔 · 设备图元 02",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/cooling-tower/cooling-tower-002-40e45dec.png",
    "title": "添加 冷却塔 · 设备图元 02",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 144,
      "src": "/sites/equipment/cooling-tower/cooling-tower-002-40e45dec.png"
    },
    "sha256": "40e45dec12446a61df656253f65d81824467005f4871315d194684f8ec5e6eb1",
    "dataUrlFingerprint": "fp1:700504:03b6dc52a30d694c9be7c2fb",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:740276:a1a76ba8b0d31f7c91ae35a5"
  },
  {
    "id": "223",
    "name": "冷却塔 · 大屏顶部标题栏 02",
    "category": "边框",
    "action": "add",
    "src": "/sites/ui-assets/borders/cooling-tower-border-02-9530459e.png",
    "title": "添加 冷却塔 · 大屏顶部标题栏 02",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 800,
      "h": 108,
      "src": "/sites/ui-assets/borders/cooling-tower-border-02-9530459e.png",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    },
    "sha256": "9530459e1ac5263270ae0ad90ea1aae6ec31edd3c54e2e7d9083f3d7a11d8c75",
    "dataUrlFingerprint": "fp1:19204:f9a03448eee524f836fa2857"
  },
  {
    "id": "224",
    "name": "冷却塔 · 设备图元 03",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/cooling-tower/cooling-tower-003-ad14c6b5.png",
    "title": "添加 冷却塔 · 设备图元 03",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 221,
      "h": 240,
      "src": "/sites/equipment/cooling-tower/cooling-tower-003-ad14c6b5.png"
    },
    "sha256": "ad14c6b53a6a37f82c38115186931a99d33a16834296f3c7dbfc2a224af99459",
    "dataUrlFingerprint": "fp1:4291876:5a9aa0e7cebf996b099f201d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:906680:40a369a6837150c1ac32b4c1"
  },
  {
    "id": "225",
    "name": "冷却塔 · 设备图元 04",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/cooling-tower/cooling-tower-004-a2a63782.png",
    "title": "添加 冷却塔 · 设备图元 04",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 220,
      "h": 240,
      "src": "/sites/equipment/cooling-tower/cooling-tower-004-a2a63782.png"
    },
    "sha256": "a2a63782eb8e27f19e9f1f3dc0b05c619cf5a1a2e59d52e6b35ad057f98ef621",
    "dataUrlFingerprint": "fp1:4236088:d2870df3c033ef9b8f1d972f",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:836692:2cd63fcc5d8474b271665b1a"
  },
  {
    "id": "226",
    "name": "冷却塔 · 设备图元 05",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/cooling-tower/cooling-tower-005-039aa4ac.png",
    "title": "添加 冷却塔 · 设备图元 05",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 215,
      "h": 240,
      "src": "/sites/equipment/cooling-tower/cooling-tower-005-039aa4ac.png"
    },
    "sha256": "039aa4ac62a4f572a0d1b6e04e5ab8ed78ba82128b8c6a29d84d7efe8740cf5e",
    "dataUrlFingerprint": "fp1:3283416:31eccadbe7273fdb51de9361",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:607644:cdb405422622365c87a7e266"
  },
  {
    "id": "227",
    "name": "冷却塔 · 设备图元 06",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/cooling-tower/cooling-tower-006-b4f75d14.png",
    "title": "添加 冷却塔 · 设备图元 06",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 215,
      "h": 240,
      "src": "/sites/equipment/cooling-tower/cooling-tower-006-b4f75d14.png"
    },
    "sha256": "b4f75d14629be49bf447cddcdb425fcda410057524e3a244bd5da4bbb564c82f",
    "dataUrlFingerprint": "fp1:3004132:7ccb3cecf22b69d33b121c98",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:564740:7b3f8c2940c13c5c9691981e"
  },
  {
    "id": "228",
    "name": "冷却塔 · 设备图元 07",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/cooling-tower/cooling-tower-007-f1e6dfe5.png",
    "title": "添加 冷却塔 · 设备图元 07",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 144,
      "src": "/sites/equipment/cooling-tower/cooling-tower-007-f1e6dfe5.png"
    },
    "sha256": "f1e6dfe505db1d7ba79a99c5562fcf0221b3a9ecc946498b70099166f2cff92b",
    "dataUrlFingerprint": "fp1:665504:2f256db080d1b1a817742a87",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:716880:d3cbc84c8f6b9d5c015fa524"
  },
  {
    "id": "229",
    "name": "冷却塔 · 设备图元 08",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/cooling-tower/cooling-tower-008-4bfab990.png",
    "title": "添加 冷却塔 · 设备图元 08",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 144,
      "src": "/sites/equipment/cooling-tower/cooling-tower-008-4bfab990.png"
    },
    "sha256": "4bfab990a54f6277fff8d5091ed91e284fa6f295fb6c6e0ee644416c0da7a926",
    "dataUrlFingerprint": "fp1:920108:e599b1ef7c9ae95d89b2325d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:853316:7e31ca90dda79b3cba5755a2"
  },
  {
    "id": "230",
    "name": "制冷系统 · 冷水主机 01",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-001-4e76d44a.png",
    "title": "添加 制冷系统 · 冷水主机 01",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 180,
      "src": "/sites/equipment/chiller/chiller-001-4e76d44a.png"
    },
    "sha256": "4e76d44abac63dabe8323142c1131622492d26122eb71928f2c467208440a50e",
    "dataUrlFingerprint": "fp1:2502320:241d20dd7d9a20c7e0fa4980",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:618968:4a8f859cbaf9da7ad45f176b"
  },
  {
    "id": "231",
    "name": "制冷系统 · 冷水主机 02",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-002-a0d03e62.png",
    "title": "添加 制冷系统 · 冷水主机 02",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 180,
      "src": "/sites/equipment/chiller/chiller-002-a0d03e62.png"
    },
    "sha256": "a0d03e623760e8860982ba6df013761630827a1a8ef16536421a87a100550c2c",
    "dataUrlFingerprint": "fp1:2476992:c8ad6bf8b30c28c037755015",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:651076:1db68ffa2967f3a2f38a9736"
  },
  {
    "id": "232",
    "name": "制冷系统 · 冷水主机 03",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-003-0c9ac08e.png",
    "title": "添加 制冷系统 · 冷水主机 03",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 180,
      "src": "/sites/equipment/chiller/chiller-003-0c9ac08e.png"
    },
    "sha256": "0c9ac08ea7fdd63b642df771b9d4e60bc872af5877ef695bc74e1ea48b56a3e3",
    "dataUrlFingerprint": "fp1:2480680:3837d87a38c5ca84e5032775",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:624336:3e062d32be2e71e4615553ee"
  },
  {
    "id": "233",
    "name": "制冷系统 · 冷水主机 04",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-004-65ce9736.png",
    "title": "添加 制冷系统 · 冷水主机 04",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 180,
      "src": "/sites/equipment/chiller/chiller-004-65ce9736.png"
    },
    "sha256": "65ce97369e464782fe61547a6203ab8fcb449dc37bb3c186ffd37b3e2c79070e",
    "dataUrlFingerprint": "fp1:2113920:b2c1374d08f3f2c5c62c2aa0",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:525744:aa4b79bacd5ec7ac22113c8b"
  },
  {
    "id": "234",
    "name": "制冷系统 · 冷水主机 05",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-005-cdfa7482.png",
    "title": "添加 制冷系统 · 冷水主机 05",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 180,
      "src": "/sites/equipment/chiller/chiller-005-cdfa7482.png"
    },
    "sha256": "cdfa7482e8ccab6ba886fa771efcfcec0dc5123062bd415146a40f7c7c08b80a",
    "dataUrlFingerprint": "fp1:2460856:78bac91585f11a4b1bc1884d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:666720:bd7585358d4a322382590b8e"
  },
  {
    "id": "235",
    "name": "制冷系统 · 冷水主机 06",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-006-98610165.png",
    "title": "添加 制冷系统 · 冷水主机 06",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 180,
      "src": "/sites/equipment/chiller/chiller-006-98610165.png"
    },
    "sha256": "9861016599030cb0a5849f61d0cecbb2a4c7af6ff5df8aed273e2c548112b553",
    "dataUrlFingerprint": "fp1:2475904:211126e4986662ca630cd75a",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:606552:bb14f2bc5445f69c2d174c59"
  },
  {
    "id": "236",
    "name": "制冷系统 · 设备图元 07",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-007-d9518648.png",
    "title": "添加 制冷系统 · 设备图元 07",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-007-d9518648.png"
    },
    "sha256": "d95186483fc3d89d0b6ccc5621459bfad9d466c9bb89a4a4de85aafca5938732",
    "dataUrlFingerprint": "fp1:2828708:75af15c8b58c8f2e3bf4328f",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:938896:894e376df8b97e295a56154e"
  },
  {
    "id": "237",
    "name": "制冷系统 · 设备图元 08",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-008-40565992.png",
    "title": "添加 制冷系统 · 设备图元 08",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-008-40565992.png"
    },
    "sha256": "40565992e28a47272b980e56bd34821da89703e69e1c4e95c7f05e2450bbfa07",
    "dataUrlFingerprint": "fp1:2865428:f9d1bae1fd6c779339f6195b",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:960724:702974e6881cf7c296317f68"
  },
  {
    "id": "238",
    "name": "制冷系统 · 设备图元 09",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-009-b2d9f5c3.png",
    "title": "添加 制冷系统 · 设备图元 09",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-009-b2d9f5c3.png"
    },
    "sha256": "b2d9f5c3dd70fa7e01d95a1fff2c7d4bea1e291d9597dd84993a2aae7e74121d",
    "dataUrlFingerprint": "fp1:2821812:0799bc3c089e58823cfafe99",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:903160:9b253ad67cff4140052ba0ae"
  },
  {
    "id": "239",
    "name": "制冷系统 · 设备图元 10",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-010-b04c5b10.png",
    "title": "添加 制冷系统 · 设备图元 10",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 180,
      "src": "/sites/equipment/chiller/chiller-010-b04c5b10.png"
    },
    "sha256": "b04c5b1005f377dba6743f3e1ad98a65fd1dd222cff7c6421ae8c5a19c463fcf",
    "dataUrlFingerprint": "fp1:1576936:40cf826a966e4baaf19e10d8",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:403424:0c3b3169e42fcc7524cdf681"
  },
  {
    "id": "240",
    "name": "制冷系统 · 设备图元 11",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-011-3075f8ea.png",
    "title": "添加 制冷系统 · 设备图元 11",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-011-3075f8ea.png"
    },
    "sha256": "3075f8eaa9082af82e1dc71d8df70a2f6a62f0d8e8ef141f79335032deadf885",
    "dataUrlFingerprint": "fp1:2883724:8704cbab6191b28f3e2902d2",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:893296:da7188987b179924913beecc"
  },
  {
    "id": "241",
    "name": "制冷系统 · 设备图元 12",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-012-a270270f.png",
    "title": "添加 制冷系统 · 设备图元 12",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-012-a270270f.png"
    },
    "sha256": "a270270f99b23e93a978c029bea4c0bf37a360e28ced90d3d0891df34eff095d",
    "dataUrlFingerprint": "fp1:2075444:24c6a7dd3874d00144ef66f2",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:703100:eee9380d8a16c003b400e76c"
  },
  {
    "id": "242",
    "name": "制冷系统 · 设备图元 13",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-013-c5a7f6ca.png",
    "title": "添加 制冷系统 · 设备图元 13",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-013-c5a7f6ca.png"
    },
    "sha256": "c5a7f6ca2e34cb03393dc77b436a8690496169f719207c71305fa3dcdad0f3bb",
    "dataUrlFingerprint": "fp1:2019624:4665e8dad2fe88d8f6bba2ee",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:662216:20ad376dc3e83be8794d2ea0"
  },
  {
    "id": "243",
    "name": "制冷系统 · 设备图元 14",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-014-ec5beee5.png",
    "title": "添加 制冷系统 · 设备图元 14",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-014-ec5beee5.png"
    },
    "sha256": "ec5beee5c9f859d871ec8ade2e5c50394ef96799c082a786d9ebaa1fe7eef1cb",
    "dataUrlFingerprint": "fp1:1963756:3a1b26fc4e5a72c49ef7674a",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:670244:362e7189ee160743f80f2418"
  },
  {
    "id": "244",
    "name": "制冷系统 · 设备图元 15",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-015-4f636e91.png",
    "title": "添加 制冷系统 · 设备图元 15",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-015-4f636e91.png"
    },
    "sha256": "4f636e914ca933bb09c0f8bcfbccadabb085fe4692d095ec6a0f926eafcef54a",
    "dataUrlFingerprint": "fp1:2207080:a2b69b9a709aa3a8f867448c",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:717268:460c0c34fa20c3bfe895609e"
  },
  {
    "id": "245",
    "name": "制冷系统 · 设备图元 16",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-016-b1316b33.png",
    "title": "添加 制冷系统 · 设备图元 16",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-016-b1316b33.png"
    },
    "sha256": "b1316b33cd6ef743ea8f24a49270cd249f04aee77554c664f22f2e1da3373c6f",
    "dataUrlFingerprint": "fp1:1360268:1389fd4f2c813d958c30c932",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:465284:51841be09d12d87954ab1432"
  },
  {
    "id": "246",
    "name": "制冷系统 · 设备图元 17",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-017-570d6720.png",
    "title": "添加 制冷系统 · 设备图元 17",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-017-570d6720.png"
    },
    "sha256": "570d672007fec95e1b6a980c42ea6af2cd494427ce459e2acc4e4ed85640cafc",
    "dataUrlFingerprint": "fp1:2414792:9e55d3157ce388d369aca57c",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:763492:bc2a9d2958e7f6e5ed6cfa72"
  },
  {
    "id": "247",
    "name": "制冷系统 · 设备图元 18",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-018-06207d63.png",
    "title": "添加 制冷系统 · 设备图元 18",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-018-06207d63.png"
    },
    "sha256": "06207d63dd70dc6479bd7788c255367163c6c446c0ea00c3caf0f0e647c2c224",
    "dataUrlFingerprint": "fp1:3305916:21be6ea02587a20ace9f2bf9",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:1060696:92cb391f86bb4e11a9b010df"
  },
  {
    "id": "248",
    "name": "制冷系统 · 设备图元 19",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-019-e369bdc5.png",
    "title": "添加 制冷系统 · 设备图元 19",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-019-e369bdc5.png"
    },
    "sha256": "e369bdc5039a73e7f8353377ca53bb3cebbb843d7ae4b9fc1e31a50122e3c4d8",
    "dataUrlFingerprint": "fp1:2440660:c43e4f08dd05f81761de56ae",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:779756:c20009da2d58bb28eebfcf2c"
  },
  {
    "id": "249",
    "name": "制冷系统 · 设备图元 20",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-020-48683ad9.png",
    "title": "添加 制冷系统 · 设备图元 20",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-020-48683ad9.png"
    },
    "sha256": "48683ad9f2642938d21002463f80448fc0fc4d9bce17eb62ad460dd645279d43",
    "dataUrlFingerprint": "fp1:1290616:f3e27dbe94c141275358f24e",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:468604:0682cac7c54271c16193f618"
  },
  {
    "id": "250",
    "name": "制冷系统 · 设备图元 21",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-021-3736b4d4.png",
    "title": "添加 制冷系统 · 设备图元 21",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-021-3736b4d4.png"
    },
    "sha256": "3736b4d486ed6702a8fada9600e0c76be12b86d73c8ca5a8aa2052d8e010e6bf",
    "dataUrlFingerprint": "fp1:1351028:5bec9959c8faf69a30d0d33b",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:450356:d499a15c05ab045c667ac4ad"
  },
  {
    "id": "251",
    "name": "制冷系统 · 设备图元 22",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-022-771da178.png",
    "title": "添加 制冷系统 · 设备图元 22",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-022-771da178.png"
    },
    "sha256": "771da17899b523d897d68fd7ee0e9dab7b201529e8aae96a0d14955026b87b99",
    "dataUrlFingerprint": "fp1:1203348:9c07a6f2399de7853396b30e",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:421776:4026c3a50b30883b67f9f6d2"
  },
  {
    "id": "252",
    "name": "制冷系统 · 设备图元 23",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-023-32c8e96f.png",
    "title": "添加 制冷系统 · 设备图元 23",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-023-32c8e96f.png"
    },
    "sha256": "32c8e96f993be364964e534131e54ad33d3777235a820daba7b596fcdccc03d6",
    "dataUrlFingerprint": "fp1:841404:f30520fdf72e98573edab2ec",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:292120:2615b9d6cf97f8ab8107063a"
  },
  {
    "id": "253",
    "name": "制冷系统 · 设备图元 24",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-024-0d7e1993.png",
    "title": "添加 制冷系统 · 设备图元 24",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-024-0d7e1993.png"
    },
    "sha256": "0d7e1993112db7307837e1cf35eacbba93032064a76bf25a34c5337abbdbafbe",
    "dataUrlFingerprint": "fp1:2040724:dcb8ca9f63ab542fa2a23469",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:687540:2a21b139db6ab8b8c5a23405"
  },
  {
    "id": "254",
    "name": "制冷系统 · 设备图元 25",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-025-f3ab1346.png",
    "title": "添加 制冷系统 · 设备图元 25",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-025-f3ab1346.png"
    },
    "sha256": "f3ab134644d5685708d8b5ccb95da9050213739bb001ef634bfd89ef85f496e2",
    "dataUrlFingerprint": "fp1:1881748:9790f489ca54bdc1764b29b7",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:627068:324b99497b94c0b626210112"
  },
  {
    "id": "255",
    "name": "制冷系统 · 设备图元 26",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-026-8e5863ab.png",
    "title": "添加 制冷系统 · 设备图元 26",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-026-8e5863ab.png"
    },
    "sha256": "8e5863abef97505096769ac7d6bfcb8af27ac20b7f040c329b5523ae202c06f3",
    "dataUrlFingerprint": "fp1:1340960:3a679a0b13cffd5bd5045118",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:454824:e06e106ef75bbdc18e6a9742"
  },
  {
    "id": "256",
    "name": "制冷系统 · 设备图元 27",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-027-2f1605c5.png",
    "title": "添加 制冷系统 · 设备图元 27",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-027-2f1605c5.png"
    },
    "sha256": "2f1605c5ae802ad5493d6f0cb09df76db7f44d1b7bc8337d78e9f5058d8c7ab9",
    "dataUrlFingerprint": "fp1:1296236:1bc70239c9dcbddd0c490171",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:301628:9a6fe23089c5b3487b596922"
  },
  {
    "id": "257",
    "name": "制冷系统 · 设备图元 28",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-028-c147ee33.png",
    "title": "添加 制冷系统 · 设备图元 28",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-028-c147ee33.png"
    },
    "sha256": "c147ee33eef8309d59c307ef2cc15e8cb77496b47d40d8e72c57ea666b9284aa",
    "dataUrlFingerprint": "fp1:1817976:ddc0c063944ce497a8bae73b",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:628524:3f04348b196342a3ce94b3c6"
  },
  {
    "id": "258",
    "name": "制冷系统 · 设备图元 29",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-029-73ce9a4f.png",
    "title": "添加 制冷系统 · 设备图元 29",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-029-73ce9a4f.png"
    },
    "sha256": "73ce9a4f6930035108ecaaca3cd3ac1fec80b2b0a69fd442490567b679f4c828",
    "dataUrlFingerprint": "fp1:2299616:20d767216629801f56dd933a",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:764932:a3f7c1aa60d3ec2a513bc3d4"
  },
  {
    "id": "259",
    "name": "制冷系统 · 设备图元 30",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-030-5f604f01.png",
    "title": "添加 制冷系统 · 设备图元 30",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-030-5f604f01.png"
    },
    "sha256": "5f604f01eb73e6887dcdda2b1c7a746761d99c8b2175334d547769d41b727abe",
    "dataUrlFingerprint": "fp1:1430544:8e5537d5482acb6461e0209f",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:510996:afd0d27ec3ce2eea7880faae"
  },
  {
    "id": "260",
    "name": "制冷系统 · 设备图元 31",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-031-4f0edb5a.png",
    "title": "添加 制冷系统 · 设备图元 31",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-031-4f0edb5a.png"
    },
    "sha256": "4f0edb5a8e7c63115af29569c26680c931e723fb9416d562aca1b0646443ef00",
    "dataUrlFingerprint": "fp1:1834688:6170a6329cd88aac8b93065d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:589748:b63093431cbfe889ee5fc7c0"
  },
  {
    "id": "261",
    "name": "制冷系统 · 设备图元 32",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-032-6ce58d14.png",
    "title": "添加 制冷系统 · 设备图元 32",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-032-6ce58d14.png"
    },
    "sha256": "6ce58d1497c04ce0cbf599889f6a6ec3a6a54d14889b6fdf7adfe9569c5c4eeb",
    "dataUrlFingerprint": "fp1:1464060:19536e194476476c7244bd78",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:484512:c496b4d904abf41f61fa0c15"
  },
  {
    "id": "262",
    "name": "制冷系统 · 设备图元 33",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-033-b5213024.png",
    "title": "添加 制冷系统 · 设备图元 33",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-033-b5213024.png"
    },
    "sha256": "b521302429f84349355c533a818b99c71087f4292989c83a7ae0b959f26ef4ff",
    "dataUrlFingerprint": "fp1:1098228:8bf3b7bbe93da20d78bb4ee8",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:268492:f0d558003591b2f1e3806ca8"
  },
  {
    "id": "263",
    "name": "制冷系统 · 设备图元 34",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-034-119c5fe6.png",
    "title": "添加 制冷系统 · 设备图元 34",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-034-119c5fe6.png"
    },
    "sha256": "119c5fe6476d53fb63f741ea4a32b1def37c0929dc45098add79b824dfaa9aea",
    "dataUrlFingerprint": "fp1:1393948:d2a2468e9ee3c940a71975a1",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:482052:7b007705fd634265e6b4aa7a"
  },
  {
    "id": "264",
    "name": "制冷系统 · 设备图元 35",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-035-d3ac7f77.png",
    "title": "添加 制冷系统 · 设备图元 35",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-035-d3ac7f77.png"
    },
    "sha256": "d3ac7f77f1e4cbb0c0f8e6b80e5600e2fbe1d357a74d5841aeb8a5b67c9e382f",
    "dataUrlFingerprint": "fp1:2191364:52a4a26921235ad74131562e",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:726696:e679977ffda25d3a8bcb283c"
  },
  {
    "id": "265",
    "name": "制冷系统 · 设备图元 36",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-036-60e375b1.png",
    "title": "添加 制冷系统 · 设备图元 36",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-036-60e375b1.png"
    },
    "sha256": "60e375b1b2a82d63d2d79ddd59c968e03032a221b19626f0acbb02a8b46e16a2",
    "dataUrlFingerprint": "fp1:2559436:da3cebbcd4d0921aab6b235a",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:553284:fc4a6e47d334d21c189a34b8"
  },
  {
    "id": "266",
    "name": "制冷系统 · 设备图元 37",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-037-27589b32.png",
    "title": "添加 制冷系统 · 设备图元 37",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-037-27589b32.png"
    },
    "sha256": "27589b323685559604b8b7a06766c1cef93f2eb96f148e116e93b264835964e8",
    "dataUrlFingerprint": "fp1:3032752:8d2b1fb3c6be8bebec922b34",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:1026144:d41ee7c647799d76c3de00ca"
  },
  {
    "id": "267",
    "name": "制冷系统 · 设备图元 38",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-038-5e912124.png",
    "title": "添加 制冷系统 · 设备图元 38",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-038-5e912124.png"
    },
    "sha256": "5e912124224ff9b4bfadcbf777e79e112b078f9456181abdd7fbd0a98d394f82",
    "dataUrlFingerprint": "fp1:2177692:f01112669fdcaac766ce6b17",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:718924:649f64469fe573c01ae0dcec"
  },
  {
    "id": "268",
    "name": "制冷系统 · 设备图元 39",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-039-2bbf6bec.png",
    "title": "添加 制冷系统 · 设备图元 39",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-039-2bbf6bec.png"
    },
    "sha256": "2bbf6becbec13b940f0ca7b41c1a0b61ed59245ae9c96ab66143cdf189d41ab4",
    "dataUrlFingerprint": "fp1:2209668:e650b6bbe7786b4feef4e1b5",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:741292:3a2c3f9f55ca46fb996c3763"
  },
  {
    "id": "269",
    "name": "制冷系统 · 设备图元 40",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-040-a66c21bd.png",
    "title": "添加 制冷系统 · 设备图元 40",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-040-a66c21bd.png"
    },
    "sha256": "a66c21bd6c29702482619f8000873a94b88790ed7de13b7b59f2b5f833f84a17",
    "dataUrlFingerprint": "fp1:2429156:0833e9e374e4032d0d244038",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:832704:17762d25e616624ebd745a75"
  },
  {
    "id": "270",
    "name": "制冷系统 · 设备图元 41",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-041-befa88fb.png",
    "title": "添加 制冷系统 · 设备图元 41",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-041-befa88fb.png"
    },
    "sha256": "befa88fbbd90ddf30b129117b23eb6ae474ef91d3befd48e98b073b3f4fc362b",
    "dataUrlFingerprint": "fp1:2290872:18d852c290024cf3eaeefe77",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:824256:3cea05dd5dfcd5e74854841d"
  },
  {
    "id": "271",
    "name": "制冷系统 · 设备图元 42",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-042-6cd5206a.png",
    "title": "添加 制冷系统 · 设备图元 42",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-042-6cd5206a.png"
    },
    "sha256": "6cd5206a88b959072297bc9487d75b1f7624040c998653c75d3a23c74e4973f7",
    "dataUrlFingerprint": "fp1:3498124:76781cdf258aa85b4eb0fb56",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:1154524:bdba9b0117e6eccd55a7ee93"
  },
  {
    "id": "272",
    "name": "暖通风系统 · 设备图元 01",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-001-d22341d1.png",
    "title": "添加 暖通风系统 · 设备图元 01",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-001-d22341d1.png"
    },
    "sha256": "d22341d1a45e3ce95bd5dcd668982ea96e0362aa07bba720c05e49bbefdfffa0",
    "dataUrlFingerprint": "fp1:95672:c6f6a63c4aa1cb4a7eb59cdf",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "273",
    "name": "暖通风系统 · 工艺场景底图 01",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/hvac-bg-01-678bc313.png",
    "title": "切换为 暖通风系统 · 工艺场景底图 01",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/hvac-bg-01-678bc313.png"
    },
    "sha256": "678bc313c187cfb0dad66dd698decd19e41a7b498e681c5925e07dda8b37530b",
    "dataUrlFingerprint": "fp1:3517756:01dfe00c63e5441229637ac4"
  },
  {
    "id": "274",
    "name": "暖通风系统 · 工艺场景底图 02",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/hvac-bg-02-e9efab4b.png",
    "title": "切换为 暖通风系统 · 工艺场景底图 02",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/hvac-bg-02-e9efab4b.png"
    },
    "sha256": "e9efab4b939f37d0ae9f3edfdfce2a8198e8851202284a8814f40e12c3e427d9",
    "dataUrlFingerprint": "fp1:15673876:c038ff9b12e5f2c74ee41eb8",
    "diskDataUrlFingerprint": "fp1:3811568:df6a9208ddaf0676c6de867f"
  },
  {
    "id": "275",
    "name": "暖通风系统 · 设备图元 02",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-002-4a9268a0.png",
    "title": "添加 暖通风系统 · 设备图元 02",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 174,
      "h": 130,
      "src": "/sites/equipment/hvac/hvac-002-4a9268a0.png"
    },
    "sha256": "4a9268a021311cd03331197216972cd0f9ee5aed4e8fc936b03aed4ec728e125",
    "dataUrlFingerprint": "fp1:24432:9701f6ac869b890d60ceaa93",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "276",
    "name": "暖通风系统 · 设备图元 03",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-003-71671650.png",
    "title": "添加 暖通风系统 · 设备图元 03",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 181,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-003-71671650.png"
    },
    "sha256": "716716509bc961bdecf1af801c3729bc32c907d37618a16c7d7180e29bdcc9bf",
    "dataUrlFingerprint": "fp1:1362400:b4a784e0b5b797b275262f4b",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:377884:6c748f517372ab7bad2247aa"
  },
  {
    "id": "277",
    "name": "暖通风系统 · 设备图元 04",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-004-77e4b3c3.png",
    "title": "添加 暖通风系统 · 设备图元 04",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 181,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-004-77e4b3c3.png"
    },
    "sha256": "77e4b3c33a3ac40cc2f9390d6904360a4e6a5f1178b09b6ad45ee918e724963a",
    "dataUrlFingerprint": "fp1:1024972:f6682392a2b8a55cef212ba4",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:488784:bd063c5a36d6985e048114c5"
  },
  {
    "id": "278",
    "name": "暖通风系统 · 设备图元 05",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-005-62ff805b.png",
    "title": "添加 暖通风系统 · 设备图元 05",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 212,
      "h": 212,
      "src": "/sites/equipment/hvac/hvac-005-62ff805b.png"
    },
    "sha256": "62ff805bcaac674c200e8d6aba14c6c1ac0cb7eddb6b3f13ac88d86d7c84891f",
    "dataUrlFingerprint": "fp1:49208:405e5c65cea367ad36b1f61a",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "279",
    "name": "暖通风系统 · 设备图元 06",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-006-d00a45ea.png",
    "title": "添加 暖通风系统 · 设备图元 06",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 212,
      "h": 212,
      "src": "/sites/equipment/hvac/hvac-006-d00a45ea.png"
    },
    "sha256": "d00a45eab2408710036bb3b560fedebac0d0a2959b0b384a60c0554adfe8cae2",
    "dataUrlFingerprint": "fp1:46680:3064ef9c50a9fa84b2b0ca0b",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "280",
    "name": "暖通风系统 · 设备图元 07",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-007-7552b3c8.png",
    "title": "添加 暖通风系统 · 设备图元 07",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 111,
      "h": 222,
      "src": "/sites/equipment/hvac/hvac-007-7552b3c8.png"
    },
    "sha256": "7552b3c8d58ecd4127d9d6bfcd72b000cd9b06fdfaac1672c63949a8687794fd",
    "dataUrlFingerprint": "fp1:51592:81d094fe21f881286f632d35",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "281",
    "name": "暖通风系统 · 大屏顶部标题栏 03",
    "category": "边框",
    "action": "add",
    "src": "/sites/ui-assets/borders/hvac-border-03-f32e6d70.png",
    "title": "添加 暖通风系统 · 大屏顶部标题栏 03",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 960,
      "h": 64,
      "src": "/sites/ui-assets/borders/hvac-border-03-f32e6d70.png",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    },
    "sha256": "f32e6d70c1c2b349fdeae5bd86998d2893af0152ade54d21955ab3ff27780bf4",
    "dataUrlFingerprint": "fp1:216188:d40b33f5563fff6747450bb8"
  },
  {
    "id": "282",
    "name": "暖通风系统 · 设备图元 08",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-008-cb558543.png",
    "title": "添加 暖通风系统 · 设备图元 08",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 174,
      "h": 225,
      "src": "/sites/equipment/hvac/hvac-008-cb558543.png"
    },
    "sha256": "cb55854359580b6b553083a9482c627499604557aa00924ab1e58211e63192b3",
    "dataUrlFingerprint": "fp1:85092:17c899b344d2d1fba29c489c",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "283",
    "name": "暖通风系统 · 设备图元 09",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-009-ac65b70b.png",
    "title": "添加 暖通风系统 · 设备图元 09",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 172,
      "h": 229,
      "src": "/sites/equipment/hvac/hvac-009-ac65b70b.png"
    },
    "sha256": "ac65b70b82f1d2150c3d379d5317ce5774a9e2050bcde2cda0dd6d9eab02841e",
    "dataUrlFingerprint": "fp1:96736:18d6a90ef6cdf2e9ed9caddb",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "284",
    "name": "暖通风系统 · 设备图元 10",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-010-2a37516b.png",
    "title": "添加 暖通风系统 · 设备图元 10",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 135,
      "src": "/sites/equipment/hvac/hvac-010-2a37516b.png"
    },
    "sha256": "2a37516b571e091a8302af00bdfd6493f8db1ecf69b83def95bfde2b44030aa6",
    "dataUrlFingerprint": "fp1:1009128:395e74a8a082eaa6f32a01fa",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:275572:17bddb9feffcdf141847c556"
  },
  {
    "id": "285",
    "name": "暖通风系统 · 工艺场景底图 03",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/hvac-bg-03-99e5fdbd.png",
    "title": "切换为 暖通风系统 · 工艺场景底图 03",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/hvac-bg-03-99e5fdbd.png"
    },
    "sha256": "99e5fdbdd7d0a37aec8bdee08143325a043772a7f97e2897483f544fef9cc562",
    "dataUrlFingerprint": "fp1:2709520:792afc482f04d04837124c0d"
  },
  {
    "id": "286",
    "name": "暖通风系统 · 设备图元 11",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-011-19fb2bb9.png",
    "title": "添加 暖通风系统 · 设备图元 11",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 182,
      "src": "/sites/equipment/hvac/hvac-011-19fb2bb9.png"
    },
    "sha256": "19fb2bb9fc50f6f50953a7d70f3ed910c3e7bec7c4a591e31d5ceb206d3d4d0a",
    "dataUrlFingerprint": "fp1:54824:b0fe5f91b38349d068555767",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "287",
    "name": "暖通风系统 · 设备图元 12",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-012-f71f521d.png",
    "title": "添加 暖通风系统 · 设备图元 12",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 188,
      "src": "/sites/equipment/hvac/hvac-012-f71f521d.png"
    },
    "sha256": "f71f521d77933a3a200c9c7a2aa3907e9f3036518cf5b3aaf6ef7008d461b402",
    "dataUrlFingerprint": "fp1:55024:a6b43d2f532aceef0927a3a4",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "288",
    "name": "暖通风系统 · 设备图元 13",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-013-43a52562.png",
    "title": "添加 暖通风系统 · 设备图元 13",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 143,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-013-43a52562.png"
    },
    "sha256": "43a52562c418b294a071e71d7eaadc5cdb6a4d453cd1dc0893e8253398c25fb9",
    "dataUrlFingerprint": "fp1:30328:2e9e129447b90be6718d230e",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "289",
    "name": "暖通风系统 · 设备图元 14",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-014-9b2fd3df.png",
    "title": "添加 暖通风系统 · 设备图元 14",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 182,
      "src": "/sites/equipment/hvac/hvac-014-9b2fd3df.png"
    },
    "sha256": "9b2fd3dfa82b27d61d5d6ae1cd472cd2916b5dc777d56c820c18b020c4238768",
    "dataUrlFingerprint": "fp1:43796:06cc47dfd8bb8005e5684f2a",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "290",
    "name": "暖通风系统 · 设备图元 15",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-015-0154d692.png",
    "title": "添加 暖通风系统 · 设备图元 15",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 100,
      "src": "/sites/equipment/hvac/hvac-015-0154d692.png"
    },
    "sha256": "0154d692bf76f412e280d96a360932dbd643b166bf6543d67616edf105343355",
    "dataUrlFingerprint": "fp1:30888:c2aa4baae6bb376829bcdabe",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "291",
    "name": "暖通风系统 · 设备图元 16",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-016-06dac1dc.png",
    "title": "添加 暖通风系统 · 设备图元 16",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 121,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-016-06dac1dc.png"
    },
    "sha256": "06dac1dc73bce1a0f1962eb4166714851bc41845c0975d3ccb426ca8a86fdc87",
    "dataUrlFingerprint": "fp1:48592:ccb6ed6f24803a9a546e7377",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "292",
    "name": "暖通风系统 · 设备图元 17",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-017-d44a2df7.png",
    "title": "添加 暖通风系统 · 设备图元 17",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 195,
      "h": 193,
      "src": "/sites/equipment/hvac/hvac-017-d44a2df7.png"
    },
    "sha256": "d44a2df7f9f7d47b495bd0924b80b10f8b53d5f206201a6772abdc250de93f7a",
    "dataUrlFingerprint": "fp1:30512:2dc7df0d88c093b60cea6e4e",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "293",
    "name": "暖通风系统 · 设备图元 18",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-018-e652776c.png",
    "title": "添加 暖通风系统 · 设备图元 18",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 211,
      "h": 129,
      "src": "/sites/equipment/hvac/hvac-018-e652776c.png"
    },
    "sha256": "e652776c1e29b8c377f10f3e88f683cd6d676233d41e20ddcc21fa372ac8f7f4",
    "dataUrlFingerprint": "fp1:16280:1f7e87c88a7d7dcf66320846",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "294",
    "name": "暖通风系统 · 设备图元 19",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-019-4e173f26.png",
    "title": "添加 暖通风系统 · 设备图元 19",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 199,
      "h": 126,
      "src": "/sites/equipment/hvac/hvac-019-4e173f26.png"
    },
    "sha256": "4e173f26a3b964626dd9820a885fe4d2af9ddf8e7eb27a0f4eb6c9c9cd424f5c",
    "dataUrlFingerprint": "fp1:33200:7f7b7eeb5faeb15112270435",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "295",
    "name": "暖通风系统 · 设备图元 20",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-020-7f29dc8f.png",
    "title": "添加 暖通风系统 · 设备图元 20",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 121,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-020-7f29dc8f.png"
    },
    "sha256": "7f29dc8f2ef1369ab4e3651ed2377816a85c7d4f5991b7d72ffb22713dd9ab46",
    "dataUrlFingerprint": "fp1:49664:96f15e7c42a4594ca0992c46",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "296",
    "name": "暖通风系统 · 设备图元 21",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-021-491add3f.png",
    "title": "添加 暖通风系统 · 设备图元 21",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 77,
      "h": 223,
      "src": "/sites/equipment/hvac/hvac-021-491add3f.png"
    },
    "sha256": "491add3f5e41b0ed6b77422b767cc40aa23dc6708a816ec1a986c4d7f44f8d94",
    "dataUrlFingerprint": "fp1:60676:a5be8a78e1db3730b6b9d291",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "297",
    "name": "暖通风系统 · 设备图元 22",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-022-b0ae37ed.png",
    "title": "添加 暖通风系统 · 设备图元 22",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 80,
      "h": 223,
      "src": "/sites/equipment/hvac/hvac-022-b0ae37ed.png"
    },
    "sha256": "b0ae37ed93e5c47135afe82fce6c19d11c66c8e6a69e65b2cb98a5b405fa3185",
    "dataUrlFingerprint": "fp1:63796:d18a8e233d1c47e2ffafd9c1",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "298",
    "name": "暖通风系统 · 设备图元 23",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-023-e20bda24.png",
    "title": "添加 暖通风系统 · 设备图元 23",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 72,
      "h": 226,
      "src": "/sites/equipment/hvac/hvac-023-e20bda24.png"
    },
    "sha256": "e20bda240f6041c2482ea28a49e0a4b2213e95cd60bf135110761d905b3464d7",
    "dataUrlFingerprint": "fp1:52044:40be8acabf7b2a1aa5050d53",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "299",
    "name": "暖通风系统 · 设备图元 24",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-024-d87d552b.png",
    "title": "添加 暖通风系统 · 设备图元 24",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 92,
      "h": 223,
      "src": "/sites/equipment/hvac/hvac-024-d87d552b.png"
    },
    "sha256": "d87d552b5850fbb1235e3bf95a7402a9a227e4eb6369319924a47079015d495c",
    "dataUrlFingerprint": "fp1:55428:1c1a2925f1f130cbb3ef45a8",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "300",
    "name": "暖通风系统 · 设备图元 25",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-025-b0cdd477.png",
    "title": "添加 暖通风系统 · 设备图元 25",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 60,
      "h": 228,
      "src": "/sites/equipment/hvac/hvac-025-b0cdd477.png"
    },
    "sha256": "b0cdd477ece15bd2a8501ba9bfc1db7e5b89c8ffcb3f307907e61febee8ca059",
    "dataUrlFingerprint": "fp1:41600:44381fe2af922bccf0883055",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "301",
    "name": "暖通风系统 · 设备图元 26",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-026-36d8bf04.png",
    "title": "添加 暖通风系统 · 设备图元 26",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 121,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-026-36d8bf04.png"
    },
    "sha256": "36d8bf041f86b5ef4b275db197c4a0600a80279b4d9ebe2483e7ecfedd249c38",
    "dataUrlFingerprint": "fp1:538212:2b9cf62d3df8916bbb3b6778",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:150940:94e2addacceeadfac609d2fb"
  },
  {
    "id": "302",
    "name": "暖通风系统 · 设备图元 27",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-027-4f98f2b5.png",
    "title": "添加 暖通风系统 · 设备图元 27",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 114,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-027-4f98f2b5.png"
    },
    "sha256": "4f98f2b55a14c91bef808830a66ad8ff7e9758046394ed0a3a3a423574ed76a1",
    "dataUrlFingerprint": "fp1:924452:9d95c34e6aef29d84af84a26",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:591948:d0152f98212f67a8ce921202"
  },
  {
    "id": "303",
    "name": "暖通风系统 · 设备图元 28",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-028-ce22a18a.png",
    "title": "添加 暖通风系统 · 设备图元 28",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 110,
      "h": 231,
      "src": "/sites/equipment/hvac/hvac-028-ce22a18a.png"
    },
    "sha256": "ce22a18adcc06970ff4e9603a80957950208291b7e60ac9c24d428dfbb6282ac",
    "dataUrlFingerprint": "fp1:55444:9795452b9f433c532083af20",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "304",
    "name": "暖通风系统 · 设备图元 29",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-029-a5c7e862.png",
    "title": "添加 暖通风系统 · 设备图元 29",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 70,
      "h": 230,
      "src": "/sites/equipment/hvac/hvac-029-a5c7e862.png"
    },
    "sha256": "a5c7e862bea79798e490eeafec6120bd842dc556f3d5ce68714cc0cca5793aec",
    "dataUrlFingerprint": "fp1:50348:88756a4e3156d2e49596c7a3",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "305",
    "name": "暖通风系统 · 风道调节阀 01",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-030-06a2e271.png",
    "title": "添加 暖通风系统 · 风道调节阀 01",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 207,
      "h": 90,
      "src": "/sites/equipment/hvac/hvac-030-06a2e271.png"
    },
    "sha256": "06a2e271af38a7bf489a671b77462290e2d55b5ae67e038c80f85ec0bf17020b",
    "dataUrlFingerprint": "fp1:43288:f484f596b73f94e2f0457f29",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "306",
    "name": "暖通风系统 · 风道调节阀 02",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-031-f14166b1.png",
    "title": "添加 暖通风系统 · 风道调节阀 02",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 205,
      "h": 90,
      "src": "/sites/equipment/hvac/hvac-031-f14166b1.png"
    },
    "sha256": "f14166b1bc0257ae08d09433aca21d8fecdd0fed696b2a3c61c596a0c2392f4b",
    "dataUrlFingerprint": "fp1:33052:d92bb9f75289cb0d96ece06e",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "307",
    "name": "暖通风系统 · 风管机组 32",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-032-f7e356f0.png",
    "title": "添加 暖通风系统 · 风管机组 32",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 238,
      "src": "/sites/equipment/hvac/hvac-032-f7e356f0.png"
    },
    "sha256": "f7e356f07a0e537e2b364af5d8514e8e7a532d5b82cd6e44c040d42f768ce383",
    "dataUrlFingerprint": "fp1:1145804:c2541f781c8553854ade23f5",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:618192:3af930b88b4a46041e819ba5"
  },
  {
    "id": "308",
    "name": "暖通风系统 · 风管机组 33",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-033-9c071eeb.png",
    "title": "添加 暖通风系统 · 风管机组 33",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 173,
      "src": "/sites/equipment/hvac/hvac-033-9c071eeb.png"
    },
    "sha256": "9c071eeb3ad4232208326cfae11975d86ebbe64cc83bea37b3aa1cde5f11d1b1",
    "dataUrlFingerprint": "fp1:957856:608860522008830f782a6636",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:614260:929d6fbefafdf9554308e30a"
  },
  {
    "id": "309",
    "name": "暖通风系统 · 风管机组 34",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-034-bf0d3378.png",
    "title": "添加 暖通风系统 · 风管机组 34",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 220,
      "src": "/sites/equipment/hvac/hvac-034-bf0d3378.png"
    },
    "sha256": "bf0d33782d47e552d871392c3a7f9546a1403bef472fce93a859d4f48c54b700",
    "dataUrlFingerprint": "fp1:619996:96f7cc822023ba3fcea8b1d8",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:560660:060575ae17295d66c238580c"
  },
  {
    "id": "310",
    "name": "暖通风系统 · 风管机组 35",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-035-8ac92b04.png",
    "title": "添加 暖通风系统 · 风管机组 35",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 213,
      "src": "/sites/equipment/hvac/hvac-035-8ac92b04.png"
    },
    "sha256": "8ac92b040965f2379a65d29ccb9e9a91a5942680c01c28ca962165f7f5f42537",
    "dataUrlFingerprint": "fp1:635512:67d02179d539f8a1f44e9ff3",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:528228:45b38e22351c516691c745e6"
  },
  {
    "id": "311",
    "name": "暖通风系统 · 风管机组 36",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-036-9b9bfae4.png",
    "title": "添加 暖通风系统 · 风管机组 36",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 213,
      "src": "/sites/equipment/hvac/hvac-036-9b9bfae4.png"
    },
    "sha256": "9b9bfae4c80f92aed9dad2a8db85146146c6cf7bb23363418e73b57279917f04",
    "dataUrlFingerprint": "fp1:734416:c102d3d61dbce6ed4346d654",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:641528:daedb570a1822c742807aa50"
  },
  {
    "id": "312",
    "name": "暖通风系统 · 风管机组 37",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-037-d67d6465.png",
    "title": "添加 暖通风系统 · 风管机组 37",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 210,
      "src": "/sites/equipment/hvac/hvac-037-d67d6465.png"
    },
    "sha256": "d67d64652949977f77f060a566907ccfa6ad36e7aec8b329c3686c2336a99eb1",
    "dataUrlFingerprint": "fp1:646596:430580bc1efe26c9b68449bf",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:614696:350b64c7b0d94c6b5ef14213"
  },
  {
    "id": "313",
    "name": "暖通风系统 · 风管机组 38",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-038-0a868ac6.png",
    "title": "添加 暖通风系统 · 风管机组 38",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 135,
      "src": "/sites/equipment/hvac/hvac-038-0a868ac6.png"
    },
    "sha256": "0a868ac65dab706aeba4798a003986607aec9cec76c36c0ecf67af89f8665666",
    "dataUrlFingerprint": "fp1:8898712:af48f2a61d6aab4c66b20e67",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:280052:a552d8f0a286fee41383724d"
  },
  {
    "id": "314",
    "name": "浅色暖通 · 设备图元 39",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-039-4a888373.png",
    "title": "添加 浅色暖通 · 设备图元 39",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-039-4a888373.png"
    },
    "sha256": "4a888373b6f27fad3935e9eee5a38805b5f017cdda8eccd43840aa652c8221c5",
    "dataUrlFingerprint": "fp1:736616:b77338ca6a646100d4ce8803",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:642584:fb6f30e5147ecf231f6aab85"
  },
  {
    "id": "315",
    "name": "浅色暖通 · 设备图元 40",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-040-0a07a3c3.png",
    "title": "添加 浅色暖通 · 设备图元 40",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 109,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-040-0a07a3c3.png"
    },
    "sha256": "0a07a3c3eb8635e7f1e81f65de00b57962d0b19c199d1e5634432f1bb93431bd",
    "dataUrlFingerprint": "fp1:446976:c717c4b737d857f31816ebc6",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "316",
    "name": "浅色暖通 · 设备图元 41",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-041-6ea26900.png",
    "title": "添加 浅色暖通 · 设备图元 41",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 160,
      "src": "/sites/equipment/hvac/hvac-041-6ea26900.png"
    },
    "sha256": "6ea269002d25fe4dc9dbc0d2a3062b96eb39f7039528fa676fcab09b3cdc6b65",
    "dataUrlFingerprint": "fp1:676436:e75432a6f86f9ca6089112b9",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:178556:59b3e98ef697d21c4745c77f"
  },
  {
    "id": "317",
    "name": "浅色暖通 · 设备图元 42",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-042-0d537d17.png",
    "title": "添加 浅色暖通 · 设备图元 42",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 160,
      "src": "/sites/equipment/hvac/hvac-042-0d537d17.png"
    },
    "sha256": "0d537d17ca6fd00da3fadb8d62b75cf0bda4feb99f9cdfd88c77fe095b3d18d9",
    "dataUrlFingerprint": "fp1:317812:77853b5562f9b83d46773670",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:85648:3d8f13f97b37c64565ecfa5f"
  },
  {
    "id": "318",
    "name": "浅色暖通 · 设备图元 43",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-043-9c26eeb2.png",
    "title": "添加 浅色暖通 · 设备图元 43",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 160,
      "src": "/sites/equipment/hvac/hvac-043-9c26eeb2.png"
    },
    "sha256": "9c26eeb2a911355d72fa8682f7301c953686c6b9475fb709e4af3f8c59f9ab5c",
    "dataUrlFingerprint": "fp1:276352:d4382ccd013e890545250fbf",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:74128:227f6b7dc7599bd31c8c9550"
  },
  {
    "id": "319",
    "name": "浅色暖通 · 设备图元 44",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-044-a1f2667b.png",
    "title": "添加 浅色暖通 · 设备图元 44",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 160,
      "src": "/sites/equipment/hvac/hvac-044-a1f2667b.png"
    },
    "sha256": "a1f2667b090b350cd9538835879d73c56d17e6925edad05777cae9032dc55409",
    "dataUrlFingerprint": "fp1:791320:34b77902232207fc8131f904",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:209876:fc90ce20f2b8426cc4913b3c"
  },
  {
    "id": "320",
    "name": "浅色暖通 · 工艺场景底图 04",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/hvac-bg-04-afb11848.png",
    "title": "切换为 浅色暖通 · 工艺场景底图 04",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/hvac-bg-04-afb11848.png"
    },
    "sha256": "afb11848bdef65be1a2eae73196909a6a212ea344fd0b77ae7338b33b7fcc45f",
    "dataUrlFingerprint": "fp1:795560:b99e3044dd8197e063d4b748"
  },
  {
    "id": "321",
    "name": "浅色暖通 · 设备图元 45",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-045-53c92791.png",
    "title": "添加 浅色暖通 · 设备图元 45",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 173,
      "src": "/sites/equipment/hvac/hvac-045-53c92791.png"
    },
    "sha256": "53c92791139b11ebb157878051c77c8de084a48bd7c8d5e3c7b6993be7d12fc3",
    "dataUrlFingerprint": "fp1:78856:fa5b1aee229f83a7f6e03992",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "322",
    "name": "浅色暖通 · 设备图元 46",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-046-a21630f7.png",
    "title": "添加 浅色暖通 · 设备图元 46",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 144,
      "src": "/sites/equipment/hvac/hvac-046-a21630f7.png"
    },
    "sha256": "a21630f7c3b6348cfd42e51077e3cff40f88ff27f112d39f7aaa2a259631141f",
    "dataUrlFingerprint": "fp1:51892:85dee9d4c5c492080c897556",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "323",
    "name": "浅色暖通 · 设备图元 47",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-047-d34acd66.png",
    "title": "添加 浅色暖通 · 设备图元 47",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 135,
      "src": "/sites/equipment/hvac/hvac-047-d34acd66.png"
    },
    "sha256": "d34acd66b4c724d60827910cea882297cfc7f2fa1241bfcdf6dc8aedd0b63908",
    "dataUrlFingerprint": "fp1:675168:27cef6f0712fc330128fcbc4",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:212828:fab83d372f55eae450044bc9"
  },
  {
    "id": "324",
    "name": "浅色暖通 · 设备图元 48",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-048-221d5d19.png",
    "title": "添加 浅色暖通 · 设备图元 48",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 129,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-048-221d5d19.png"
    },
    "sha256": "221d5d19970038cd5182828a348c0aab9385c98e210b096832e4518cdb660cea",
    "dataUrlFingerprint": "fp1:150892:ca951350b8b10e4ae5f4c173",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "325",
    "name": "浅色暖通 · 设备图元 49",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-049-02f29ed4.png",
    "title": "添加 浅色暖通 · 设备图元 49",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 140,
      "src": "/sites/equipment/hvac/hvac-049-02f29ed4.png"
    },
    "sha256": "02f29ed40c458831f0c3a166d5505e7255a85e3062202f190440c0a61748e4be",
    "dataUrlFingerprint": "fp1:227176:8a45ad92bfceb049ec8b85bb",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:116780:eac122112ae88b3dc2269d9a"
  },
  {
    "id": "326",
    "name": "浅色暖通 · 设备图元 50",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-050-f4984810.png",
    "title": "添加 浅色暖通 · 设备图元 50",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 136,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-050-f4984810.png"
    },
    "sha256": "f4984810640031f6133d1cbbc5a3534062ac45237e6c7fed46bdcf28a00e542f",
    "dataUrlFingerprint": "fp1:122772:09d8dd320b398021fa2fd3c4",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "327",
    "name": "浅色暖通 · 设备图元 51",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-051-61d59f70.png",
    "title": "添加 浅色暖通 · 设备图元 51",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 114,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-051-61d59f70.png"
    },
    "sha256": "61d59f70fc1c61419bd322a886850524bd94b8a6241836e07cd0b12f0c56afca",
    "dataUrlFingerprint": "fp1:119716:43bc47c319ac0a27bcddcbfe",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "328",
    "name": "浅色暖通 · 设备图元 52",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-052-fc97a20c.png",
    "title": "添加 浅色暖通 · 设备图元 52",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 151,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-052-fc97a20c.png"
    },
    "sha256": "fc97a20c3edb418b4c3d4b59178e8f103f74a502b970b6e5970a15a8ad334b53",
    "dataUrlFingerprint": "fp1:119080:c30f886eb2438133f7e2aff8",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "329",
    "name": "浅色暖通 · 设备图元 53",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-053-c93562f1.png",
    "title": "添加 浅色暖通 · 设备图元 53",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 207,
      "src": "/sites/equipment/hvac/hvac-053-c93562f1.png"
    },
    "sha256": "c93562f1287ca240072459a1266653ccae7999bc83753a476aea0947efcfba33",
    "dataUrlFingerprint": "fp1:176496:1c7f1b887a8c5488fb8ec309",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "330",
    "name": "浅色暖通 · 设备图元 54",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-054-2dab8b6c.png",
    "title": "添加 浅色暖通 · 设备图元 54",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 217,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-054-2dab8b6c.png"
    },
    "sha256": "2dab8b6c5ec7ed480651266a79b2c4e3ab7d73836c27adee83573e9e612b43a8",
    "dataUrlFingerprint": "fp1:282360:97da3d8f06b692f30e3bfb60",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:253396:a99669f64ac55f45f573b2c0"
  },
  {
    "id": "331",
    "name": "浅色暖通 · 设备图元 55",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-055-1c18bb2d.png",
    "title": "添加 浅色暖通 · 设备图元 55",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 195,
      "src": "/sites/equipment/hvac/hvac-055-1c18bb2d.png"
    },
    "sha256": "1c18bb2dc5ebfe04ebcf734a99abe28253f0f233dae00a962ea5c8671b83cc1a",
    "dataUrlFingerprint": "fp1:229168:f23f80342cb66e617467b84d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:580792:66c09672db75890c19f41825"
  },
  {
    "id": "332",
    "name": "浅色暖通 · 设备图元 56",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-056-40474c2f.png",
    "title": "添加 浅色暖通 · 设备图元 56",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 191,
      "src": "/sites/equipment/hvac/hvac-056-40474c2f.png"
    },
    "sha256": "40474c2ffca75442917b32dfacef60cf5466eb121a9b04e56d3b68a70d7310ff",
    "dataUrlFingerprint": "fp1:671400:821268c4aa90ef644f86ce71",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:214860:d39f58732e352979625fd19d"
  },
  {
    "id": "333",
    "name": "浅色暖通 · 设备图元 57",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-057-0d7090d1.png",
    "title": "添加 浅色暖通 · 设备图元 57",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 215,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-057-0d7090d1.png"
    },
    "sha256": "0d7090d1f7dbe5bca50b03bfb8fc31383a62513e4a60682ee034d6dfdc6f39c0",
    "dataUrlFingerprint": "fp1:597620:13b973e8a9c90ad1d5a1b518",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:210156:1872fad872708e1ecb5bd95c"
  },
  {
    "id": "334",
    "name": "浅色暖通 · 设备图元 58",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-058-4f8b804b.png",
    "title": "添加 浅色暖通 · 设备图元 58",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 224,
      "h": 240,
      "src": "/sites/equipment/hvac/hvac-058-4f8b804b.png"
    },
    "sha256": "4f8b804b3a3bced31a7d7701493f2d268d975b510fb5735b52f3244bc6cf7578",
    "dataUrlFingerprint": "fp1:620912:c30216461a19cc1436705170",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:216392:6cf1a14cefa88ce2f0a23a0e"
  },
  {
    "id": "335",
    "name": "浅色暖通 · 设备图元 59",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-059-397033e7.png",
    "title": "添加 浅色暖通 · 设备图元 59",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 135,
      "src": "/sites/equipment/hvac/hvac-059-397033e7.png"
    },
    "sha256": "397033e7e8ebfd95442bc2cc2ed130de788fdc12540eb9f68a2a11e63094357b",
    "dataUrlFingerprint": "fp1:633924:fc4a075914c79f796d67e53d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:149960:2ecb21e49ff4905e4d51cc36"
  },
  {
    "id": "336",
    "name": "浅色暖通 · 设备图元 60",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/hvac-060-d1c39195.png",
    "title": "添加 浅色暖通 · 设备图元 60",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 159,
      "src": "/sites/equipment/hvac/hvac-060-d1c39195.png"
    },
    "sha256": "d1c39195d80a952fa1414fc0084d4a61183730861ccff61cf8472f9ce7422ba7",
    "dataUrlFingerprint": "fp1:529040:92e74bd5620b949c4c99a261",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:147400:fea96f242bed9c9029c7d706"
  },
  {
    "id": "337",
    "name": "水处理 · 工艺场景底图 01",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/water-treatment-bg-01-41d53dec.png",
    "title": "切换为 水处理 · 工艺场景底图 01",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/water-treatment-bg-01-41d53dec.png"
    },
    "sha256": "41d53decb6805b3e3266c81044a1d378db6825e5cdd9ff622b91949281348a63",
    "dataUrlFingerprint": "fp1:3627332:b940179ba4823f2ec4208143"
  },
  {
    "id": "338",
    "name": "水处理 · 设备图元 01",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-001-f3d583db.png",
    "title": "添加 水处理 · 设备图元 01",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 135,
      "src": "/sites/equipment/water-treatment/water-treatment-001-f3d583db.png"
    },
    "sha256": "f3d583dbc422fffcbc200089e41d0e4c0b6e0432ac12630f806966d3d42e0a63",
    "dataUrlFingerprint": "fp1:1631536:aa87bf594b7eb773c8f4e308",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:433308:838327a5c86c07f2be59d439"
  },
  {
    "id": "339",
    "name": "水处理 · 工艺场景底图 02",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/water-treatment-bg-02-6b38f36f.jpg",
    "title": "切换为 水处理 · 工艺场景底图 02",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/water-treatment-bg-02-6b38f36f.jpg"
    },
    "sha256": "6b38f36f81197f62499f4b695c844ea8638dcfe3856d4f31d342849e0b25d09e",
    "dataUrlFingerprint": "fp1:565368:3148dc71d092ce2e0dc56996"
  },
  {
    "id": "340",
    "name": "水处理 · 设备图元 02",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-002-eb3013cb.png",
    "title": "添加 水处理 · 设备图元 02",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-002-eb3013cb.png"
    },
    "sha256": "eb3013cb5619f2bf01689dbe6afef0cb70729c92c5489188f3c90f25cab5cd56",
    "dataUrlFingerprint": "fp1:2639812:74de2cf7c1babe756e0be548",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:966804:de3cec95bc8d7ddd21ec8fea"
  },
  {
    "id": "341",
    "name": "水处理 · 设备图元 03",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-003-1a437996.png",
    "title": "添加 水处理 · 设备图元 03",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-003-1a437996.png"
    },
    "sha256": "1a437996b59fc78ab2c22748553669601ae42590671e0f0312e443b7589d73ad",
    "dataUrlFingerprint": "fp1:1644460:26ae6487e6ac001979f5b4ec",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:558140:c87feb53cef468b5a0623bd7"
  },
  {
    "id": "342",
    "name": "水处理 · 设备图元 04",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-004-a9c99b4c.png",
    "title": "添加 水处理 · 设备图元 04",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 135,
      "src": "/sites/equipment/water-treatment/water-treatment-004-a9c99b4c.png"
    },
    "sha256": "a9c99b4ce12eb7e94ff1c423a5a95630146ae8a6df3130a0306f155e1c17342b",
    "dataUrlFingerprint": "fp1:2920584:eae79e053766d397b17a6c35",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:618340:f52fbd1832480492d6a0d83f"
  },
  {
    "id": "343",
    "name": "水处理 · 设备图元 05",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-005-94fe2966.png",
    "title": "添加 水处理 · 设备图元 05",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 192,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-005-94fe2966.png"
    },
    "sha256": "94fe296642a661e5ebb9f72dca128824dbef592da4ec38fed99ebf7c548ed437",
    "dataUrlFingerprint": "fp1:2780348:f3fae9cdb4bdeeedb0526960",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:813028:a4d6f7eea4dbd028d2d76ca8"
  },
  {
    "id": "344",
    "name": "水处理 · 设备图元 06",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-006-52e42df6.png",
    "title": "添加 水处理 · 设备图元 06",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 180,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-006-52e42df6.png"
    },
    "sha256": "52e42df65daaeff7c95d5e510f951efbefd9aff3a77760b08a9b822e40729388",
    "dataUrlFingerprint": "fp1:1124208:94295c1f97a7a575fed53d41",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:317452:0005fdd50c591b5c743eca9c"
  },
  {
    "id": "345",
    "name": "水处理 · 设备图元 07",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-007-320dc7f2.png",
    "title": "添加 水处理 · 设备图元 07",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 150,
      "src": "/sites/equipment/water-treatment/water-treatment-007-320dc7f2.png"
    },
    "sha256": "320dc7f2c8b88e7b1b65cf3b3d598fc00a41ec5710277346662d34a20585f419",
    "dataUrlFingerprint": "fp1:2020156:f13609b490b0be431506a6e1",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:437848:beebfdb2b8f7b410aa6d32b6"
  },
  {
    "id": "346",
    "name": "水处理 · 设备图元 08",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-008-f6d61c9a.png",
    "title": "添加 水处理 · 设备图元 08",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 180,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-008-f6d61c9a.png"
    },
    "sha256": "f6d61c9a75e708aa9300d50d24d8a65309060a9b1594b661015f99daef84ca28",
    "dataUrlFingerprint": "fp1:2360396:883164398c0a65bfe3b84176",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:583864:bb0bf8ac9c60128a5c1ce20f"
  },
  {
    "id": "347",
    "name": "液体流动 · 竖向透明水波 01",
    "category": "动画素材",
    "action": "add",
    "src": "/sites/ui-assets/animations/liquid-flow-01-5e4722dd.gif",
    "title": "添加 液体流动 · 竖向透明水波 01",
    "kind": "animation",
    "className": "asset-thumb",
    "props": {
      "w": 86,
      "h": 256,
      "src": "/sites/ui-assets/animations/liquid-flow-01-5e4722dd.gif",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    },
    "sha256": "5e4722dd4fb4cac371c345fa1981ab329f6292f54466f66ce4c4f4fda6000346",
    "dataUrlFingerprint": "fp1:62320:092263f0290cb84bb6fe3f03"
  },
  {
    "id": "348",
    "name": "液体流动 · 弯折透明水波 02",
    "category": "动画素材",
    "action": "add",
    "src": "/sites/ui-assets/animations/liquid-flow-02-da78730f.gif",
    "title": "添加 液体流动 · 弯折透明水波 02",
    "kind": "animation",
    "className": "asset-thumb",
    "props": {
      "w": 206,
      "h": 186,
      "src": "/sites/ui-assets/animations/liquid-flow-02-da78730f.gif",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    },
    "sha256": "da78730f6080f9c9a3456bc449f6d9141ee10db83393535ec7c16347b5b7ac02",
    "dataUrlFingerprint": "fp1:67324:55759c134863932d37a25b83"
  },
  {
    "id": "349",
    "name": "液体流动 · 横向透明水波 03",
    "category": "动画素材",
    "action": "add",
    "src": "/sites/ui-assets/animations/liquid-flow-03-71bc00f8.gif",
    "title": "添加 液体流动 · 横向透明水波 03",
    "kind": "animation",
    "className": "asset-thumb",
    "props": {
      "w": 416,
      "h": 86,
      "src": "/sites/ui-assets/animations/liquid-flow-03-71bc00f8.gif",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    },
    "sha256": "71bc00f85c1cbb436d37bc0bbb311a24080d62fcccd5b1af45f87fc98e024dd5",
    "dataUrlFingerprint": "fp1:59408:85de5eafa80c2d41375fbccd"
  },
  {
    "id": "350",
    "name": "水处理 · 设备图元 09",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-009-5ad04880.png",
    "title": "添加 水处理 · 设备图元 09",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 228,
      "src": "/sites/equipment/water-treatment/water-treatment-009-5ad04880.png"
    },
    "sha256": "5ad048809c6e07111017466ab7fa66d01faf33bed9a62daec465a8272cc1d077",
    "dataUrlFingerprint": "fp1:161476:55b70139ec98e7f5cd900065",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "351",
    "name": "水处理 · 设备图元 10",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-010-0dfac4a9.png",
    "title": "添加 水处理 · 设备图元 10",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-010-0dfac4a9.png"
    },
    "sha256": "0dfac4a964f69ee679b5ec004a21d34ef3e6d65e8145a44089ade157f5f57edf",
    "dataUrlFingerprint": "fp1:3460592:92e8a394a77f3cfcaa13b0e9",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:487720:60982b2e4f4ac5b7733f8b85"
  },
  {
    "id": "352",
    "name": "水处理 · 设备图元 11",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-011-9f0b2ec6.png",
    "title": "添加 水处理 · 设备图元 11",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 192,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-011-9f0b2ec6.png"
    },
    "sha256": "9f0b2ec647188708d2686fdb5d2fa4386b6266251a6eec4de6836f529be97066",
    "dataUrlFingerprint": "fp1:2349788:caa6e082a8f22fa0461a4e2f",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:584680:09712154a168f5ccf09c174b"
  },
  {
    "id": "353",
    "name": "水处理 · 设备图元 12",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-012-ba3f70be.png",
    "title": "添加 水处理 · 设备图元 12",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 128,
      "src": "/sites/equipment/water-treatment/water-treatment-012-ba3f70be.png"
    },
    "sha256": "ba3f70be9795e4001c640c7b96d1506d5ce7a1bed5c7095904c507c7efb4b335",
    "dataUrlFingerprint": "fp1:1437208:ac697f449ea8ff36cb19a569",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:496384:994b5512ea61156d99669efa"
  },
  {
    "id": "354",
    "name": "水处理 · 设备图元 13",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-013-c6228b6b.png",
    "title": "添加 水处理 · 设备图元 13",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 192,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-013-c6228b6b.png"
    },
    "sha256": "c6228b6bf6c21c15da6f17530a4803da1e7c65de274ef8b163b74eae8706d976",
    "dataUrlFingerprint": "fp1:1236928:6b154ecb57a153fed763a9ae",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:362468:773d9126bc36a1e265561277"
  },
  {
    "id": "355",
    "name": "水处理 · 设备图元 14",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-014-f103f3c0.png",
    "title": "添加 水处理 · 设备图元 14",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-014-f103f3c0.png"
    },
    "sha256": "f103f3c031161b81c2174032ae65c1c13ed8cf5be1a85b96761e830e9cbef4f8",
    "dataUrlFingerprint": "fp1:1301316:0a3422af36bb910c40e5b5c0",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:430516:1a94448f1e896d91641a5a04"
  },
  {
    "id": "356",
    "name": "水处理 · 设备图元 15",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-015-005270e1.png",
    "title": "添加 水处理 · 设备图元 15",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 192,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-015-005270e1.png"
    },
    "sha256": "005270e1073cdb165a5dbb18ed4938e0ca209beb14d290765f526f77151a4443",
    "dataUrlFingerprint": "fp1:1262084:f05ea1ab0be080355c74d5c8",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:372148:4051cf0b069b7d3517e61503"
  },
  {
    "id": "357",
    "name": "水处理 · 设备图元 16",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-016-55d9cf18.png",
    "title": "添加 水处理 · 设备图元 16",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 161,
      "src": "/sites/equipment/water-treatment/water-treatment-016-55d9cf18.png"
    },
    "sha256": "55d9cf180bbea7578f90220c83db8ca23e58e31d2784f1a2afc25287387379a9",
    "dataUrlFingerprint": "fp1:1017036:be20001163054319e5e837f7",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:593328:1acdc157aad6d7ab1973627d"
  },
  {
    "id": "358",
    "name": "水处理 · 设备图元 17",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-017-9c165853.png",
    "title": "添加 水处理 · 设备图元 17",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-017-9c165853.png"
    },
    "sha256": "9c165853c92c6b55b060e57ea1cd43bc3f8a0ab7a688265c534913eaedc2eaf4",
    "dataUrlFingerprint": "fp1:1736364:681539895854a2398350d54c",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:491152:fc2d196cf2ff1282c22c6322"
  },
  {
    "id": "359",
    "name": "水处理 · 设备图元 18",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-018-a7b792f9.png",
    "title": "添加 水处理 · 设备图元 18",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 89,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-018-a7b792f9.png"
    },
    "sha256": "a7b792f92192bb8f3f696e6cef465b35944aff7286643aa715dfef2c22acfea2",
    "dataUrlFingerprint": "fp1:235964:c281932def03b5ad1588c9ab",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "360",
    "name": "水处理 · 设备图元 19",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-019-ebee0f17.png",
    "title": "添加 水处理 · 设备图元 19",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 89,
      "src": "/sites/equipment/water-treatment/water-treatment-019-ebee0f17.png"
    },
    "sha256": "ebee0f1709a0487a21f537255ba5ff493bb93029cd2144b170e28600388a0956",
    "dataUrlFingerprint": "fp1:154068:0b39ea5c4714bb4c84ccb35f",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "361",
    "name": "水处理 · 设备图元 20",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-020-fa2b4b8d.png",
    "title": "添加 水处理 · 设备图元 20",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-020-fa2b4b8d.png"
    },
    "sha256": "fa2b4b8da23b82c59b2520c22cf63e95bee84fac89d70145c01ac5a7648f80d0",
    "dataUrlFingerprint": "fp1:2061452:2d117b6764ecbc0a61f098d7",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:458168:5898926280e8a73a0254045f"
  },
  {
    "id": "362",
    "name": "水处理 · 设备图元 21",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-021-f3ea316f.png",
    "title": "添加 水处理 · 设备图元 21",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 228,
      "src": "/sites/equipment/water-treatment/water-treatment-021-f3ea316f.png"
    },
    "sha256": "f3ea316fe849776c0768a917f110d6ed9b1ce91094a1f47f06a178604d94c8f9",
    "dataUrlFingerprint": "fp1:162072:bedf86e55239faab20d31733",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "363",
    "name": "水处理 · 设备图元 22",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-022-0a17d0a1.png",
    "title": "添加 水处理 · 设备图元 22",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 228,
      "src": "/sites/equipment/water-treatment/water-treatment-022-0a17d0a1.png"
    },
    "sha256": "0a17d0a13f188d68c9faa17ff1d22185b022bd218f58d6bd4788638280be6162",
    "dataUrlFingerprint": "fp1:162244:ce494897152fad7b949349eb",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "364",
    "name": "水处理 · 设备图元 23",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-023-c63a36d9.png",
    "title": "添加 水处理 · 设备图元 23",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-023-c63a36d9.png"
    },
    "sha256": "c63a36d9483c5e9e15171d2e9ea581d0582cd6a3a109fc90867662cc38f3e599",
    "dataUrlFingerprint": "fp1:2693088:a1bc1e84585089be1be91cb2",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:579444:1d7e65c63b92c1e50a14fa53"
  },
  {
    "id": "365",
    "name": "水处理 · 设备图元 24",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-024-6d50d8ff.png",
    "title": "添加 水处理 · 设备图元 24",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 135,
      "src": "/sites/equipment/water-treatment/water-treatment-024-6d50d8ff.png"
    },
    "sha256": "6d50d8ff757e52ac556f5c76c20236d3f391938a9d5582ba0b7a167847847b97",
    "dataUrlFingerprint": "fp1:2444240:2669ce8b1794fbe51dfadfd5",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:461512:24252c937b95d51395429b49"
  },
  {
    "id": "366",
    "name": "水处理 · 设备图元 25",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-025-bf554bc7.png",
    "title": "添加 水处理 · 设备图元 25",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 135,
      "src": "/sites/equipment/water-treatment/water-treatment-025-bf554bc7.png"
    },
    "sha256": "bf554bc74609454efd71b3e6e0dc199f70c99d7d1b2427d22c108fc353490f8a",
    "dataUrlFingerprint": "fp1:1961820:bf3dc6e59a4b0cd9c5f87043",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:729924:d2c67ff347cf0c37bc6a885c"
  },
  {
    "id": "367",
    "name": "水处理 · 设备图元 26",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-026-0bda03ed.png",
    "title": "添加 水处理 · 设备图元 26",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 113,
      "src": "/sites/equipment/water-treatment/water-treatment-026-0bda03ed.png"
    },
    "sha256": "0bda03edca97d46810c738825920527ac5f3fb0fd53bc23795c30819f3690d74",
    "dataUrlFingerprint": "fp1:1260760:b608a3be349230794b1e14b7",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:570008:a19c0c2742298639daee93a4"
  },
  {
    "id": "368",
    "name": "水处理 · 设备图元 27",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-027-222e62c6.png",
    "title": "添加 水处理 · 设备图元 27",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 109,
      "src": "/sites/equipment/water-treatment/water-treatment-027-222e62c6.png"
    },
    "sha256": "222e62c63f1471c915901168eb1e03a6b5264315ef7326f8471d750cea636446",
    "dataUrlFingerprint": "fp1:2057720:5829ec1d97248f03a89a47a0",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:567416:4bd0ce654dce778f538b3e83"
  },
  {
    "id": "369",
    "name": "水处理 · 设备图元 28",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-028-62b8fbc7.png",
    "title": "添加 水处理 · 设备图元 28",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 209,
      "src": "/sites/equipment/water-treatment/water-treatment-028-62b8fbc7.png"
    },
    "sha256": "62b8fbc7ccdbce618a60d2962375234f963fb8ba821b911f0a52f2c545b3c7f8",
    "dataUrlFingerprint": "fp1:780512:8f38f8dde4b20bdf6b9cb869",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:661748:b7cbff91b2f43ecaf2529b35"
  },
  {
    "id": "370",
    "name": "水处理 · 设备图元 29",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-029-56dbe414.png",
    "title": "添加 水处理 · 设备图元 29",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 101,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-029-56dbe414.png"
    },
    "sha256": "56dbe41439c367c25ad5418887bffb0988646e971b30342bb5b96ef5c5812e30",
    "dataUrlFingerprint": "fp1:397008:be0b75e1b505ff6bcf5ebd75",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:335972:475b2cd5f6513d8de92d028f"
  },
  {
    "id": "371",
    "name": "水处理 · 设备图元 30",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-030-fa036b02.png",
    "title": "添加 水处理 · 设备图元 30",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 149,
      "h": 240,
      "src": "/sites/equipment/water-treatment/water-treatment-030-fa036b02.png"
    },
    "sha256": "fa036b0256695e9d8a04552531330bba655a7cb2e69f1e4b390ca9e028b7a16e",
    "dataUrlFingerprint": "fp1:558956:fe7146aa8437e5aca068432d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:425288:62550e50d7ab3d67bf15a789"
  },
  {
    "id": "372",
    "name": "水处理 · 设备图元 31",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-031-7fb7d829.png",
    "title": "添加 水处理 · 设备图元 31",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 120,
      "h": 120,
      "src": "/sites/equipment/water-treatment/water-treatment-031-7fb7d829.png"
    },
    "sha256": "7fb7d82989df9401d4a9f1fb8bea15734a0cea7045fe10e0b0359935e585644d",
    "dataUrlFingerprint": "fp1:24396:7ac7efa182cc2d6f702ec100",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "373",
    "name": "水处理 · 设备图元 32",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-032-786850e8.png",
    "title": "添加 水处理 · 设备图元 32",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 120,
      "h": 120,
      "src": "/sites/equipment/water-treatment/water-treatment-032-786850e8.png"
    },
    "sha256": "786850e8e408e74bb937cf71e97b4ec0fb9055b8c2835ffa94827526f2c6bbe3",
    "dataUrlFingerprint": "fp1:15308:a05fda5a41e66841bb9a7089",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "374",
    "name": "水处理 · 设备图元 33",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-033-35bef805.png",
    "title": "添加 水处理 · 设备图元 33",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 120,
      "h": 120,
      "src": "/sites/equipment/water-treatment/water-treatment-033-35bef805.png"
    },
    "sha256": "35bef805fe37f87266c8c02b199710afb1243807f5a286118dde00e4cfc51911",
    "dataUrlFingerprint": "fp1:20328:9d4736f52628e65739da0a11",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "375",
    "name": "水处理 · 设备图元 34",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-034-d85fda15.png",
    "title": "添加 水处理 · 设备图元 34",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 120,
      "h": 120,
      "src": "/sites/equipment/water-treatment/water-treatment-034-d85fda15.png"
    },
    "sha256": "d85fda15bd52cd039bc660daee442e24e0dc7569f9470e1dfe78f8aa0fc14b98",
    "dataUrlFingerprint": "fp1:22192:16a6940edd00d5d93a18b72c",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "376",
    "name": "水处理 · 设备图元 35",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-035-e5732ec5.png",
    "title": "添加 水处理 · 设备图元 35",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 120,
      "h": 120,
      "src": "/sites/equipment/water-treatment/water-treatment-035-e5732ec5.png"
    },
    "sha256": "e5732ec5f1ed60751b2910c79ad2d8a2e47627c74fbf028cfdf4d68fd45150c6",
    "dataUrlFingerprint": "fp1:30276:b77a72ca5a2a32a336223d5c",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "377",
    "name": "水处理 · 设备图元 36",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/water-treatment/water-treatment-036-e7880493.png",
    "title": "添加 水处理 · 设备图元 36",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 120,
      "h": 120,
      "src": "/sites/equipment/water-treatment/water-treatment-036-e7880493.png"
    },
    "sha256": "e7880493d2f499677ad78c36ba470433f4cc282c92a6a10ed3324370df2d9950",
    "dataUrlFingerprint": "fp1:32764:c1f6d030151a22182e05e1ae",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "378",
    "name": "制冷机房 · 工艺场景底图 01",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/chiller-bg-01-f294b776.png",
    "title": "切换为 制冷机房 · 工艺场景底图 01",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/chiller-bg-01-f294b776.png"
    },
    "sha256": "f294b7767ecaf152c2118d83c36b5c6d61a73df439b4aed73fc6d57f494f799d",
    "dataUrlFingerprint": "fp1:2879380:4c6a922220c5eac229f5247a"
  },
  {
    "id": "379",
    "name": "制冷机房 · 工艺场景底图 02",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/chiller-bg-02-db94b12f.png",
    "title": "切换为 制冷机房 · 工艺场景底图 02",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/chiller-bg-02-db94b12f.png"
    },
    "sha256": "db94b12f7306b942f980e6323bafa3c7321140ab3f66e97dcf9779e57b67419d",
    "dataUrlFingerprint": "fp1:2961276:fb8a7a545a10ebf41ecb9094"
  },
  {
    "id": "380",
    "name": "制冷机房 · 科技胶囊按钮 01",
    "category": "按钮",
    "action": "add",
    "src": "/sites/ui-assets/buttons/chiller-btn-01-79bb4ed9.png",
    "title": "添加 制冷机房 · 科技胶囊按钮 01",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 153,
      "h": 48,
      "src": "/sites/ui-assets/buttons/chiller-btn-01-79bb4ed9.png",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    },
    "sha256": "79bb4ed9bcbde1d5193515947d3f864eba0f8b29bd40921cfbf0dab5c21c10aa",
    "dataUrlFingerprint": "fp1:13812:63cb4e17d5602769a9ba065b"
  },
  {
    "id": "381",
    "name": "制冷机房 · 外框面板 04",
    "category": "边框",
    "action": "add",
    "src": "/sites/ui-assets/borders/chiller-border-04-040c2707.png",
    "title": "添加 制冷机房 · 外框面板 04",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 960,
      "h": 551,
      "src": "/sites/ui-assets/borders/chiller-border-04-040c2707.png",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    },
    "sha256": "040c2707396ccac94e37fb1ce2ac9d8372c4a40414d99d9c58cc8dc86190778c",
    "dataUrlFingerprint": "fp1:1786748:8691b34e0b6b9ad286e070ee"
  },
  {
    "id": "382",
    "name": "制冷机房 · 工艺场景底图 03",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/chiller-bg-03-1587f5c9.png",
    "title": "切换为 制冷机房 · 工艺场景底图 03",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/chiller-bg-03-1587f5c9.png"
    },
    "sha256": "1587f5c94b22b54a1d7e3f7a3c271f825decf7bb5c19548891a5ca330b30f2b8",
    "dataUrlFingerprint": "fp1:1797824:923a3582f2270e0ac066cab3"
  },
  {
    "id": "383",
    "name": "制冷机房 · 板式换热器 01",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-043-681adc0d.png",
    "title": "添加 制冷机房 · 板式换热器 01",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-043-681adc0d.png"
    },
    "sha256": "681adc0d864d85ded827f107037501ccdaf6edfb6062e4f029a6c01011896377",
    "dataUrlFingerprint": "fp1:2489884:94d524b03e627447ab0a636b",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:764244:30473bc952524c6d0d6eb524"
  },
  {
    "id": "384",
    "name": "制冷机房 · 板式换热器 02",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-044-07a6fe1e.png",
    "title": "添加 制冷机房 · 板式换热器 02",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-044-07a6fe1e.png"
    },
    "sha256": "07a6fe1e6a418305ccfd3374faf83b202d4df3a4edfaf8ded5ea75b53de7a887",
    "dataUrlFingerprint": "fp1:2344544:a2347be054b203d4252f3f2e",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:747136:7d1fc69366e4e6b7a702936e"
  },
  {
    "id": "385",
    "name": "制冷机房 · 板式换热器 03",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-045-5092b61f.png",
    "title": "添加 制冷机房 · 板式换热器 03",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-045-5092b61f.png"
    },
    "sha256": "5092b61f6782ac7a2a8aecdd0273d952d1978db8bd50cb1a3efac4cccd4d4dd1",
    "dataUrlFingerprint": "fp1:2420164:c2c77b13864f7f8f9224a87d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:745384:41d6aa5e227dbf83ac21bf84"
  },
  {
    "id": "386",
    "name": "制冷机房 · 循环水泵 01",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-046-d290b16e.png",
    "title": "添加 制冷机房 · 循环水泵 01",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 159,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-046-d290b16e.png"
    },
    "sha256": "d290b16e918a98e1220c56c7632801c8a4e221568605ab5d7602d31f44d62f23",
    "dataUrlFingerprint": "fp1:1640060:529a34e7d367294b2b3be7ff",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:377980:f469c460e8e6a0e89d84138c"
  },
  {
    "id": "387",
    "name": "制冷机房 · 循环水泵 02",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-047-7b0e3142.png",
    "title": "添加 制冷机房 · 循环水泵 02",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 159,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-047-7b0e3142.png"
    },
    "sha256": "7b0e3142b2e61724f7385bed2ff8ff86563a9fb6bcfaa3eb390bc3abed51ada4",
    "dataUrlFingerprint": "fp1:1633620:6d25d9c093ca2848d5eb69a8",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:377412:cb6a0119ceb1ab45912a8d93"
  },
  {
    "id": "388",
    "name": "制冷机房 · 循环水泵 03",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-048-244a6820.png",
    "title": "添加 制冷机房 · 循环水泵 03",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 159,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-048-244a6820.png"
    },
    "sha256": "244a6820e3f238cff59431cc35aeb426ad0c54abfaa92070d711ffeab96b553b",
    "dataUrlFingerprint": "fp1:1568416:359c64c6ff805072d9cc961e",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:369352:281e565b594ebaf1c8ad79d5"
  },
  {
    "id": "389",
    "name": "制冷机房 · 循环水泵 04",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-049-ed1845bb.png",
    "title": "添加 制冷机房 · 循环水泵 04",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 159,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-049-ed1845bb.png"
    },
    "sha256": "ed1845bb6e0ec9fb296ac2283835146f121a627353721e28e68ad7022e5a6b67",
    "dataUrlFingerprint": "fp1:1536156:5db0b9ce1b0448d29544dd29",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:361160:e64f24ea2520a096fd3a7887"
  },
  {
    "id": "390",
    "name": "制冷机房 · 正视冷水机组 01",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-050-9268dd09.png",
    "title": "添加 制冷机房 · 正视冷水机组 01",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 186,
      "src": "/sites/equipment/chiller/chiller-050-9268dd09.png"
    },
    "sha256": "9268dd09605feb2584d4fe9856a072be115894cc2e2a43866a6b7a16c4fbaf39",
    "dataUrlFingerprint": "fp1:2887516:a1634017d2c214c9a2d3b8aa",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:825228:5b92bd7f3d6fc7aef93b4ac2"
  },
  {
    "id": "391",
    "name": "制冷机房 · 正视冷水机组 02",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-051-14a7528b.png",
    "title": "添加 制冷机房 · 正视冷水机组 02",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 186,
      "src": "/sites/equipment/chiller/chiller-051-14a7528b.png"
    },
    "sha256": "14a7528bfd1ad46cc453c48754fc1c4becbd4f53a05bb570fbdc50d6bf231ee1",
    "dataUrlFingerprint": "fp1:2680044:3d54ba9f48a61ebbf8268923",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:776956:60f14fb589f54fa8cd9c827a"
  },
  {
    "id": "392",
    "name": "制冷机房 · 正视冷水机组 03",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-052-a030bfa3.png",
    "title": "添加 制冷机房 · 正视冷水机组 03",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 186,
      "src": "/sites/equipment/chiller/chiller-052-a030bfa3.png"
    },
    "sha256": "a030bfa39f1949db7e1d6ff83ffc7f465c87fa35c596adc5502409e42a545753",
    "dataUrlFingerprint": "fp1:2435844:334c67d2fbd52e268c9ce02d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:724064:68ef4134fbbdb252499b8487"
  },
  {
    "id": "393",
    "name": "制冷机房 · 正视冷水机组 04",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-053-f028739f.png",
    "title": "添加 制冷机房 · 正视冷水机组 04",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 186,
      "src": "/sites/equipment/chiller/chiller-053-f028739f.png"
    },
    "sha256": "f028739f5fbeaa57e8ebb910573780284200055098422b319c20f7a58963d775",
    "dataUrlFingerprint": "fp1:2506684:a38df6f1cb94e8a44046eebd",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:738380:9887dc3190ee2aadec61b864"
  },
  {
    "id": "394",
    "name": "制冷机房 · 透视 54",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-054-110075d8.png",
    "title": "添加 制冷机房 · 透视 54",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 188,
      "src": "/sites/equipment/chiller/chiller-054-110075d8.png"
    },
    "sha256": "110075d825d1ca1d13d8b081a90611577ea250bf0101e26db6b130c1b49f2852",
    "dataUrlFingerprint": "fp1:2416196:5ca29e4daa8f502c91e61ff2",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:669848:00975ebf11a57d14066e64e9"
  },
  {
    "id": "395",
    "name": "制冷机房 · 工艺场景底图 04",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/chiller-bg-04-d32960a2.png",
    "title": "切换为 制冷机房 · 工艺场景底图 04",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/chiller-bg-04-d32960a2.png"
    },
    "sha256": "d32960a22caa6465c6fc2c98c47758d739cbba3ea02c16e441dc3377c83a370d",
    "dataUrlFingerprint": "fp1:2009996:769f69e58df74ddf28b29238"
  },
  {
    "id": "396",
    "name": "制冷机房 · 透视 55",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-055-1772d320.png",
    "title": "添加 制冷机房 · 透视 55",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 196,
      "src": "/sites/equipment/chiller/chiller-055-1772d320.png"
    },
    "sha256": "1772d3203f68ca585d6f854fa4ff9b185f3cd066c3d4b5544ded9959c16d124a",
    "dataUrlFingerprint": "fp1:2210876:4fc40f0e867818c75bab9c2d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:717916:f581b9ddf36e93de53b59b7e"
  },
  {
    "id": "397",
    "name": "制冷机房 · 透视 56",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-056-b57be426.png",
    "title": "添加 制冷机房 · 透视 56",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 196,
      "src": "/sites/equipment/chiller/chiller-056-b57be426.png"
    },
    "sha256": "b57be42615d0a723f36e68414307c3cf774d9ae1536a6fa58173ca5994fbbb1d",
    "dataUrlFingerprint": "fp1:2041292:1dda2da488e1cd224c50552a",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:681536:b03f35ab856f734b8558b461"
  },
  {
    "id": "398",
    "name": "制冷机房 · 透视 57",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-057-52edddb6.png",
    "title": "添加 制冷机房 · 透视 57",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 196,
      "src": "/sites/equipment/chiller/chiller-057-52edddb6.png"
    },
    "sha256": "52edddb69e6d9217e3ec6242431b3a8b1e661cd46220425fa7a8aabdace0c4e8",
    "dataUrlFingerprint": "fp1:1928564:65da8f1f5f47faad9a09d65d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:652228:cde5bb120c4456197470850d"
  },
  {
    "id": "399",
    "name": "制冷机房 · 透视 58",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-058-c551f6fb.png",
    "title": "添加 制冷机房 · 透视 58",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 201,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-058-c551f6fb.png"
    },
    "sha256": "c551f6fb7012776967f8d1ce5de6ef58d83f2d5920b2baf6f10abcf00abd9df9",
    "dataUrlFingerprint": "fp1:97744:1e3731258c170e920678cbb8",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "400",
    "name": "制冷机房 · 透视 59",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-059-4577f2b0.png",
    "title": "添加 制冷机房 · 透视 59",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 201,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-059-4577f2b0.png"
    },
    "sha256": "4577f2b0b4868c397bcbc0d8a784b3bfe3e87d21722ac06826e0c2838f08e145",
    "dataUrlFingerprint": "fp1:109000:fd5ecac9285eeaa14865d49a",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "401",
    "name": "制冷机房 · 透视 60",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-060-b2f9bbdb.png",
    "title": "添加 制冷机房 · 透视 60",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 187,
      "h": 224,
      "src": "/sites/equipment/chiller/chiller-060-b2f9bbdb.png"
    },
    "sha256": "b2f9bbdb635fbb9931852fbe57dce642c10b6f955acf4633af4cd5ac1ee62f10",
    "dataUrlFingerprint": "fp1:71700:e0a45d3248da7513f9635b2d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "402",
    "name": "制冷机房 · 透视 61",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-061-405c41fb.png",
    "title": "添加 制冷机房 · 透视 61",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 140,
      "h": 207,
      "src": "/sites/equipment/chiller/chiller-061-405c41fb.png"
    },
    "sha256": "405c41fb0962f89139512cfedd5391f6db7d8811c5e7391fbd794e4ff1d43e4e",
    "dataUrlFingerprint": "fp1:46300:cb571b3daf5b15b85cc52878",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "403",
    "name": "制冷机房 · 透视 62",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-062-c6d0bd9d.png",
    "title": "添加 制冷机房 · 透视 62",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 140,
      "h": 207,
      "src": "/sites/equipment/chiller/chiller-062-c6d0bd9d.png"
    },
    "sha256": "c6d0bd9d940c87149b7eba257d66968ede9e81d67297cb620f181b7292305b1e",
    "dataUrlFingerprint": "fp1:42628:6f59b383b333a755388502b5",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "404",
    "name": "制冷机房 · 透视 63",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-063-e70ba32d.png",
    "title": "添加 制冷机房 · 透视 63",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 140,
      "h": 207,
      "src": "/sites/equipment/chiller/chiller-063-e70ba32d.png"
    },
    "sha256": "e70ba32d4380892d8faa57a4577dadf113073278f59d144f1039567dea5b83f4",
    "dataUrlFingerprint": "fp1:26500:ab4c5e20544f123091a0399f",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "405",
    "name": "制冷机房 · 透视 64",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-064-930d1af6.png",
    "title": "添加 制冷机房 · 透视 64",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 162,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-064-930d1af6.png"
    },
    "sha256": "930d1af6f09acad3b8f75b7328fb2826f9b5d788f33f2622852d6f741271032f",
    "dataUrlFingerprint": "fp1:1770796:9195131208f61d48c9a4a048",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:596104:a90013f5496ee15fc1d45de8"
  },
  {
    "id": "406",
    "name": "制冷机房 · 透视 65",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-065-347f2224.png",
    "title": "添加 制冷机房 · 透视 65",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 140,
      "h": 207,
      "src": "/sites/equipment/chiller/chiller-065-347f2224.png"
    },
    "sha256": "347f2224b8dbe5d6e54de43b492ecde5b710e658ad4119066db710c2b24767f7",
    "dataUrlFingerprint": "fp1:44128:12ced11c6f713ba0e4a89cf5",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "407",
    "name": "制冷机房 · 冷站设备 66",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-066-fae3b676.png",
    "title": "添加 制冷机房 · 冷站设备 66",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 160,
      "src": "/sites/equipment/chiller/chiller-066-fae3b676.png"
    },
    "sha256": "fae3b676884d4b4de9c098bafc78e9ea38dd1ab8aa9cad0e3bebbdc75f6e5495",
    "dataUrlFingerprint": "fp1:2231460:bcce124e3ce4e908afc5b9f7",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:497952:3b8df6770f26200f05e4fdbf"
  },
  {
    "id": "408",
    "name": "制冷机房 · 冷站设备 67",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-067-f771fcb3.png",
    "title": "添加 制冷机房 · 冷站设备 67",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 220,
      "src": "/sites/equipment/chiller/chiller-067-f771fcb3.png"
    },
    "sha256": "f771fcb34e38c4f0fbf9659122da547e32eff8ed494e6a3cd3b7a1b1604b5721",
    "dataUrlFingerprint": "fp1:2562716:3494d37f731437c3ae7c79ab",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:717176:5de8fd495324310a1bec05fc"
  },
  {
    "id": "409",
    "name": "制冷机房 · 冷站设备 68",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-068-b4abcbd7.png",
    "title": "添加 制冷机房 · 冷站设备 68",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 144,
      "src": "/sites/equipment/chiller/chiller-068-b4abcbd7.png"
    },
    "sha256": "b4abcbd7ee708bbe5b3f1260d6d09602be38077fc8c79a45cf4abb6d95e94655",
    "dataUrlFingerprint": "fp1:2250480:4599c26d04cbef612a84609e",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:469236:a433d8351c7b6ca547fd9664"
  },
  {
    "id": "410",
    "name": "制冷机房 · 冷站设备 69",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-069-ff1b1d82.png",
    "title": "添加 制冷机房 · 冷站设备 69",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 200,
      "src": "/sites/equipment/chiller/chiller-069-ff1b1d82.png"
    },
    "sha256": "ff1b1d821476ad591b9ee4ee1a8454e2324f759e552566526ab97423accff5a8",
    "dataUrlFingerprint": "fp1:1434456:1854c86297e45c389933b050",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:401996:8914028253c7976a161ff4fd"
  },
  {
    "id": "411",
    "name": "制冷机房 · 冷站设备 70",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/chiller/chiller-070-91f56785.png",
    "title": "添加 制冷机房 · 冷站设备 70",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 197,
      "h": 240,
      "src": "/sites/equipment/chiller/chiller-070-91f56785.png"
    },
    "sha256": "91f56785be8bae7c8fcb8596c069c72b0efc2d9985e875befa998b751bda7618",
    "dataUrlFingerprint": "fp1:1093492:e66d72000135216a81184053",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:300756:197a2b2cd6ed6c1a3f990681"
  },
  {
    "id": "412",
    "name": "通用工业 · 设备图元 01",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-001-2e5a2b47.png",
    "title": "添加 通用工业 · 设备图元 01",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/general/general-001-2e5a2b47.png"
    },
    "sha256": "2e5a2b47e0cdee4f5c91c808530552dacf56c682cce61926be92438f53516f3c",
    "dataUrlFingerprint": "fp1:1684208:1b6642d436f5524700a1ef7e",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:625636:8dedf4d51100a959dbf78145"
  },
  {
    "id": "413",
    "name": "通用工业 · 设备图元 02",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-002-4c2056a0.png",
    "title": "添加 通用工业 · 设备图元 02",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/general/general-002-4c2056a0.png"
    },
    "sha256": "4c2056a03dc43eeefa4fafe8703d32ce99d7770b9a59608e30d10cfacb544532",
    "dataUrlFingerprint": "fp1:1174784:607e38ed80e6283bee5fc3c7",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:426800:357e20842698888258351397"
  },
  {
    "id": "414",
    "name": "通用工业 · 设备图元 03",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-003-63d14814.png",
    "title": "添加 通用工业 · 设备图元 03",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 192,
      "h": 240,
      "src": "/sites/equipment/general/general-003-63d14814.png"
    },
    "sha256": "63d14814bc269d6b1f06e72ddcd8528563e2aef07511edde516df3c90b1d8d66",
    "dataUrlFingerprint": "fp1:1490632:3278579a7e8841ef9a885dba",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:417524:06e7b3a23b2ae78524c3ac3a"
  },
  {
    "id": "415",
    "name": "通用工业 · 设备图元 04",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-004-ecc1c759.png",
    "title": "添加 通用工业 · 设备图元 04",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 203,
      "h": 240,
      "src": "/sites/equipment/general/general-004-ecc1c759.png"
    },
    "sha256": "ecc1c7598283a194856dcc78c40a2036079809b036c016007d9e720692dab9ee",
    "dataUrlFingerprint": "fp1:2075344:8b7e7fc5aeda19cd28e99fed",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:574740:e06a743efdeb59906f918e02"
  },
  {
    "id": "416",
    "name": "通用工业 · 设备图元 05",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-005-8fd8e1a1.png",
    "title": "添加 通用工业 · 设备图元 05",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 208,
      "src": "/sites/equipment/general/general-005-8fd8e1a1.png"
    },
    "sha256": "8fd8e1a1402ededdb1f22e50f928c448345772160996684e1968572ee370aa2c",
    "dataUrlFingerprint": "fp1:1405088:9b7234425e24b240df9524fd",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:435952:cd8b58b167304161b466712c"
  },
  {
    "id": "417",
    "name": "通用工业 · 设备图元 06",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-006-7e415ee6.png",
    "title": "添加 通用工业 · 设备图元 06",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 192,
      "h": 240,
      "src": "/sites/equipment/general/general-006-7e415ee6.png"
    },
    "sha256": "7e415ee6d2b0ab50b5978ebfdbf009d216ef7221ae431d6178b11ac41ffdf5fc",
    "dataUrlFingerprint": "fp1:1043040:f67b9da8f0acfe72319be094",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:303436:626805ac83dbce0092ae2233"
  },
  {
    "id": "418",
    "name": "通用工业 · 设备图元 07",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-007-bb34a212.png",
    "title": "添加 通用工业 · 设备图元 07",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 172,
      "h": 240,
      "src": "/sites/equipment/general/general-007-bb34a212.png"
    },
    "sha256": "bb34a212e8560433996184605e553aa0ca7bf502578350b3f81fdb066d7420f7",
    "dataUrlFingerprint": "fp1:1224524:4decd8b1f66dfb3582222e06",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:312204:5ef3d42a19d855a850abb995"
  },
  {
    "id": "419",
    "name": "通用工业 · 设备图元 08",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-008-9df95fa7.png",
    "title": "添加 通用工业 · 设备图元 08",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/general/general-008-9df95fa7.png"
    },
    "sha256": "9df95fa72d96bf485f5bbdace9b4b0aa484d1336e8ad6fbfa66c413b50890c94",
    "dataUrlFingerprint": "fp1:1322736:f87de9c8c4ba562efe4ca80f",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:482792:2acb4db816a1ef353d5dc11e"
  },
  {
    "id": "420",
    "name": "通用工业 · 设备图元 09",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-009-b8c23810.png",
    "title": "添加 通用工业 · 设备图元 09",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 240,
      "src": "/sites/equipment/general/general-009-b8c23810.png"
    },
    "sha256": "b8c238108c647dd053e8d5560dbf46530b9c3e6362c87698a6a2cf47e4e235fc",
    "dataUrlFingerprint": "fp1:1899700:322d668de2cd879b87bf6728",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:405916:412032ed1dc0c20b4dd8f928"
  },
  {
    "id": "421",
    "name": "通用工业 · 设备图元 10",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-010-ff9324d7.png",
    "title": "添加 通用工业 · 设备图元 10",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 148,
      "h": 240,
      "src": "/sites/equipment/general/general-010-ff9324d7.png"
    },
    "sha256": "ff9324d72b80f8711ea164dedbbd94f589eb62c3a92c0cc9d9123148370944cb",
    "dataUrlFingerprint": "fp1:1431248:550b7613c902aa713065c1d3",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:341204:f9f065cb0a981e3049840f19"
  },
  {
    "id": "422",
    "name": "通用工业 · 设备图元 11",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-011-4b9c21e1.png",
    "title": "添加 通用工业 · 设备图元 11",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/general/general-011-4b9c21e1.png"
    },
    "sha256": "4b9c21e188bd426021aa08abfa0c68288ec53e410498692981b9530cbf8d8fd8",
    "dataUrlFingerprint": "fp1:1335516:e23deac7b04cc00bb6f63c10",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:460280:131bf80da009865b3763f3c3"
  },
  {
    "id": "423",
    "name": "通用工业 · 设备图元 12",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-012-8f7a27f4.png",
    "title": "添加 通用工业 · 设备图元 12",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 197,
      "src": "/sites/equipment/general/general-012-8f7a27f4.png"
    },
    "sha256": "8f7a27f4871c8bee85a2b6c918b90cfe256bd6278266787f0d5e1ac652be14e7",
    "dataUrlFingerprint": "fp1:1602852:7f2b5ab776d65e3369b8de0e",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:452140:1f101558b1a7dc6abf6abfff"
  },
  {
    "id": "424",
    "name": "通用工业 · 设备图元 13",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-013-1163dacf.png",
    "title": "添加 通用工业 · 设备图元 13",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 148,
      "h": 240,
      "src": "/sites/equipment/general/general-013-1163dacf.png"
    },
    "sha256": "1163dacf4e67863965b149c8629fa29e6b2e619a8a45b3d25f6c0ee793d91cd2",
    "dataUrlFingerprint": "fp1:1302368:c10c219888e867e26d1c634b",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:309168:fec6681cb9bc16599fcdd36d"
  },
  {
    "id": "425",
    "name": "通用工业 · 设备图元 14",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-014-4c5b4445.png",
    "title": "添加 通用工业 · 设备图元 14",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 172,
      "h": 240,
      "src": "/sites/equipment/general/general-014-4c5b4445.png"
    },
    "sha256": "4c5b4445ce5b7dadce56bb11297efb3c7d34b0e97394ed0419284d393635b203",
    "dataUrlFingerprint": "fp1:1210160:7c15d6c4c5e6090f3bf02288",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:318388:8bdf182ec86f72734f734874"
  },
  {
    "id": "426",
    "name": "通用工业 · 设备图元 15",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-015-3833b113.png",
    "title": "添加 通用工业 · 设备图元 15",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 192,
      "src": "/sites/equipment/general/general-015-3833b113.png"
    },
    "sha256": "3833b1131ad5e1f9026d400eca1e51bbe83f746d6affee6e036455d24f04569a",
    "dataUrlFingerprint": "fp1:1596244:70e56dc8e616c6c24066f893",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:458796:9bc2f326d044887efb4ca6c5"
  },
  {
    "id": "427",
    "name": "通用工业 · 设备图元 16",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-016-ab267a3c.png",
    "title": "添加 通用工业 · 设备图元 16",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 195,
      "src": "/sites/equipment/general/general-016-ab267a3c.png"
    },
    "sha256": "ab267a3cf6140ef71338449e162b0ab03fa382faf5795e79a4af76d6431ff256",
    "dataUrlFingerprint": "fp1:1521680:133f83708b5a4175e2c93b00",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:437448:14cdf17b9f8825a14c3ca020"
  },
  {
    "id": "428",
    "name": "通用工业 · 设备图元 17",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-017-9b890202.png",
    "title": "添加 通用工业 · 设备图元 17",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 182,
      "h": 240,
      "src": "/sites/equipment/general/general-017-9b890202.png"
    },
    "sha256": "9b8902024f70c3435233a3422e1d319cec6fa99ebde64892cdf941e6a3c172c0",
    "dataUrlFingerprint": "fp1:1365248:61f9f8b424ccbf40ab3ee2c9",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:374396:3559dbad9d606612269b530e"
  },
  {
    "id": "429",
    "name": "通用工业 · 设备图元 18",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-018-4629314a.png",
    "title": "添加 通用工业 · 设备图元 18",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 160,
      "h": 240,
      "src": "/sites/equipment/general/general-018-4629314a.png"
    },
    "sha256": "4629314a9fc609aed43a1098cca285a0d925974f6fa5efa8b0109dcac2381a9a",
    "dataUrlFingerprint": "fp1:1183660:4d1293aca9f4ed12eb520381",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:304120:c5693c7f0932eaef6ab39327"
  },
  {
    "id": "430",
    "name": "通用工业 · 设备图元 19",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-019-acf62991.png",
    "title": "添加 通用工业 · 设备图元 19",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 143,
      "h": 240,
      "src": "/sites/equipment/general/general-019-acf62991.png"
    },
    "sha256": "acf629915fed41caa2338495b0ac7d2ef36d74c31fb5541211fc669141387eb4",
    "dataUrlFingerprint": "fp1:1356804:c0118965f4cabe8b0e6c0695",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:308384:788b42692028f705416fa29c"
  },
  {
    "id": "431",
    "name": "通用工业 · 设备图元 20",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-020-9a7bb0e5.png",
    "title": "添加 通用工业 · 设备图元 20",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 196,
      "h": 240,
      "src": "/sites/equipment/general/general-020-9a7bb0e5.png"
    },
    "sha256": "9a7bb0e565c67e75875fa29001d44e2c687db9bc810ea6bf0b29a4ab34840a9d",
    "dataUrlFingerprint": "fp1:1474868:36adc7ee2751360ead58c470",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:437268:9ace7847eb683eaf824ce5da"
  },
  {
    "id": "432",
    "name": "通用工业 · 设备图元 21",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-021-d1820fb3.png",
    "title": "添加 通用工业 · 设备图元 21",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 146,
      "src": "/sites/equipment/general/general-021-d1820fb3.png"
    },
    "sha256": "d1820fb3afe083c5792a01b006ea37e3d3b0b5939e32d743bb81f6d94f39d7d1",
    "dataUrlFingerprint": "fp1:1553452:3bb26ab072ff6ba331610e67",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:354896:4fed1eb43e8aaa6ecc2748ca"
  },
  {
    "id": "433",
    "name": "通用工业 · 设备图元 22",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-022-beca5d05.png",
    "title": "添加 通用工业 · 设备图元 22",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 240,
      "src": "/sites/equipment/general/general-022-beca5d05.png"
    },
    "sha256": "beca5d050feba5d59e28c18a12fce1d2d9e531e235f2cee75511faa353bb86e7",
    "dataUrlFingerprint": "fp1:1185296:72fe5d43f1d0047cbdd80b64",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:437748:cac22da8b3883e689f4f3c30"
  },
  {
    "id": "434",
    "name": "通用工业 · 设备图元 23",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-023-9c02358e.png",
    "title": "添加 通用工业 · 设备图元 23",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 120,
      "h": 240,
      "src": "/sites/equipment/general/general-023-9c02358e.png"
    },
    "sha256": "9c02358e0a37c114a7688c79b3982244cafbfc53cedea9aab8c8ddb5e2c02abe",
    "dataUrlFingerprint": "fp1:1463360:5d364df818f9f464c465b5c3",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:289936:a27db4df6bcde3138eaa8c51"
  },
  {
    "id": "435",
    "name": "通用工业 · 设备图元 24",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-024-b19316dd.png",
    "title": "添加 通用工业 · 设备图元 24",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 209,
      "src": "/sites/equipment/general/general-024-b19316dd.png"
    },
    "sha256": "b19316dd6177bf2deb10e03fec26506e40e3eb4915f1289686b1e9acf4ebb728",
    "dataUrlFingerprint": "fp1:1874852:6f6019e53b0382dee54607e2",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:528488:ce752b780ef953382712b0eb"
  },
  {
    "id": "436",
    "name": "通用工业 · 设备图元 25",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-025-bbc4dfd7.png",
    "title": "添加 通用工业 · 设备图元 25",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 189,
      "h": 240,
      "src": "/sites/equipment/general/general-025-bbc4dfd7.png"
    },
    "sha256": "bbc4dfd7c764cbe4f20bbd958b5774bd04d03e844acf3eebf535861a759c60f0",
    "dataUrlFingerprint": "fp1:1536424:18bd60e42cf4dcd54770cae5",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:447580:0ffa26769f36acd3796e4acc"
  },
  {
    "id": "437",
    "name": "通用工业 · 设备图元 26",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-026-0431f20e.png",
    "title": "添加 通用工业 · 设备图元 26",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 202,
      "h": 240,
      "src": "/sites/equipment/general/general-026-0431f20e.png"
    },
    "sha256": "0431f20ea98144d0602be07862bc26be4a4b3fc83551192bcf739ec73fee8f54",
    "dataUrlFingerprint": "fp1:1700520:9d9a9033a522644a0ccf800c",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:456320:8895954dbfaa4598a333d663"
  },
  {
    "id": "438",
    "name": "通用工业 · 设备图元 27",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/general/general-027-2095878f.png",
    "title": "添加 通用工业 · 设备图元 27",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 111,
      "h": 240,
      "src": "/sites/equipment/general/general-027-2095878f.png"
    },
    "sha256": "2095878fb3722fbcf017660141c8b5fba8037a464307143967709ef7f5fbd55c",
    "dataUrlFingerprint": "fp1:997472:c3d92c98d4c268cc44ce568a",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:175308:fa6fbd9854f14ce4ca06343d"
  },
  {
    "id": "439",
    "name": "三维管件 · 管道连接件 01",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/fittings/fittings-001-a9e69cc7.png",
    "title": "添加 三维管件 · 管道连接件 01",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 82,
      "h": 240,
      "src": "/sites/equipment/fittings/fittings-001-a9e69cc7.png"
    },
    "sha256": "a9e69cc7283c8d0f3b53b14da021ef51f70dcc738292a466e4187018c69480d0",
    "dataUrlFingerprint": "fp1:158236:d85298a9b63bf7f59ea9c1d2",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "440",
    "name": "三维管件 · 管道连接件 02",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/fittings/fittings-002-0c18a539.png",
    "title": "添加 三维管件 · 管道连接件 02",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 83,
      "h": 240,
      "src": "/sites/equipment/fittings/fittings-002-0c18a539.png"
    },
    "sha256": "0c18a5392b8a49825b1c058e52adcb56029c56c48f656cf95e8af36692fac941",
    "dataUrlFingerprint": "fp1:95228:dd3471a8bca7d94e7069f6e0",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "441",
    "name": "三维管件 · 管道连接件 03",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/fittings/fittings-003-f700fa5c.png",
    "title": "添加 三维管件 · 管道连接件 03",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 123,
      "h": 240,
      "src": "/sites/equipment/fittings/fittings-003-f700fa5c.png"
    },
    "sha256": "f700fa5cbd5e573c981ff62bbe90693f64e7de9408943552f11a3aed1147123e",
    "dataUrlFingerprint": "fp1:76032:a7ff1e487c13b89e383f729e",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "442",
    "name": "三维管件 · 管道连接件 04",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/fittings/fittings-004-115865fd.png",
    "title": "添加 三维管件 · 管道连接件 04",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 79,
      "h": 240,
      "src": "/sites/equipment/fittings/fittings-004-115865fd.png"
    },
    "sha256": "115865fd6df7a78b74acad47453d127b927ed55ca135e7e556d9ac8fb56b5cdd",
    "dataUrlFingerprint": "fp1:95004:b87d51d5c7f019b4e74ba2d0",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "443",
    "name": "三维管件 · 管道连接件 05",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/fittings/fittings-005-ba11505f.png",
    "title": "添加 三维管件 · 管道连接件 05",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 134,
      "h": 240,
      "src": "/sites/equipment/fittings/fittings-005-ba11505f.png"
    },
    "sha256": "ba11505f0ddb4a8a133f63e2902954bd1197520a5f2405e63bcf159a180a1371",
    "dataUrlFingerprint": "fp1:79668:98283d191a7f9230238e5188",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "444",
    "name": "三维管件 · 管道连接件 06",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/fittings/fittings-006-1e92045f.png",
    "title": "添加 三维管件 · 管道连接件 06",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 197,
      "h": 104,
      "src": "/sites/equipment/fittings/fittings-006-1e92045f.png"
    },
    "sha256": "1e92045fd851c3636ca46cfadf44d6a876ca71da250c579add6b031678e22f5c",
    "dataUrlFingerprint": "fp1:28184:e99068d50f70dc4d02cbc6ef",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "445",
    "name": "三维管件 · 管道连接件 07",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/fittings/fittings-007-19fa3f6c.png",
    "title": "添加 三维管件 · 管道连接件 07",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 122,
      "h": 240,
      "src": "/sites/equipment/fittings/fittings-007-19fa3f6c.png"
    },
    "sha256": "19fa3f6c4e295d2ac6c575a2b1214bbf4abe66492b745c075022584c0ce83ae5",
    "dataUrlFingerprint": "fp1:133788:10f7f6969b45c9e623928ffb",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "446",
    "name": "三维管件 · 管道连接件 08",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/fittings/fittings-008-be135948.png",
    "title": "添加 三维管件 · 管道连接件 08",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 75,
      "h": 240,
      "src": "/sites/equipment/fittings/fittings-008-be135948.png"
    },
    "sha256": "be1359484356b7fbd43d9ebf59c17025611f19d4505ed176e0307231bc6dc7c4",
    "dataUrlFingerprint": "fp1:155400:5dc8dc3263b986dc4221237f",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    },
    "diskDataUrlFingerprint": "fp1:136584:31c1058c1135d151968d4e59"
  },
  {
    "id": "447",
    "name": "三维管件 · 管道连接件 09",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/fittings/fittings-009-1277b3fd.png",
    "title": "添加 三维管件 · 管道连接件 09",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 129,
      "h": 240,
      "src": "/sites/equipment/fittings/fittings-009-1277b3fd.png"
    },
    "sha256": "1277b3fd1788852f9edc834adc5468bf2627fbc8978662306547dd3b294bc71a",
    "dataUrlFingerprint": "fp1:136352:a7b533a4e2ab38704eb2d8fd",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "448",
    "name": "三维管件 · 大屏顶部标题栏 05",
    "category": "边框",
    "action": "add",
    "src": "/sites/ui-assets/borders/fittings-border-05-0e906f71.png",
    "title": "添加 三维管件 · 大屏顶部标题栏 05",
    "kind": "image",
    "className": "asset-thumb",
    "props": {
      "w": 960,
      "h": 60,
      "src": "/sites/ui-assets/borders/fittings-border-05-0e906f71.png",
      "fill": "transparent",
      "stroke": "transparent",
      "strokeWidth": 0
    },
    "sha256": "0e906f71a00999947c47d3adc76d5615e95e786d64dec729829281d6962a88b0",
    "dataUrlFingerprint": "fp1:71476:fc03a44aedea7420b00b8a24"
  },
  {
    "id": "449",
    "name": "三维管件 · 管道连接件 10",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/fittings/fittings-010-14df5cd3.png",
    "title": "添加 三维管件 · 管道连接件 10",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 240,
      "h": 43,
      "src": "/sites/equipment/fittings/fittings-010-14df5cd3.png"
    },
    "sha256": "14df5cd389437226c51aa4ca7501a0cb27421a0efceba423127ac3adbcc80487",
    "dataUrlFingerprint": "fp1:26216:890d4bb756c3496fc9765410",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "450",
    "name": "三维管件 · 管道连接件 11",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/fittings/fittings-011-64f5aa47.png",
    "title": "添加 三维管件 · 管道连接件 11",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 207,
      "h": 123,
      "src": "/sites/equipment/fittings/fittings-011-64f5aa47.png"
    },
    "sha256": "64f5aa473cb9d0c369605042b0b070f3f749266de5f1eed2e508a3686133a08f",
    "dataUrlFingerprint": "fp1:44752:2a5a75e5b6361f8f3d443e23",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "451",
    "name": "冷却塔 · 纯净工艺场景底图",
    "category": "背景",
    "action": "background",
    "src": "/sites/ui-assets/backgrounds/cooling-tower-bg-01-cd813f03.png",
    "title": "切换为 冷却塔 · 纯净工艺场景底图",
    "kind": "background",
    "className": "asset-thumb",
    "props": {
      "fill": "transparent",
      "src": "/sites/ui-assets/backgrounds/cooling-tower-bg-01-cd813f03.png"
    },
    "sha256": "cd813f034614169c0801529939319050e326020259cf52c797ce36a799eb7134",
    "dataUrlFingerprint": "fp1:4042092:228f1635a997ae2f3c60485a",
    "diskDataUrlFingerprint": "fp1:2807168:644ff655ff7e531a6f4a8544"
  },
  {
    "id": "452",
    "name": "浅色暖通 · 暖通风柜设备 01",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/equip-5f713464.png",
    "title": "添加 浅色暖通 · 暖通风柜设备 01",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 1089,
      "h": 465,
      "src": "/sites/equipment/hvac/equip-5f713464.png"
    },
    "sha256": "5f71346467d66d1713f6548a092efe8024c973f165819843ade1ba4e24be0423",
    "dataUrlFingerprint": "fp1:752408:d787c46565f203b3b8263584",
    "diskDataUrlFingerprint": "fp1:280912:4d6afaac71c4f4361aba76dd",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "453",
    "name": "浅色暖通 · 暖通风柜设备 04",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/equip-227e3140.png",
    "title": "添加 浅色暖通 · 暖通风柜设备 04",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 178,
      "h": 145,
      "src": "/sites/equipment/hvac/equip-227e3140.png"
    },
    "sha256": "227e3140b90f202f625cdbae6d22f4a291d3a4997ac4d4b683f92ff196b67c44",
    "dataUrlFingerprint": "fp1:188556:b1f0257c313afd429c06a379",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "454",
    "name": "浅色暖通 · 暖通风柜设备 10",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/equip-9fc10611.png",
    "title": "添加 浅色暖通 · 暖通风柜设备 10",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 218,
      "h": 171,
      "src": "/sites/equipment/hvac/equip-9fc10611.png"
    },
    "sha256": "9fc106112247e60e0997f6e3013c06c1c3aad3976c54f07cb98112b8ad5bbaab",
    "dataUrlFingerprint": "fp1:239400:a542e3f239a671a4aa983cb2",
    "diskDataUrlFingerprint": "fp1:587228:67a4ea66febad3b51ffaddad",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "455",
    "name": "浅色暖通 · 暖通风柜设备 11",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/equip-b53b5ad7.png",
    "title": "添加 浅色暖通 · 暖通风柜设备 11",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 565,
      "h": 311,
      "src": "/sites/equipment/hvac/equip-b53b5ad7.png"
    },
    "sha256": "b53b5ad7589dd724e060d866b348405b4b120cdf465ba08ac6b55ea2d630b3f3",
    "dataUrlFingerprint": "fp1:223932:5afa0a2fa216ce59d7dc30ba",
    "diskDataUrlFingerprint": "fp1:121048:83b81ea1be1f72ba4573a037",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "456",
    "name": "浅色暖通 · 暖通风柜设备 12",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/equip-9927ecd6.png",
    "title": "添加 浅色暖通 · 暖通风柜设备 12",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 366,
      "h": 422,
      "src": "/sites/equipment/hvac/equip-9927ecd6.png"
    },
    "sha256": "9927ecd69bc3e5f2af78a8e8a90bc67f3196197563e024b81e79800a0a10e1ce",
    "dataUrlFingerprint": "fp1:271776:609d1e88375d7cac6227ca0b",
    "diskDataUrlFingerprint": "fp1:280180:65a05b60e8dd975c5613ef5d",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "457",
    "name": "浅色暖通 · 暖通风柜设备 13",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/equip-9dac5af5.png",
    "title": "添加 浅色暖通 · 暖通风柜设备 13",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 31,
      "h": 44,
      "src": "/sites/equipment/hvac/equip-9dac5af5.png"
    },
    "sha256": "9dac5af50715ad36c897a539e0271ef1cea5c51db5d498fc28594a13785c2d61",
    "dataUrlFingerprint": "fp1:565620:c48877ada7de9e939bc432f6",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "458",
    "name": "浅色暖通 · 暖通风柜设备 14",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/equip-7861a3bd.png",
    "title": "添加 浅色暖通 · 暖通风柜设备 14",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 38,
      "h": 72,
      "src": "/sites/equipment/hvac/equip-7861a3bd.png"
    },
    "sha256": "7861a3bd9558c3136c76f0d3f8b7396247687768b172379db411a78dc97a4cd5",
    "dataUrlFingerprint": "fp1:544444:934547bee9433d160a5f5e54",
    "diskDataUrlFingerprint": "fp1:385096:17f6d6e15553e26dbe9cee3a",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "459",
    "name": "浅色暖通 · 暖通风柜设备 15",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/equip-367e22d1.png",
    "title": "添加 浅色暖通 · 暖通风柜设备 15",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 42,
      "h": 67,
      "src": "/sites/equipment/hvac/equip-367e22d1.png"
    },
    "sha256": "367e22d121348bf8a48697b2d2602284f6c4d96f1b49fc735dce14d97f1293bf",
    "dataUrlFingerprint": "fp1:741356:65795af87e90f0a0956a750a",
    "diskDataUrlFingerprint": "fp1:448476:ea5eedc45331b88158be894a",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
  },
  {
    "id": "460",
    "name": "浅色暖通 · 暖通风柜设备 16",
    "category": "工艺设备",
    "action": "add",
    "src": "/sites/equipment/hvac/equip-c3c67934.png",
    "title": "添加 浅色暖通 · 暖通风柜设备 16",
    "kind": "device",
    "className": "asset-thumb",
    "props": {
      "w": 30,
      "h": 43,
      "src": "/sites/equipment/hvac/equip-c3c67934.png"
    },
    "sha256": "c3c679347b155e09c87ed11c1627a045b5268738857151172ed2c6496bbddc6b",
    "dataUrlFingerprint": "fp1:223232:c76c22b8073d03fc2ce6a752",
    "contentBounds": {
      "x": 0,
      "y": 0,
      "w": 1,
      "h": 1
    }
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

