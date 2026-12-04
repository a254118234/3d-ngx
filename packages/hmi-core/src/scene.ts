export interface SceneRect {
  x?: string; y?: string; width?: string; height?: string; rx?: string; ry?: string
  fill?: string; stroke?: string; 'stroke-width'?: string; 'stroke-dasharray'?: string
  'pointer-events'?: string; opacity?: string; transform?: string
}

export interface SceneImage {
  x?: string; y?: string; width?: string; height?: string
  href?: string; preserveAspectRatio?: string; opacity?: string; transform?: string
}

export interface ScenePathAnim {
  name: string
  duration: string
  timing: string
  iterations: string
  dasharray: string
}

export interface ScenePath {
  d?: string; fill?: string; stroke?: string; 'stroke-width'?: string
  'stroke-linecap'?: string; 'stroke-linejoin'?: string; opacity?: string
  'stroke-dasharray'?: string; 'marker-end'?: string; 'marker-start'?: string
  class?: string
  anim?: ScenePathAnim
}

export interface SceneDevice {
  id: string
  transform: string | null
  rect: SceneRect | null
  image: SceneImage | null
}

export interface ScenePipe {
  selected: boolean
  cls: string
  paths: ScenePath[]
  innerOpacity: string | null
  innerChildren: { tag: string; cls: string | null; attrs: ScenePath }[]
}

export interface SceneText {
  attrs: Record<string, string>
  content: string
}

export const SGUE_CANVAS_VIEWBOX = '0 0 1400 820'
export const SGUE_CANVAS_WIDTH = 1400
export const SGUE_CANVAS_HEIGHT = 820

export const SGUE_CANVAS_DEFS = "<defs><pattern id=\"grid\" width=\"40\" height=\"40\" patternUnits=\"userSpaceOnUse\"><path d=\"M 40 0 L 0 0 0 40\" fill=\"none\" stroke=\"rgba(93,157,193,.15)\" stroke-width=\"1\"></path></pattern><filter id=\"device-status-red\" color-interpolation-filters=\"sRGB\"><feColorMatrix type=\"matrix\" values=\".45 .88 .17 0 .08 .10 .20 .04 0 0 .07 .14 .03 0 0 0 0 0 1 0\"></feColorMatrix></filter><filter id=\"device-status-green\" color-interpolation-filters=\"sRGB\"><feColorMatrix type=\"matrix\" values=\".08 .16 .03 0 0 .32 .63 .12 0 .05 .08 .16 .03 0 0 0 0 0 1 0\"></feColorMatrix></filter><filter id=\"device-status-yellow\" color-interpolation-filters=\"sRGB\"><feColorMatrix type=\"matrix\" values=\".32 .63 .12 0 .08 .28 .55 .10 0 .06 .03 .06 .01 0 0 0 0 0 1 0\"></feColorMatrix></filter><filter id=\"device-status-gray\" color-interpolation-filters=\"sRGB\"><feColorMatrix type=\"matrix\" values=\".299 .587 .114 0 0 .299 .587 .114 0 0 .299 .587 .114 0 0 0 0 0 1 0\"></feColorMatrix></filter></defs>"

export const SGUE_CANVAS_BACKDROP: SceneRect[] = [
  {
    "width": "1400",
    "height": "820",
    "fill": "#081225"
  },
  {
    "width": "1400",
    "height": "820",
    "fill": "url(#grid)"
  },
  {
    "x": "32.8",
    "y": "32.8",
    "width": "1334.4",
    "height": "754.4",
    "rx": "18",
    "fill": "rgba(8,18,34,.42)",
    "stroke": "rgba(82,142,177,.28)"
  }
]

/**
 * The three backdrop rects at the canvas size actually in use — the live app's
 * own `eA(e=1400,t=820)`: inset = 4% of the SHORTER side, clamped to the live
 * app's [18, 42] bounds, rounded to 2 decimals (1400×820 ⇒ 32.8, which is
 * exactly what `SGUE_CANVAS_BACKDROP` captured).
 * Recovered verbatim from the minified chunk
 * `.next/standalone/.next/static/chunks/03rxhdad51x3v.js` @65452, because a
 * regeneration of this file had dropped it (it is not part of scene.json).
 */
export function canvasBackdrop(
  width: number = SGUE_CANVAS_WIDTH,
  height: number = SGUE_CANVAS_HEIGHT,
): SceneRect[] {
  const inset = Math.min(42, Math.max(18, 0.04 * Math.min(width, height)))
  const round2 = (value: number) => Math.round(value * 100) / 100
  return [
    { width: String(width), height: String(height), fill: '#081225' },
    { width: String(width), height: String(height), fill: 'url(#grid)' },
    {
      x: String(round2(inset)),
      y: String(round2(inset)),
      width: String(round2(width - 2 * inset)),
      height: String(round2(height - 2 * inset)),
      rx: '18',
      fill: 'rgba(8,18,34,.42)',
      stroke: 'rgba(82,142,177,.28)',
    },
  ]
}

export const SGUE_CANVAS_DEVICES: SceneDevice[] = [
  {
    "id": "device-0",
    "transform": "rotate(0 215 225)",
    "rect": {
      "x": "156.5",
      "y": "153",
      "width": "117",
      "height": "135",
      "rx": "10",
      "fill": "transparent",
      "stroke": "transparent",
      "stroke-dasharray": "0",
      "pointer-events": "all"
    },
    "image": {
      "x": "140",
      "y": "150",
      "width": "150",
      "height": "150",
      "href": "data:image/svg+xml;utf8,%0A%20%20%20%20%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22160%22%20height%3D%22160%22%20viewBox%3D%220%200%20160%20160%22%3E%0A%20%20%20%20%20%20%3Cdefs%3E%0A%20%20%20%20%20%20%20%20%3Cfilter%20id%3D%22g%22%20x%3D%22-50%25%22%20y%3D%22-50%25%22%20width%3D%22200%25%22%20height%3D%22200%25%22%3E%3CfeGaussianBlur%20stdDeviation%3D%223%22%20result%3D%22b%22%2F%3E%3CfeMerge%3E%3CfeMergeNode%20in%3D%22b%22%2F%3E%3CfeMergeNode%20in%3D%22SourceGraphic%22%2F%3E%3C%2FfeMerge%3E%3C%2Ffilter%3E%0A%20%20%20%20%20%20%3C%2Fdefs%3E%0A%20%20%20%20%20%20%3Cg%20fill%3D%22rgba(10%2C37%2C58%2C.34)%22%20stroke%3D%22%2320d7ff%22%20stroke-width%3D%224%22%20filter%3D%22url(%23g)%22%3E%3Cellipse%20cx%3D%2280%22%20cy%3D%2234%22%20rx%3D%2250%22%20ry%3D%2218%22%2F%3E%3Cpath%20d%3D%22M30%2034v82c0%2010%2022%2018%2050%2018s50-8%2050-18V34%22%2F%3E%3Cellipse%20cx%3D%2280%22%20cy%3D%22116%22%20rx%3D%2250%22%20ry%3D%2218%22%2F%3E%3C%2Fg%3E%0A%20%20%20%20%3C%2Fsvg%3E%0A%20%20",
      "preserveAspectRatio": "xMidYMid meet"
    }
  },
  {
    "id": "device-1",
    "transform": "rotate(0 505 200)",
    "rect": {
      "x": "451",
      "y": "147.5",
      "width": "108",
      "height": "111",
      "rx": "10",
      "fill": "transparent",
      "stroke": "transparent",
      "stroke-dasharray": "0",
      "pointer-events": "all"
    },
    "image": {
      "x": "430",
      "y": "125",
      "width": "150",
      "height": "150",
      "href": "data:image/svg+xml;utf8,%0A%20%20%20%20%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22160%22%20height%3D%22160%22%20viewBox%3D%220%200%20160%20160%22%3E%0A%20%20%20%20%20%20%3Cdefs%3E%0A%20%20%20%20%20%20%20%20%3Cfilter%20id%3D%22g%22%20x%3D%22-50%25%22%20y%3D%22-50%25%22%20width%3D%22200%25%22%20height%3D%22200%25%22%3E%3CfeGaussianBlur%20stdDeviation%3D%223%22%20result%3D%22b%22%2F%3E%3CfeMerge%3E%3CfeMergeNode%20in%3D%22b%22%2F%3E%3CfeMergeNode%20in%3D%22SourceGraphic%22%2F%3E%3C%2FfeMerge%3E%3C%2Ffilter%3E%0A%20%20%20%20%20%20%3C%2Fdefs%3E%0A%20%20%20%20%20%20%3Cg%20fill%3D%22rgba(10%2C37%2C58%2C.34)%22%20stroke%3D%22%2320d7ff%22%20stroke-width%3D%224%22%20filter%3D%22url(%23g)%22%3E%3Cpath%20d%3D%22M34%2038h92l-16%2084H50z%22%2F%3E%3Cpath%20d%3D%22M50%2066h60M45%2092h70%22%2F%3E%3Ccircle%20cx%3D%2280%22%20cy%3D%22122%22%20r%3D%2210%22%2F%3E%3C%2Fg%3E%0A%20%20%20%20%3C%2Fsvg%3E%0A%20%20",
      "preserveAspectRatio": "xMidYMid meet"
    }
  },
  {
    "id": "device-2",
    "transform": "rotate(0 855 255)",
    "rect": {
      "x": "777",
      "y": "210",
      "width": "156",
      "height": "87",
      "rx": "10",
      "fill": "transparent",
      "stroke": "transparent",
      "stroke-dasharray": "0",
      "pointer-events": "all"
    },
    "image": {
      "x": "780",
      "y": "180",
      "width": "150",
      "height": "150",
      "href": "data:image/svg+xml;utf8,%0A%20%20%20%20%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22160%22%20height%3D%22160%22%20viewBox%3D%220%200%20160%20160%22%3E%0A%20%20%20%20%20%20%3Cdefs%3E%0A%20%20%20%20%20%20%20%20%3Cfilter%20id%3D%22g%22%20x%3D%22-50%25%22%20y%3D%22-50%25%22%20width%3D%22200%25%22%20height%3D%22200%25%22%3E%3CfeGaussianBlur%20stdDeviation%3D%223%22%20result%3D%22b%22%2F%3E%3CfeMerge%3E%3CfeMergeNode%20in%3D%22b%22%2F%3E%3CfeMergeNode%20in%3D%22SourceGraphic%22%2F%3E%3C%2FfeMerge%3E%3C%2Ffilter%3E%0A%20%20%20%20%20%20%3C%2Fdefs%3E%0A%20%20%20%20%20%20%3Cg%20fill%3D%22rgba(10%2C37%2C58%2C.34)%22%20stroke%3D%22%2320d7ff%22%20stroke-width%3D%224%22%20filter%3D%22url(%23g)%22%3E%3Crect%20x%3D%2224%22%20y%3D%2248%22%20width%3D%22112%22%20height%3D%2266%22%20rx%3D%228%22%2F%3E%3Cpath%20d%3D%22M36%2064h88M36%2082h88M36%20100h88%22%2F%3E%3Cpath%20d%3D%22M24%2081H8M152%2081h-16%22%2F%3E%3C%2Fg%3E%0A%20%20%20%20%3C%2Fsvg%3E%0A%20%20",
      "preserveAspectRatio": "xMidYMid meet"
    }
  },
  {
    "id": "device-3",
    "transform": "rotate(0 375 545)",
    "rect": {
      "x": "322.5",
      "y": "494",
      "width": "123",
      "height": "97.49999999999999",
      "rx": "10",
      "fill": "transparent",
      "stroke": "transparent",
      "stroke-dasharray": "0",
      "pointer-events": "all"
    },
    "image": {
      "x": "300",
      "y": "470",
      "width": "150",
      "height": "150",
      "href": "data:image/svg+xml;utf8,%0A%20%20%20%20%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22160%22%20height%3D%22160%22%20viewBox%3D%220%200%20160%20160%22%3E%0A%20%20%20%20%20%20%3Cdefs%3E%0A%20%20%20%20%20%20%20%20%3Cfilter%20id%3D%22g%22%20x%3D%22-50%25%22%20y%3D%22-50%25%22%20width%3D%22200%25%22%20height%3D%22200%25%22%3E%3CfeGaussianBlur%20stdDeviation%3D%223%22%20result%3D%22b%22%2F%3E%3CfeMerge%3E%3CfeMergeNode%20in%3D%22b%22%2F%3E%3CfeMergeNode%20in%3D%22SourceGraphic%22%2F%3E%3C%2FfeMerge%3E%3C%2Ffilter%3E%0A%20%20%20%20%20%20%3C%2Fdefs%3E%0A%20%20%20%20%20%20%3Cg%20fill%3D%22rgba(10%2C37%2C58%2C.34)%22%20stroke%3D%22%2320d7ff%22%20stroke-width%3D%224%22%20filter%3D%22url(%23g)%22%3E%3Ccircle%20cx%3D%2276%22%20cy%3D%2278%22%20r%3D%2238%22%2F%3E%3Cpath%20d%3D%22M76%2040v76M42%2078h68%22%2F%3E%3Cpath%20d%3D%22M112%2072h32v30h-34%22%2F%3E%3C%2Fg%3E%0A%20%20%20%20%3C%2Fsvg%3E%0A%20%20",
      "preserveAspectRatio": "xMidYMid meet"
    }
  },
  {
    "id": "device-4",
    "transform": "rotate(0 735 575)",
    "rect": {
      "x": "673.5",
      "y": "515",
      "width": "123",
      "height": "138",
      "rx": "10",
      "fill": "transparent",
      "stroke": "transparent",
      "stroke-dasharray": "0",
      "pointer-events": "all"
    },
    "image": {
      "x": "660",
      "y": "500",
      "width": "150",
      "height": "150",
      "href": "data:image/svg+xml;utf8,%0A%20%20%20%20%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22160%22%20height%3D%22160%22%20viewBox%3D%220%200%20160%20160%22%3E%0A%20%20%20%20%20%20%3Cdefs%3E%0A%20%20%20%20%20%20%20%20%3Cfilter%20id%3D%22g%22%20x%3D%22-50%25%22%20y%3D%22-50%25%22%20width%3D%22200%25%22%20height%3D%22200%25%22%3E%3CfeGaussianBlur%20stdDeviation%3D%223%22%20result%3D%22b%22%2F%3E%3CfeMerge%3E%3CfeMergeNode%20in%3D%22b%22%2F%3E%3CfeMergeNode%20in%3D%22SourceGraphic%22%2F%3E%3C%2FfeMerge%3E%3C%2Ffilter%3E%0A%20%20%20%20%20%20%3C%2Fdefs%3E%0A%20%20%20%20%20%20%3Cg%20fill%3D%22rgba(10%2C37%2C58%2C.34)%22%20stroke%3D%22%2320d7ff%22%20stroke-width%3D%224%22%20filter%3D%22url(%23g)%22%3E%3Cpath%20d%3D%22M48%2032h64v22l20%2016v54c0%2014-24%2026-52%2026s-52-12-52-26V70l20-16z%22%2F%3E%3Cpath%20d%3D%22M80%2058v72M48%2092h64%22%2F%3E%3Cpath%20d%3D%22M58%2030h44%22%2F%3E%3C%2Fg%3E%0A%20%20%20%20%3C%2Fsvg%3E%0A%20%20",
      "preserveAspectRatio": "xMidYMid meet"
    }
  },
  {
    "id": "device-5",
    "transform": "rotate(0 1105 530)",
    "rect": {
      "x": "1034.5",
      "y": "494",
      "width": "141",
      "height": "100.5",
      "rx": "10",
      "fill": "transparent",
      "stroke": "transparent",
      "stroke-dasharray": "0",
      "pointer-events": "all"
    },
    "image": {
      "x": "1030",
      "y": "455",
      "width": "150",
      "height": "150",
      "href": "data:image/svg+xml;utf8,%0A%20%20%20%20%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22160%22%20height%3D%22160%22%20viewBox%3D%220%200%20160%20160%22%3E%0A%20%20%20%20%20%20%3Cdefs%3E%0A%20%20%20%20%20%20%20%20%3Cfilter%20id%3D%22g%22%20x%3D%22-50%25%22%20y%3D%22-50%25%22%20width%3D%22200%25%22%20height%3D%22200%25%22%3E%3CfeGaussianBlur%20stdDeviation%3D%223%22%20result%3D%22b%22%2F%3E%3CfeMerge%3E%3CfeMergeNode%20in%3D%22b%22%2F%3E%3CfeMergeNode%20in%3D%22SourceGraphic%22%2F%3E%3C%2FfeMerge%3E%3C%2Ffilter%3E%0A%20%20%20%20%20%20%3C%2Fdefs%3E%0A%20%20%20%20%20%20%3Cg%20fill%3D%22rgba(10%2C37%2C58%2C.34)%22%20stroke%3D%22%2320d7ff%22%20stroke-width%3D%224%22%20filter%3D%22url(%23g)%22%3E%3Crect%20x%3D%2218%22%20y%3D%2256%22%20width%3D%22124%22%20height%3D%2254%22%20rx%3D%2210%22%2F%3E%3Ccircle%20cx%3D%2248%22%20cy%3D%22124%22%20r%3D%2214%22%2F%3E%3Ccircle%20cx%3D%22112%22%20cy%3D%22124%22%20r%3D%2214%22%2F%3E%3Cpath%20d%3D%22M36%2074h88M36%2092h88%22%2F%3E%3C%2Fg%3E%0A%20%20%20%20%3C%2Fsvg%3E%0A%20%20",
      "preserveAspectRatio": "xMidYMid meet"
    }
  },
  {
    "id": "ui-demo-0",
    "transform": "rotate(0 365 74)",
    "rect": {
      "x": "64",
      "y": "39",
      "width": "602",
      "height": "70",
      "rx": "10",
      "fill": "transparent",
      "stroke": "transparent",
      "stroke-dasharray": "0",
      "pointer-events": "all"
    },
    "image": {
      "x": "70",
      "y": "45",
      "width": "590",
      "height": "58",
      "href": "data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22590%22%20height%3D%2258%22%20viewBox%3D%220%200%20590%2058%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22ui-gradient%22%20gradientTransform%3D%22rotate(90%2C0.5%2C0.5)%22%3E%3Cstop%20stop-color%3D%22%231683ff%22%20stop-opacity%3D%221%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%2335d5ff%22%20stop-opacity%3D%221%22%2F%3E%3C%2FlinearGradient%3E%3Cfilter%20id%3D%22ui-shadow%22%20x%3D%22-50%25%22%20y%3D%22-50%25%22%20width%3D%22200%25%22%20height%3D%22200%25%22%3E%3CfeDropShadow%20dx%3D%220%22%20dy%3D%222%22%20stdDeviation%3D%224%22%20flood-color%3D%22%2335d5ff%22%20flood-opacity%3D%221%22%2F%3E%3C%2Ffilter%3E%3C%2Fdefs%3E%3Cg%20opacity%3D%221%22%3E%3Crect%20x%3D%221%22%20y%3D%221%22%20width%3D%22588%22%20height%3D%2256%22%20rx%3D%226%22%20fill%3D%22transparent%22%20fill-opacity%3D%221%22%20stroke%3D%22transparent%22%20stroke-opacity%3D%221%22%20stroke-width%3D%221%22%2F%3E%3Ctext%20x%3D%22295%22%20y%3D%2229%22%20text-anchor%3D%22middle%22%20dominant-baseline%3D%22central%22%20font-family%3D%22Microsoft%20YaHei%2CArial%2Csans-serif%22%20font-size%3D%2230%22%20font-weight%3D%22400%22%20letter-spacing%3D%220%22%20fill%3D%22%23d8eaff%22%20fill-opacity%3D%221%22%3E%3Ctspan%20x%3D%22295%22%20dy%3D%220%22%3E%E5%BE%AA%E7%8E%AF%E5%B7%A5%E8%89%BA%20%C2%B7%20%E7%BB%BC%E5%90%88%E7%9B%91%E6%8E%A7%3C%2Ftspan%3E%3C%2Ftext%3E%3C%2Fg%3E%3C%2Fsvg%3E",
      "preserveAspectRatio": "xMidYMid meet"
    }
  },
  {
    "id": "ui-demo-1",
    "transform": "rotate(0 1162.5 180)",
    "rect": {
      "x": "1024",
      "y": "129",
      "width": "277",
      "height": "102",
      "rx": "10",
      "fill": "transparent",
      "stroke": "transparent",
      "stroke-dasharray": "0",
      "pointer-events": "all"
    },
    "image": {
      "x": "1030",
      "y": "135",
      "width": "265",
      "height": "90",
      "href": "data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22265%22%20height%3D%2290%22%20viewBox%3D%220%200%20265%2090%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22ui-gradient%22%20gradientTransform%3D%22rotate(90%2C0.5%2C0.5)%22%3E%3Cstop%20stop-color%3D%22%231683ff%22%20stop-opacity%3D%221%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%2335d5ff%22%20stop-opacity%3D%221%22%2F%3E%3C%2FlinearGradient%3E%3Cfilter%20id%3D%22ui-shadow%22%20x%3D%22-50%25%22%20y%3D%22-50%25%22%20width%3D%22200%25%22%20height%3D%22200%25%22%3E%3CfeDropShadow%20dx%3D%220%22%20dy%3D%222%22%20stdDeviation%3D%224%22%20flood-color%3D%22%2335d5ff%22%20flood-opacity%3D%221%22%2F%3E%3C%2Ffilter%3E%3C%2Fdefs%3E%3Cg%20opacity%3D%221%22%3E%3Crect%20x%3D%221%22%20y%3D%221%22%20width%3D%22263%22%20height%3D%2288%22%20rx%3D%228%22%20fill%3D%22%23112a45%22%20fill-opacity%3D%221%22%20stroke%3D%22%23365f8c%22%20stroke-opacity%3D%221%22%20stroke-width%3D%221%22%2F%3E%3Ctext%20x%3D%22132.5%22%20y%3D%2245%22%20text-anchor%3D%22middle%22%20dominant-baseline%3D%22central%22%20font-family%3D%22Microsoft%20YaHei%2CArial%2Csans-serif%22%20font-size%3D%2221%22%20font-weight%3D%22400%22%20letter-spacing%3D%220%22%20fill%3D%22%239ec8ff%22%20fill-opacity%3D%221%22%3E%3Ctspan%20x%3D%22132.5%22%20dy%3D%220%22%3E%E5%87%BA%E5%8F%A3%E5%8E%8B%E5%8A%9B%20%200.42%20MPa%3C%2Ftspan%3E%3C%2Ftext%3E%3C%2Fg%3E%3C%2Fsvg%3E",
      "preserveAspectRatio": "xMidYMid meet"
    }
  },
  {
    "id": "ui-demo-2",
    "transform": "rotate(0 1162.5 285)",
    "rect": {
      "x": "1024",
      "y": "234",
      "width": "277",
      "height": "102",
      "rx": "10",
      "fill": "transparent",
      "stroke": "transparent",
      "stroke-dasharray": "0",
      "pointer-events": "all"
    },
    "image": {
      "x": "1030",
      "y": "240",
      "width": "265",
      "height": "90",
      "href": "data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22265%22%20height%3D%2290%22%20viewBox%3D%220%200%20265%2090%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22ui-gradient%22%20gradientTransform%3D%22rotate(90%2C0.5%2C0.5)%22%3E%3Cstop%20stop-color%3D%22%231683ff%22%20stop-opacity%3D%221%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%2335d5ff%22%20stop-opacity%3D%221%22%2F%3E%3C%2FlinearGradient%3E%3Cfilter%20id%3D%22ui-shadow%22%20x%3D%22-50%25%22%20y%3D%22-50%25%22%20width%3D%22200%25%22%20height%3D%22200%25%22%3E%3CfeDropShadow%20dx%3D%220%22%20dy%3D%222%22%20stdDeviation%3D%224%22%20flood-color%3D%22%2335d5ff%22%20flood-opacity%3D%221%22%2F%3E%3C%2Ffilter%3E%3C%2Fdefs%3E%3Cg%20opacity%3D%221%22%3E%3Crect%20x%3D%221%22%20y%3D%221%22%20width%3D%22263%22%20height%3D%2288%22%20rx%3D%228%22%20fill%3D%22%23112a45%22%20fill-opacity%3D%221%22%20stroke%3D%22%23365f8c%22%20stroke-opacity%3D%221%22%20stroke-width%3D%221%22%2F%3E%3Ctext%20x%3D%22132.5%22%20y%3D%2245%22%20text-anchor%3D%22middle%22%20dominant-baseline%3D%22central%22%20font-family%3D%22Microsoft%20YaHei%2CArial%2Csans-serif%22%20font-size%3D%2220%22%20font-weight%3D%22400%22%20letter-spacing%3D%220%22%20fill%3D%22%239ec8ff%22%20fill-opacity%3D%221%22%3E%3Ctspan%20x%3D%22132.5%22%20dy%3D%220%22%3E%E5%BE%AA%E7%8E%AF%E6%B5%81%E9%87%8F%20%20128%20m%C2%B3%2Fh%3C%2Ftspan%3E%3C%2Ftext%3E%3C%2Fg%3E%3C%2Fsvg%3E",
      "preserveAspectRatio": "xMidYMid meet"
    }
  },
  {
    "id": "ui-demo-3",
    "transform": "rotate(0 1162.5 373)",
    "rect": {
      "x": "1074",
      "y": "343",
      "width": "177",
      "height": "60",
      "rx": "10",
      "fill": "transparent",
      "stroke": "transparent",
      "stroke-dasharray": "0",
      "pointer-events": "all"
    },
    "image": {
      "x": "1080",
      "y": "349",
      "width": "165",
      "height": "48",
      "href": "data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22165%22%20height%3D%2248%22%20viewBox%3D%220%200%20165%2048%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22ui-gradient%22%20gradientTransform%3D%22rotate(90%2C0.5%2C0.5)%22%3E%3Cstop%20stop-color%3D%22%231683ff%22%20stop-opacity%3D%221%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%2335d5ff%22%20stop-opacity%3D%221%22%2F%3E%3C%2FlinearGradient%3E%3Cfilter%20id%3D%22ui-shadow%22%20x%3D%22-50%25%22%20y%3D%22-50%25%22%20width%3D%22200%25%22%20height%3D%22200%25%22%3E%3CfeDropShadow%20dx%3D%220%22%20dy%3D%222%22%20stdDeviation%3D%224%22%20flood-color%3D%22%2335d5ff%22%20flood-opacity%3D%221%22%2F%3E%3C%2Ffilter%3E%3C%2Fdefs%3E%3Cg%20opacity%3D%221%22%3E%3Crect%20x%3D%221%22%20y%3D%221%22%20width%3D%22163%22%20height%3D%2246%22%20rx%3D%226%22%20fill%3D%22%23245dc0%22%20fill-opacity%3D%221%22%20stroke%3D%22%23588cf0%22%20stroke-opacity%3D%221%22%20stroke-width%3D%221%22%2F%3E%3Ctext%20x%3D%2282.5%22%20y%3D%2224%22%20text-anchor%3D%22middle%22%20dominant-baseline%3D%22central%22%20font-family%3D%22Microsoft%20YaHei%2CArial%2Csans-serif%22%20font-size%3D%2220%22%20font-weight%3D%22400%22%20letter-spacing%3D%220%22%20fill%3D%22%23ffffff%22%20fill-opacity%3D%221%22%3E%3Ctspan%20x%3D%2282.5%22%20dy%3D%220%22%3E%E8%AE%BE%E5%A4%87%E8%AF%A6%E6%83%85%3C%2Ftspan%3E%3C%2Ftext%3E%3C%2Fg%3E%3C%2Fsvg%3E",
      "preserveAspectRatio": "xMidYMid meet"
    }
  },
  {
    "id": "ui-demo-4",
    "transform": "rotate(0 745 738)",
    "rect": {
      "x": "394",
      "y": "712",
      "width": "702",
      "height": "52",
      "rx": "10",
      "fill": "transparent",
      "stroke": "transparent",
      "stroke-dasharray": "0",
      "pointer-events": "all"
    },
    "image": {
      "x": "400",
      "y": "718",
      "width": "690",
      "height": "40",
      "href": "data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22690%22%20height%3D%2240%22%20viewBox%3D%220%200%20690%2040%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22ui-gradient%22%20gradientTransform%3D%22rotate(90%2C0.5%2C0.5)%22%3E%3Cstop%20stop-color%3D%22%231683ff%22%20stop-opacity%3D%221%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%2335d5ff%22%20stop-opacity%3D%221%22%2F%3E%3C%2FlinearGradient%3E%3Cfilter%20id%3D%22ui-shadow%22%20x%3D%22-50%25%22%20y%3D%22-50%25%22%20width%3D%22200%25%22%20height%3D%22200%25%22%3E%3CfeDropShadow%20dx%3D%220%22%20dy%3D%222%22%20stdDeviation%3D%224%22%20flood-color%3D%22%2335d5ff%22%20flood-opacity%3D%221%22%2F%3E%3C%2Ffilter%3E%3C%2Fdefs%3E%3Cg%20opacity%3D%221%22%3E%3Crect%20x%3D%221%22%20y%3D%221%22%20width%3D%22688%22%20height%3D%2238%22%20rx%3D%226%22%20fill%3D%22transparent%22%20fill-opacity%3D%221%22%20stroke%3D%22transparent%22%20stroke-opacity%3D%221%22%20stroke-width%3D%221%22%2F%3E%3Ctext%20x%3D%22345%22%20y%3D%2220%22%20text-anchor%3D%22middle%22%20dominant-baseline%3D%22central%22%20font-family%3D%22Microsoft%20YaHei%2CArial%2Csans-serif%22%20font-size%3D%2217%22%20font-weight%3D%22400%22%20letter-spacing%3D%220%22%20fill%3D%22%237794b6%22%20fill-opacity%3D%221%22%3E%3Ctspan%20x%3D%22345%22%20dy%3D%220%22%3E%E7%A4%BA%E4%BE%8B%E7%94%BB%E9%9D%A2%20%C2%B7%20%E6%95%B0%E6%8D%AE%E4%BB%85%E4%BD%9C%20UI%20%E5%B1%95%E7%A4%BA%EF%BC%8C%E5%8F%AF%E5%8F%8C%E5%87%BB%E4%BF%AE%E6%94%B9%E6%96%87%E5%AD%97%3C%2Ftspan%3E%3C%2Ftext%3E%3C%2Fg%3E%3C%2Fsvg%3E",
      "preserveAspectRatio": "xMidYMid meet"
    }
  }
]

export const SGUE_CANVAS_PIPES: ScenePipe[] = [
  {
    "selected": true,
    "cls": "pipe selected",
    "paths": [
      {
        "d": "M 215 225 L 347.5 225 Q 360 225 360 212.5 L 360 212.5 Q 360 200 372.5 200 L 505 200",
        "fill": "none",
        "stroke": "#18c7e8",
        "stroke-width": "9",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "anim": {
          "name": "none",
          "duration": "0s",
          "timing": "ease",
          "iterations": "1",
          "dasharray": "none"
        }
      },
      {
        "d": "M 215 225 L 347.5 225 Q 360 225 360 212.5 L 360 212.5 Q 360 200 372.5 200 L 505 200",
        "fill": "none",
        "stroke": "#18c7e8",
        "stroke-width": "5.58",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "opacity": ".44",
        "stroke-dasharray": "100 0",
        "anim": {
          "name": "none",
          "duration": "0s",
          "timing": "ease",
          "iterations": "1",
          "dasharray": "100px, 0px"
        }
      },
      {
        "d": "M 215 225 L 347.5 225 Q 360 225 360 212.5 L 360 212.5 Q 360 200 372.5 200 L 505 200",
        "fill": "none",
        "stroke": "#64f0ff",
        "stroke-width": "4.95",
        "stroke-linecap": "round",
        "opacity": "1",
        "stroke-dasharray": "22 24",
        "class": "flow",
        "anim": {
          "name": "pipe-flow",
          "duration": "1s",
          "timing": "linear",
          "iterations": "infinite",
          "dasharray": "22px, 24px"
        }
      },
      {
        "d": "M 215 225 L 347.5 225 Q 360 225 360 212.5 L 360 212.5 Q 360 200 372.5 200 L 505 200",
        "fill": "none",
        "stroke": "#64f0ff",
        "stroke-width": "2.079",
        "stroke-linecap": "round",
        "opacity": "0.64",
        "stroke-dasharray": "1 32",
        "class": "flow pipe-arrow-flow",
        "anim": {
          "name": "pipe-flow",
          "duration": "1.3s",
          "timing": "linear",
          "iterations": "infinite",
          "dasharray": "1px, 32px"
        }
      },
      {
        "d": "M 215 225 L 347.5 225 Q 360 225 360 212.5 L 360 212.5 Q 360 200 372.5 200 L 505 200",
        "fill": "none",
        "stroke-width": "2",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "class": "pipe-selection-outline",
        "anim": {
          "name": "none",
          "duration": "0s",
          "timing": "ease",
          "iterations": "1",
          "dasharray": "7px, 6px"
        }
      }
    ],
    "innerOpacity": null,
    "innerChildren": [
      {
        "tag": "g",
        "cls": null,
        "attrs": {
          "opacity": "1"
        }
      },
      {
        "tag": "path",
        "cls": "flow",
        "attrs": {
          "d": "M 215 225 L 347.5 225 Q 360 225 360 212.5 L 360 212.5 Q 360 200 372.5 200 L 505 200",
          "fill": "none",
          "stroke": "#64f0ff",
          "stroke-width": "4.95",
          "stroke-linecap": "round",
          "opacity": "1",
          "stroke-dasharray": "22 24",
          "class": "flow"
        }
      },
      {
        "tag": "path",
        "cls": "flow pipe-arrow-flow",
        "attrs": {
          "d": "M 215 225 L 347.5 225 Q 360 225 360 212.5 L 360 212.5 Q 360 200 372.5 200 L 505 200",
          "fill": "none",
          "stroke": "#64f0ff",
          "stroke-width": "2.079",
          "stroke-linecap": "round",
          "opacity": "0.64",
          "stroke-dasharray": "1 32",
          "class": "flow pipe-arrow-flow"
        }
      }
    ]
  },
  {
    "selected": false,
    "cls": "pipe",
    "paths": [
      {
        "d": "M 505 200 L 658 200 Q 680 200 680 222 L 680 233 Q 680 255 702 255 L 855 255",
        "fill": "none",
        "stroke": "#ffad1f",
        "stroke-width": "7",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "anim": {
          "name": "none",
          "duration": "0s",
          "timing": "ease",
          "iterations": "1",
          "dasharray": "none"
        }
      },
      {
        "d": "M 505 200 L 658 200 Q 680 200 680 222 L 680 233 Q 680 255 702 255 L 855 255",
        "fill": "none",
        "stroke": "#ffad1f",
        "stroke-width": "4.34",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "opacity": ".44",
        "stroke-dasharray": "72 28",
        "anim": {
          "name": "none",
          "duration": "0s",
          "timing": "ease",
          "iterations": "1",
          "dasharray": "72px, 28px"
        }
      },
      {
        "d": "M 505 200 L 658 200 Q 680 200 680 222 L 680 233 Q 680 255 702 255 L 855 255",
        "fill": "none",
        "stroke": "#ffd27a",
        "stroke-width": "3.8500000000000005",
        "stroke-linecap": "round",
        "opacity": "1",
        "stroke-dasharray": "12 30",
        "class": "flow",
        "anim": {
          "name": "pipe-flow",
          "duration": "0.8s",
          "timing": "linear",
          "iterations": "infinite",
          "dasharray": "12px, 30px"
        }
      },
      {
        "d": "M 505 200 L 658 200 Q 680 200 680 222 L 680 233 Q 680 255 702 255 L 855 255",
        "fill": "none",
        "stroke": "#ffd27a",
        "stroke-width": "1.6170000000000002",
        "stroke-linecap": "round",
        "opacity": "0.64",
        "stroke-dasharray": "1 32",
        "class": "flow pipe-arrow-flow",
        "anim": {
          "name": "pipe-flow",
          "duration": "1.04s",
          "timing": "linear",
          "iterations": "infinite",
          "dasharray": "1px, 32px"
        }
      }
    ],
    "innerOpacity": null,
    "innerChildren": [
      {
        "tag": "g",
        "cls": null,
        "attrs": {
          "opacity": "1"
        }
      },
      {
        "tag": "path",
        "cls": "flow",
        "attrs": {
          "d": "M 505 200 L 658 200 Q 680 200 680 222 L 680 233 Q 680 255 702 255 L 855 255",
          "fill": "none",
          "stroke": "#ffd27a",
          "stroke-width": "3.8500000000000005",
          "stroke-linecap": "round",
          "opacity": "1",
          "stroke-dasharray": "12 30",
          "class": "flow"
        }
      },
      {
        "tag": "path",
        "cls": "flow pipe-arrow-flow",
        "attrs": {
          "d": "M 505 200 L 658 200 Q 680 200 680 222 L 680 233 Q 680 255 702 255 L 855 255",
          "fill": "none",
          "stroke": "#ffd27a",
          "stroke-width": "1.6170000000000002",
          "stroke-linecap": "round",
          "opacity": "0.64",
          "stroke-dasharray": "1 32",
          "class": "flow pipe-arrow-flow"
        }
      }
    ]
  },
  {
    "selected": false,
    "cls": "pipe",
    "paths": [
      {
        "d": "M 375 545 L 540 545 Q 555 545 555 560 L 555 560 Q 555 575 570 575 L 735 575",
        "fill": "none",
        "stroke": "#ff584a",
        "stroke-width": "8",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "anim": {
          "name": "none",
          "duration": "0s",
          "timing": "ease",
          "iterations": "1",
          "dasharray": "none"
        }
      },
      {
        "d": "M 375 545 L 540 545 Q 555 545 555 560 L 555 560 Q 555 575 570 575 L 735 575",
        "fill": "none",
        "stroke": "#ff584a",
        "stroke-width": "4.96",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "opacity": ".44",
        "stroke-dasharray": "62 38",
        "anim": {
          "name": "none",
          "duration": "0s",
          "timing": "ease",
          "iterations": "1",
          "dasharray": "62px, 38px"
        }
      },
      {
        "d": "M 375 545 L 540 545 Q 555 545 555 560 L 555 560 Q 555 575 570 575 L 735 575",
        "fill": "none",
        "stroke": "#ffaaa2",
        "stroke-width": "4.4",
        "stroke-linecap": "round",
        "opacity": "1",
        "stroke-dasharray": "16 36",
        "class": "flow",
        "anim": {
          "name": "pipe-flow",
          "duration": "1.16279s",
          "timing": "linear",
          "iterations": "infinite",
          "dasharray": "16px, 36px"
        }
      },
      {
        "d": "M 375 545 L 540 545 Q 555 545 555 560 L 555 560 Q 555 575 570 575 L 735 575",
        "fill": "none",
        "stroke": "#ffaaa2",
        "stroke-width": "1.848",
        "stroke-linecap": "round",
        "opacity": "0.64",
        "stroke-dasharray": "1 32",
        "class": "flow pipe-arrow-flow",
        "anim": {
          "name": "pipe-flow",
          "duration": "1.51163s",
          "timing": "linear",
          "iterations": "infinite",
          "dasharray": "1px, 32px"
        }
      }
    ],
    "innerOpacity": null,
    "innerChildren": [
      {
        "tag": "g",
        "cls": null,
        "attrs": {
          "opacity": "1"
        }
      },
      {
        "tag": "path",
        "cls": "flow",
        "attrs": {
          "d": "M 375 545 L 540 545 Q 555 545 555 560 L 555 560 Q 555 575 570 575 L 735 575",
          "fill": "none",
          "stroke": "#ffaaa2",
          "stroke-width": "4.4",
          "stroke-linecap": "round",
          "opacity": "1",
          "stroke-dasharray": "16 36",
          "class": "flow"
        }
      },
      {
        "tag": "path",
        "cls": "flow pipe-arrow-flow",
        "attrs": {
          "d": "M 375 545 L 540 545 Q 555 545 555 560 L 555 560 Q 555 575 570 575 L 735 575",
          "fill": "none",
          "stroke": "#ffaaa2",
          "stroke-width": "1.848",
          "stroke-linecap": "round",
          "opacity": "0.64",
          "stroke-dasharray": "1 32",
          "class": "flow pipe-arrow-flow"
        }
      }
    ]
  },
  {
    "selected": false,
    "cls": "pipe",
    "paths": [
      {
        "d": "M 735 575 L 898 575 Q 920 575 920 553 L 920 552 Q 920 530 942 530 L 1105 530",
        "fill": "none",
        "stroke": "#18c7e8",
        "stroke-width": "9",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "anim": {
          "name": "none",
          "duration": "0s",
          "timing": "ease",
          "iterations": "1",
          "dasharray": "none"
        }
      },
      {
        "d": "M 735 575 L 898 575 Q 920 575 920 553 L 920 552 Q 920 530 942 530 L 1105 530",
        "fill": "none",
        "stroke": "#18c7e8",
        "stroke-width": "5.58",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "opacity": ".44",
        "stroke-dasharray": "100 0",
        "anim": {
          "name": "none",
          "duration": "0s",
          "timing": "ease",
          "iterations": "1",
          "dasharray": "100px, 0px"
        }
      },
      {
        "d": "M 735 575 L 898 575 Q 920 575 920 553 L 920 552 Q 920 530 942 530 L 1105 530",
        "fill": "none",
        "stroke": "#64f0ff",
        "stroke-width": "4.95",
        "stroke-linecap": "round",
        "opacity": "1",
        "stroke-dasharray": "22 24",
        "class": "flow",
        "anim": {
          "name": "pipe-flow",
          "duration": "1s",
          "timing": "linear",
          "iterations": "infinite",
          "dasharray": "22px, 24px"
        }
      },
      {
        "d": "M 735 575 L 898 575 Q 920 575 920 553 L 920 552 Q 920 530 942 530 L 1105 530",
        "fill": "none",
        "stroke": "#64f0ff",
        "stroke-width": "2.079",
        "stroke-linecap": "round",
        "opacity": "0.64",
        "stroke-dasharray": "1 32",
        "class": "flow pipe-arrow-flow",
        "anim": {
          "name": "pipe-flow",
          "duration": "1.3s",
          "timing": "linear",
          "iterations": "infinite",
          "dasharray": "1px, 32px"
        }
      }
    ],
    "innerOpacity": null,
    "innerChildren": [
      {
        "tag": "g",
        "cls": null,
        "attrs": {
          "opacity": "1"
        }
      },
      {
        "tag": "path",
        "cls": "flow",
        "attrs": {
          "d": "M 735 575 L 898 575 Q 920 575 920 553 L 920 552 Q 920 530 942 530 L 1105 530",
          "fill": "none",
          "stroke": "#64f0ff",
          "stroke-width": "4.95",
          "stroke-linecap": "round",
          "opacity": "1",
          "stroke-dasharray": "22 24",
          "class": "flow"
        }
      },
      {
        "tag": "path",
        "cls": "flow pipe-arrow-flow",
        "attrs": {
          "d": "M 735 575 L 898 575 Q 920 575 920 553 L 920 552 Q 920 530 942 530 L 1105 530",
          "fill": "none",
          "stroke": "#64f0ff",
          "stroke-width": "2.079",
          "stroke-linecap": "round",
          "opacity": "0.64",
          "stroke-dasharray": "1 32",
          "class": "flow pipe-arrow-flow"
        }
      }
    ]
  }
]

export const SGUE_CANVAS_TEXTS: SceneText[] = [
  {
    "attrs": {
      "x": "225.28",
      "y": "215.72"
    },
    "content": "1"
  },
  {
    "attrs": {
      "x": "347.28",
      "y": "203.22"
    },
    "content": "2"
  },
  {
    "attrs": {
      "x": "393.28",
      "y": "203.22"
    },
    "content": "3"
  },
  {
    "attrs": {
      "x": "515.28",
      "y": "190.72"
    },
    "content": "4"
  }
]

/** The cyan outline the live page draws around the selected pipe. */
export interface SceneSelection {
  d: string
  stroke: string
  strokeWidth: string
  /** `7px, 6px` — the outline is dashed, not solid. */
  strokeDasharray: string
  filter: string
  opacity: string
}

export const SGUE_CANVAS_SELECTION: SceneSelection | null = {
  "d": "M 215 225 L 347.5 225 Q 360 225 360 212.5 L 360 212.5 Q 360 200 372.5 200 L 505 200",
  "stroke": "rgb(40, 223, 255)",
  "strokeWidth": "2px",
  "strokeDasharray": "7px, 6px",
  "filter": "drop-shadow(rgba(40, 223, 255, 0.55) 0px 0px 6px)",
  "opacity": "0.95"
}

/**
 * The live stylesheet animates the flowing pipe layers with this single rule:
 * `@keyframes pipe-flow { 100% { stroke-dashoffset: -92px; } }`.
 * Each pipe carries its own duration (1s / 0.8s / 1.16s …) on the elements.
 */
export const SGUE_PIPE_FLOW_KEYFRAMES =
  '@keyframes pipe-flow { 100% { stroke-dashoffset: -92px; } }'
