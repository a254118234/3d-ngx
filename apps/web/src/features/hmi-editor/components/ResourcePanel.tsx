"use client";


import { TbInput } from "@/components/TbFields";
import {
  EgLayoutGrid as LayoutGrid,
  EgSearch as Search,
  EgStar as Star,
  EgUpload as Upload,
} from "@/icons/energy-glyph";
import { useCallback, useRef, useSyncExternalStore, type ChangeEvent } from "react";
import { createPortal } from "react-dom";

import {
  SGUE_CATEGORY_TABS,
  SGUE_TOTAL_ASSETS,
  assetsForTab,
  type SgueAsset,
} from "@idt/hmi-core/assets";

import { nextObjectId, statusAdded } from "@idt/hmi-core/model";
import { assetIntrinsicSize, assetObject, inlineAssetBitmap } from "@idt/hmi-core/asset-object";
import { DECLARED_BOX_RATIO_GATE_PCT, fitIntoBox, probeNaturalSize } from "@idt/hmi-core/asset-fit";
import { resolveSgueRuntimeAssetUrl } from "@idt/hmi-core/ui-render";

import { AssetCard } from "./AssetCard";
import { useStudio } from "./StudioContext";
// 批57：落点错开沿用「复制步距」的同一套语言（尺寸 ＋ 24 间隙）⇒ 直接复用既有常量，
// ⛔ 不新造常量、⛔ 不改它的值（定义见 useCanvasEditing.ts:118）。
import { DUPLICATE_OFFSET } from "./useCanvasEditing";

const noopSubscribe = () => () => {};
function useStudioHost(): HTMLElement | null {
  return useSyncExternalStore(
    noopSubscribe,
    () => document.querySelector<HTMLElement>("main.studio"),
    () => null,
  );
}

/**
 * 上传自己的图片 — 落盒尺寸的**兜底值**，只在位图尺寸探测失败时用。
 *
 * ⚠ 口径变更（2026-10-04，用户指定）—— 这里是**主动改进**，不是「补齐活站行为」：
 * 活站把上传的位图**硬写**进一个固定 280×180 的盒子。逐字证据：活站 bundle
 * `@447753` = `props:{src:e, w:280, h:180, fill:'transparent', stroke:'transparent'}`
 * （无 `naturalWidth`），`behavior/FACTS.md:131` 与 tester-ui-4 存档同值；SVG 包装里
 * `<image … width="280" height="180" preserveAspectRatio="none">` ⇒ 任意比例的图都被
 * **拉伸压扁**。
 *
 * 用户实测：上传 `减去 4.png`（880×1203）后画布对象与属性面板都读成 280×180、图像
 * 失真，要求「按原图尺寸/比例进来」。故本文件**不再**照抄活站的固定盒。
 * 活站硬写 280×180 → 我们按原图尺寸（2026-10-04 用户指定）。
 */
const UPLOAD_FALLBACK_BOX = { width: 280, height: 180 } as const;

/**
 * 位图尺寸探测。`null` = 探测失败（解码失败 / 尺寸非正 / 非位图）⇒ 调用方走兜底。
 *
 * 批56：实现收敛到共用件 `@/lib/sgue/asset-fit` 的 `probeNaturalSize`（同一式样：
 * `new Image()` ＋ `naturalWidth/naturalHeight`，⛔ 不用 `fetch`/`DOMParser`、⛔ 不加依赖）。
 */
function probeImageSize(src: string): Promise<{ width: number; height: number } | null> {
  return probeNaturalSize(src);
}

/**
 * 上传图落盒规则（2026-10-04 用户指定：批49 定「按原图尺寸」、**批53 追加象限上限**；
 * 纯函数、无副作用）：
 *
 *   ① 测得原尺寸且**放得进**画布（宽 ≤ 画布宽 **且** 高 ≤ 画布高，**等号也算放得进**）
 *      ⇒ 原像素原样：⛔ 不放大、⛔ 也不缩。1500×800 这类中等图不受象限上限影响。
 *   ② **放不进** ⇒ 等比缩到「不超出画布、且初始最多只占画布的一个象限」
 *      （象限框 = `canvasW/2 × canvasH/2`；1920×1080 ⇒ 960×540。象限框 ⊂ 画布
 *      ⇒ ② 自动不超出画布）：`scale = Math.min(1, boxW/nw, boxH/nh)`，宽高取整。
 *   ③ 探测失败 ⇒ 兜底 280×180（由调用方 `console.warn`，⛔ 不静默）。
 *
 * ⛔ 绝不压扁：② 里两个方向共用**同一个** `scale` ⇒ **结构上不可能**改变宽高比；残差只来自
 * `Math.round` 的 ≤1 像素级取整（长边被舍到 5px 量级时相对误差才会到 4%，如 2000×10 ⇒ 960×5）。
 *
 * 用户口径（2026-10-04 逐字）：「图片比画幅还大时…在保持原图同比例的前提下，缩小到能塞进画布
 * 里面；缩放上限：最大只占画布的 4 分之 1；剩下的尺寸我自己后面手动调」，
 * 判据＝「图片不超出画布、比例不变、初始最多占画布 1/4」。
 */
function fitUploadBox(
  intrinsic: { width: number; height: number } | null,
  canvasW: number,
  canvasH: number,
): { width: number; height: number } {
  if (!intrinsic) return UPLOAD_FALLBACK_BOX;
  // ①放得进（含等号）：原像素，⛔ 不缩也不放大。**必须早返回** —— ② 的象限框比整画布小，
  // 中等图（如 1500×800）若落进 ② 会被无谓缩成 750×400。
  if (intrinsic.width <= canvasW && intrinsic.height <= canvasH) {
    return { width: intrinsic.width, height: intrinsic.height };
  }
  // ②放不进：等比缩进「画布的一个象限」（批56：几何收敛到共用件 `fitIntoBox`，
  // 行为须与批53 逐值相同 —— 早返回已排除 `scale > 1` 的情形，故此处不再显式写 `1`）。
  // ⛔ 入口① 传 `ratioGatePct = 0`＝**不过 1% 门**：象限框是合成盒、没有版式意图语义，
  // 且必须与批53 的读数逐值一致（门只作用于入口②③ 的**声明盒**）。
  return fitIntoBox(intrinsic, { width: canvasW / 2, height: canvasH / 2 }) ?? UPLOAD_FALLBACK_BOX;
}

/** 画布上的一个轴对齐包围盒（批57 落点试探用）。 */
type PlacementBox = { x: number; y: number; width: number; height: number };

/**
 * 落点试探的最大档数（批57 卡面给定：最多 24 档）。
 *
 * ⚠ 这不是「新造的间隙常量」：**步距**语言复用既有的
 * `Math.ceil(Math.max(宽, 高)) + DUPLICATE_OFFSET`（与复制步距 `duplicateStep`
 * 同式，`DUPLICATE_OFFSET` 值仍是 24、⛔ 未改）。本常量只是循环上限。
 */
const UPLOAD_PLACE_TRIES = 24;

/**
 * 严格相交 —— **边贴边不算相交**（批57 卡面口径）。两个盒子都是画布坐标下的
 * 轴对齐包围盒（对象的 `x/y/width/height`）。
 */
function boxesOverlap(a: PlacementBox, b: PlacementBox): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/**
 * The library entry an upload produces, in the live loader's own shape
 * (`ko(e) = {kind:e.kind, ...e.props}`, bundle @417134). Measured on the live
 * save (tester-ui-4): the ui block of an uploaded bitmap is
 *
 *   {opacity:1, fillAlpha:100, strokeAlpha:100, textColorAlpha:100,
 *    fontFamily:`Microsoft YaHei,Arial,sans-serif`, fontWeight:400,
 *    textAlign:`center`, letterSpacing:0, kind:`image`,
 *    src:`data:image/png;base64,…`, w:280, h:180,
 *    fill:`transparent`, stroke:`transparent`}
 *
 * i.e. the eight defaults + `kind` + props in exactly this key order. The
 * object's own `src` is then `uiDataUrl(ui, w, h)` — the SVG wrapper the live
 * site stores (1,929 characters for a 724 B PNG at 280×180), not the raw bitmap.
 * ⚠ 2026-10-04: the `w:280, h:180` in that measurement is the live site's
 * HARD-CODED box; `w`/`h` now come from the measured bitmap (`fitUploadBox`, which
 * also caps an oversized upload at one canvas quadrant — see its doc comment).
 * The KEY ORDER and every other value above are unchanged.
 *
 * `name` is the FILE NAME (`upload-320x180.png`): the live status bar and the
 * layer row both show it, so 已添加 X and UIupload-320x180.png come out right.
 * `category` is inert here — `kind` is explicit, so `uiKindForAsset` never runs.
 */
function uploadAsset(
  name: string,
  src: string,
  size: { width: number; height: number },
): SgueAsset {
  return {
    id: `upload-${name}`,
    name,
    category: "图标",
    action: "add",
    src,
    title: name,
    kind: "image",
    props: {
      src,
      w: size.width,
      h: size.height,
      fill: "transparent",
      stroke: "transparent",
    },
  };
}

/**
 * A backdrop swap is announced on its own line — the live `rn` ends with
 * (bundle @446131):
 *
 *   u(e.kind === `background` ? `画布背景已切换为 ${e.name}` : `已添加 ${e.name}`)
 *
 * so 背景 never reuses 已添加. `StudioStatus` carries the same string for the
 * derivation that covers the drag-and-drop path; this copy is what the card
 * CLICK path writes directly (deliberately duplicated, like `useStudioHost`).
 */
const statusBackground = (name: string): string => `画布背景已切换为 ${name}`;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
}

/**
 * `hidden` is the NATIVE attribute, forwarded to the `<aside>` root — not a
 * Tailwind `display:none` utility. The shell keeps all four libraries MOUNTED
 * and hides the inactive ones exactly the way the live page does, which is what
 * lets the four file inputs stay resident under `main.studio` (P2-10 / FACTS C8).
 */
export function ResourcePanel({ hidden }: { hidden?: boolean } = {}) {
  const { category, setCategory, query, setQuery, favourites, toggleFavourite, store, setStatusMessage } =
    useStudio();

  const visibleAssets = assetsForTab(category, favourites).filter((asset) =>
    asset.name.includes(query),
  );

  /**
   * 背景卡「当前背景」高亮 — a PURE DERIVATION, never a stored flag, exactly like
   * the live page: the panel there is called with
   * `activeBackground={objects.find(o=>o.ui?.kind==='background')?.name}`
   * (bundle @488108) and only uses it inside the card markup (@419381, and the
   * memo comparator @420419 keys on it). The clone's backdrop is the ui object
   * the 背景 card inserts — `handleActivate` gives it an id of
   * `canvas-background-…` — and `StudioStatus.tsx:157` recognises that same
   * object through both channels (`isBackdrop(object) ||
   * object.id.startsWith("canvas-background")`), so both are mirrored here
   * (including the `kind` narrowing `isBackdrop` does at `StudioStatus.tsx:66-68`
   * before it may read `object.ui`). The
   * name, not the id, is the identity: the live comparison is `r === t.name`.
   */
  const activeBackgroundName =
    store.project.objects.find(
      (object) =>
        ((object.kind === "device" || object.kind === "ui") &&
          object.ui?.kind === "background") ||
        object.id.startsWith("canvas-background"),
    )?.name ?? "";

  /**
   * Clicking a card PLACES it on the canvas — that is what the live app does,
   * for every tab including 背景.
   *
   * The object is built from the LIBRARY ENTRY itself (`ko(e) = {kind:e.kind,
   * ...e.props}`, bundle @417134) — see `@/lib/sgue/asset-object`. So a 主按钮
   * arrives as a 150×48 vector button carrying `fill #0a72ce / stroke #72c6ff /
   * radius 7 / text 首页`, not as a scaled thumbnail bitmap, and the panel's
   * 填充/描边/圆角/文字 are the entry's own values rather than fallbacks.
   *
   * Measured (behavior/T3-library-upload-layers.md):
   *   · every placement is centred on the canvas — (700,410) for 1400×820;
   *   · 背景 is NOT a backdrop swap: it inserts a full-canvas 1400×820 object
   *     and REPLACES the previous one on the next click.
   */
  const handleActivate = useCallback(
    async (asset: SgueAsset) => {
      const { width: canvasW, height: canvasH } = store.project.canvas;
      const isBackground = asset.action === "background";

      // 配方 B（F8/F10）：位图条目的作画来源先内联成 data URL，判定/写入都在
      // `@/lib/sgue/asset-object`（那里记着病根与失败回退口径）。放在最前面是为了让
      // 这次 fetch 与下面 `new Image()` 的解码**并行**，不额外增加「点卡到出图」的等待；
      // 非位图条目（矢量/文本）这里是一次同步返回，逐字节不变。
      const resolved = await inlineAssetBitmap(asset);

      // 批56：`target` 允许把「容器盒已收敛过的条目副本」交给 `assetObject` —— 否则 ui 块
      // （`uiFromAsset` 直接铺 `props`）会留着声明盒的 `w/h`，与对象盒不一致。缺省仍是 `resolved`
      // ⇒ 背景分支与下面那段死代码两路逐字不变。
      const place = (w: number, h: number, target = resolved) => {
        const object = assetObject({
          asset: target,
          id: nextObjectId(isBackground ? "canvas-background" : "device"),
          x: canvasW / 2 - w / 2,
          y: canvasH / 2 - h / 2,
          width: w,
          height: h,
        });
        // One commit: dropping the stale backdrop and adding the new object is a
        // single undo step on the live site, so it must be one here too. A
        // background lands at the BOTTOM of the stack (the live DOM shows it at
        // child index 4, right after the defs and the three backdrop rects),
        // while every other asset lands on top. The new object is then SELECTED
        // — that is why it arrives with its four resize handles showing.
        store.commit((p) => {
          const kept = isBackground
            ? p.objects.filter((o) => !o.id.startsWith("canvas-background"))
            : p.objects;
          return { ...p, objects: isBackground ? [object, ...kept] : [...kept, object] };
        });
        store.select([object.id]);
        // The status bar is the live app's only feedback channel — and 背景 has
        // its own line there (`画布背景已切换为 X`), never 已添加 X.
        setStatusMessage(
          isBackground ? statusBackground(asset.name) : statusAdded(asset.name),
        );
      };

      if (isBackground) {
        place(canvasW, canvasH);
        return;
      }

      // ⚠ 事实口径（批56 实测更正，2026-10-04）：这段旧注释说「只有矢量条目才有这一支」
      // **与事实相反** —— 素材表（当时 190 条）里 167 条都带 `props.w/h`（范围内 133/133 全带），
      // 所以点击/拖拽命中的**全是**「声明盒」这一支；下面那段 `new Image()` 真实尺寸探测
      // 与 `160×120` 兜底目前是**死代码**（无声明盒的 23 条全是 `background`，走上面的整画布分支）。
      // ⛔ 死代码不删（另立观察项），只把注释改成事实。
      //
      // 批56 口径：声明盒＝版式意图，作为**容器上限**；按真图比例装进去
      // （比例差 ≤1% 的条目保持声明盒原值 ⇒ 13 条不被无意义位移）。
      const declared = assetIntrinsicSize(asset);
      if (declared) {
        const bitmapSrc = typeof asset.props?.src === "string" ? asset.props.src : asset.src;
        const natural = await probeNaturalSize(bitmapSrc);
        const fitted = fitIntoBox(natural, declared, DECLARED_BOX_RATIO_GATE_PCT) ?? declared;
        // `assetObject` 的 ui 块来自条目 `props`（`uiFromAsset`）⇒ 必须把收敛后的盒**回填 props**，
        // 否则 `ui.w/h` 留着声明盒、与对象盒不一致（判据 B：ui.w/h ＝ 顶层 w/h ＝ 画布盒）。
        const sized = {
          ...resolved,
          props: { ...(resolved.props ?? {}), w: fitted.width, h: fitted.height },
        };
        place(fitted.width, fitted.height, sized);
        return;
      }
      const resolvedProbeSrc = resolveSgueRuntimeAssetUrl(asset.src);
      const probe = new Image();
      if (/^https?:\/\//i.test(resolvedProbeSrc)) {
        probe.crossOrigin = "anonymous";
      }
      probe.onload = () => place(probe.naturalWidth || 160, probe.naturalHeight || 120);
      probe.onerror = () => place(160, 120);
      probe.src = resolvedProbeSrc;
    },
    [store],
  );

  /**
   * 上传自己的图片 — the entry T2 §5.2 found missing entirely.
   *
   * The live page puts a `button.library-upload` at the BOTTOM of the UI library
   * (its 6th and last child) and wires it to the third hidden input — the
   * `image/* multiple` one — which lives under `main.studio`, not in this panel.
   * The live upload wraps the bitmap in a fixed 280×180 box (FACTS C4) and
   * stretches it; since 2026-10-04 the clone uses the bitmap's own size/ratio
   * (见 `fitUploadBox`)，只有探测失败才退回那个盒子 —— 用户指定的主动改进。
   *
   * 批57：多张之间的落点也**不再叠**（活站多张全落画布正中、像素级叠住）——
   * 同上，是用户拍板的主动改进；单张＋空画布时落点与批53 逐值相同（回归锚）。
   */
  const handleUpload = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const picked = Array.from(event.currentTarget.files ?? []);
      event.currentTarget.value = "";
      if (picked.length === 0) return;
      try {
        const sources = await Promise.all(picked.map(readAsDataUrl));
        const { width: canvasW, height: canvasH } = store.project.canvas;
        const stamp = Date.now();
        // Task-56: this path used to hand-build the object (name 「UI 元素」, a
        // raw-bitmap `src`, no `ui` block at all) — which is why an upload saved
        // a 2-key `ui` and lost the file name. It now goes through the same
        // `assetObject()` as the click and drag paths, so the ui block, the SVG
        // wrapper and the name all match the live site.
        // 上传的位图已经是 `FileReader` 读出的 data URL（`readAsDataUrl`）⇒
        // `inlineAssetBitmap` 判定为「已是 data:」并原样返回：⛔ 不 fetch、⛔ 不二次包装。
        // 这里仍然过它，是为了让「所有落对象的入口都走同一个收口」（缺了这一步，
        // 将来任何把上传改成 blob:/ 外部路径的改动都会静默退回 F8/F10 的缺陷）。
        // 批49：多文件**逐张独立探测**，各自落各自的尺寸。
        // 批57（2026-10-04 用户拍板「需要改进，不要叠一起」）：落点不再一律画布正中。
        // 活站一次传多张时每张都落在**画布正中**、像素级完全叠住（活站导出件实测：两台
        // 设备 `x=560 y=320 w=280 h=180` 逐值相同，画布 1400×820 正中）⇒ 我们按用户拍板
        // 改为**依次错开**。这是**相对源头的主动改进**，⛔ 不是「补齐活站行为」。
        // 候选位仍从正中起算；与画布上已有对象（或本批已放好的图）**严格相交**（边贴边
        // 不算）就沿右下对角线试探下一档，位移 `n × step`。
        const occupied: PlacementBox[] = store.project.objects.map((object) => ({
          x: object.x,
          y: object.y,
          width: object.width,
          height: object.height,
        }));
        const added: ReturnType<typeof assetObject>[] = [];
        let crowded = 0;
        // 逐张**顺序**落位（不是并发）：第 i+1 张必须看得见第 i 张已经占掉的位置。
        for (let i = 0; i < sources.length; i += 1) {
          /* sources 由 picked.map 得到，两者一一对应 */
          const src = sources[i]!;
          const pickedFile = picked[i]!;
          const intrinsic = await probeImageSize(src);
          if (intrinsic === null) {
            // Never silent: 探测失败看得见，否则「兜底 280×180」会被当成正常结果。
            console.warn(
              `上传自己的图片：无法探测「${pickedFile.name}」的位图尺寸，退回 ${UPLOAD_FALLBACK_BOX.width}×${UPLOAD_FALLBACK_BOX.height}`,
            );
          }
          const size = fitUploadBox(intrinsic, canvasW, canvasH);
          // 步距＝外接矩形较长边向上取整 ＋ 24 间隙（与复制步距 `duplicateStep` 同式，
          // ⛔ 不新造常量、⛔ 不改 `DUPLICATE_OFFSET` 的值）。
          const step = Math.ceil(Math.max(size.width, size.height)) + DUPLICATE_OFFSET;
          const centreX = canvasW / 2 - size.width / 2;
          const centreY = canvasH / 2 - size.height / 2;
          const box: PlacementBox = {
            x: Math.round(centreX),
            y: Math.round(centreY),
            width: size.width,
            height: size.height,
          };
          let tries = 0;
          // 「空位」＝**完全落在画布内 且 与已有对象严格不相交**。⛔ 落在画布外的候选不算空位
          // —— 否则 24 档试探永远在第一步就成功，卡面 ③ 的「按 24 档钳进画布 + 汇总告警」
          // 这条路径结构性不可达（同尺寸图相邻档位移恒 ≥ 尺寸 + 24 > 尺寸 ⇒ 永不互交）。
          while (tries < UPLOAD_PLACE_TRIES) {
            const insideCanvas =
              box.x >= 0 &&
              box.y >= 0 &&
              box.x + size.width <= canvasW &&
              box.y + size.height <= canvasH;
            if (insideCanvas && !occupied.some((other) => boxesOverlap(box, other))) break;
            tries += 1;
            box.x = Math.round(centreX + tries * step);
            box.y = Math.round(centreY + tries * step);
          }
          if (tries >= UPLOAD_PLACE_TRIES) {
            // 24 档仍无空位 ⇒ 取第 24 档并**整体钳进画布内**；告警在本批末尾汇总成
            // **一条**（⛔ 不静默、⛔ 不逐张刷屏、⛔ 不抛错）。
            crowded += 1;
            box.x = Math.max(0, Math.min(box.x, canvasW - size.width));
            box.y = Math.max(0, Math.min(box.y, canvasH - size.height));
          }
          occupied.push(box);
          added.push(
            assetObject({
              asset: await inlineAssetBitmap(uploadAsset(pickedFile.name, src, size)),
              id: `ui-upload-${stamp}-${i}`,
              x: box.x,
              y: box.y,
              width: size.width,
              height: size.height,
            }),
          );
        }
        if (crowded > 0) {
          console.warn(`画布空间不足：有 ${crowded} 张图片可能与已有对象重叠`);
        }
        store.commit((project) => ({ ...project, objects: [...project.objects, ...added] }));
        /* picked 非空才会进入本分支，added 至少有 1 项 */
        store.select([added[0]!.id]);
      } catch (error) {
        // Never silent: a failed read used to look exactly like "no-op".
        console.warn("上传自己的图片失败：", error);
      }
    },
    [store],
  );

  const host = useStudioHost();
  const uploadInput = useRef<HTMLInputElement>(null);

  return (
    <div hidden={hidden}>
      <div className="ui-library px-[13px] py-4">
        <div className="resource-heading mb-[17px] flex h-[46px] items-center justify-between">
          <div>
            <span className="section-kicker text-[10px] tracking-[1.6px] text-sgue-kicker">
              DESIGN LIBRARY
            </span>
            <h2 className="mt-[3px] text-[18px] leading-6 font-semibold text-sgue-fg">UI 素材</h2>
          </div>
          <span className="count-badge rounded border border-sgue-badge-line bg-sgue-badge-bg px-[7px] py-0.5 text-xs text-sgue-badge">
            {SGUE_TOTAL_ASSETS}
          </span>
        </div>

        <label className="library-search mb-3.5 flex h-[34px] items-center gap-2 rounded-sgue border border-sgue-line-5 bg-sgue-search px-[9px] text-[#7190b5]">
          <Search size={16} />
          <TbInput
            type="text"
            className="w-full border-0 bg-transparent p-0 text-xs text-[#e0e9f4] outline-none"
            placeholder="搜索按钮、面板、图标…"
            aria-label="搜索 UI 素材"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        <div className="library-categories mt-[13px] mb-3.5 flex flex-wrap gap-[5px]">
          {SGUE_CATEGORY_TABS.map((tab) => {
            const active = tab === category;
            return (
              <button
                key={tab}
                type="button"
                className={`flex h-[27px] cursor-pointer items-center justify-center gap-1.5 rounded-sgue border px-2 text-xs whitespace-nowrap transition-[background,border-color] duration-[120ms] ${
                  active
                    ? "border-sgue-primary-line bg-sgue-primary text-white"
                    : "border-transparent text-[#91a4bf] hover:border-sgue-hover-line hover:bg-sgue-hover"
                }`}
                onClick={() => setCategory(tab)}
                /* 上游分类 tab（vendor @418827 上下文）只有 `className: i===e ? 'active' : ''`，
                   没有任何 aria-*；克隆此前多给 aria-pressed（且克隆侧**没有** active class、选中态走
                   条件 Tailwind 类）⇒ task-72 按「只改多给」删除，选中态仍由上面的 className 表达。 */
              >
                {tab === "收藏" ? <Star size={12} /> : null}
                {tab}
              </button>
            );
          })}
        </div>

        <div className="library-info mb-2.5 flex items-center justify-between gap-[5px] text-xs text-sgue-info">
          <span>
            {category} / {visibleAssets.length}
          </span>
          <small className="text-[11px] text-sgue-small">
            {category === "背景" ? "点击即可切换画布背景" : "拖入画布或点击添加"}
          </small>
        </div>

        {/* V-8 残差 R-a（2026-10-03）：行高原先写死 `[grid-auto-rows:113px]`，
            上游 `.asset-grid` 只有列与 gap、**没有** 行高声明（行高由卡片内容驱动）
            ⇒ 改成 `auto`，与上游 `gridAutoRows` 逐值一致（≤1250 那 4 条 `@media`
            里也写了 `grid-auto-rows:auto`，此处是让 >1250 全档同样对齐）。 */}
        <div className="asset-grid grid grid-cols-[111px_111px] gap-[9px] [grid-auto-rows:auto]">
          {visibleAssets.map((asset) => (
            <AssetCard
              key={asset.id}
              asset={asset}
              /* 收藏 keys on the asset NAME: that is what the live page persists
                 (`hmi-ui-favorites = ["主按钮","暗按钮"]`). `includes(asset.id)`
                 also compiles — both are strings — and silently renders every star
                 as un-favourited. */
              favourited={favourites.includes(asset.name)}
              /* 背景卡高亮：`undefined`（非背景条目）与 `false`（背景但未生效）在
                 DOM 上是两种结果 —— 见 AssetCard.tsx 的 `active` 注释。 */
              active={
                asset.action === "background" ? asset.name === activeBackgroundName : undefined
              }
              onToggleFavourite={toggleFavourite}
              onActivate={handleActivate}
            />
          ))}
        </div>

        {/* Empty state. The live library renders it as a SIBLING after
            `.asset-grid` and before the uploader — always in the DOM, visible
            only when the filtered list is empty (measured on the live page with
            the search box set to `zzzz`: `div.library-empty` holding
            `svg` + `<p>没有找到素材</p>` + `<small>试试其他关键词或分类</small>`,
            while `.asset-grid` stays in the DOM but has no visible box).

            Verbatim from vendor/index.css: `.library-empty{text-align:center;
            color:#8ca1bf;padding:25px 0}` — applied as utilities here, since this
            clone carries no library CSS. The icon is `layout-grid` at size 26
            (bundle @420228 `jsx(Ia,{size:26})`, `Ia = J('layout-grid', [4 × rect])`),
            which is what the measured DOM shows too: an svg with four `<rect>`. */}
        {visibleAssets.length === 0 ? (
          <div className="library-empty py-[25px] text-center text-[#8ca1bf]">
            <LayoutGrid size={26} />
            {/* Two preflight compensations, both scoped to `.library-empty`:
                the live page has NO reset (`vendor/index.css` opens with
                `:root{…}*{box-sizing:border-box}body{min-width:320px;margin:0}` and
                never touches `p`/`small`), so `<p>` keeps the UA `margin: 1em 0`
                and `<small>` keeps the UA `font-size: smaller` (83.33…% of 14px =
                11.6667px). Tailwind's preflight zeroes `p` and sets `small` to
                80%. Measured on 3216 before this patch: `p` margin 0 vs 14px,
                `small` 11.2px vs 11.6667px, empty box 114 vs 146, uploader y 493
                vs 525 (`review/VERIFY-状态栏文案.md` §3.3). */}
            <p className="my-[1em]">没有找到素材</p>
            <small className="text-[83.3333%]">试试其他关键词或分类</small>
          </div>
        ) : null}

        {/* Last child of `.ui-library` on the live page — the dashed uploader the
            acceptance pass found missing here (T2 §5.2).
            `inline-flex`, not `flex`: `.library-upload` is an inline-level box on
            the live page (measured), so its `margin-top:15px` never collapses
            with the sibling above it. Kept identical to the 工艺库 uploader. */}
        <button
          type="button"
          className="library-upload mt-[15px] inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-sgue border border-dashed border-sgue-line-3 bg-[#182333] px-[14px] text-[13px] text-sgue-fg-btn transition-[background,border-color] duration-[120ms] hover:border-sgue-hover-line hover:bg-sgue-hover"
          onClick={() => uploadInput.current?.click()}
        >
          {/* The live icon here is `lucide-upload` (the 工艺库 uploader, which
              reads `lucide-image-plus`, is a DIFFERENT glyph — measured at
              [132,2818,16,16] vs [138.5,208,16,16]). */}
          <Upload size={16} />
          上传自己的图片
        </button>
      </div>

      {host
        ? createPortal(
            <TbInput
              ref={uploadInput}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(event) => void handleUpload(event)}
            />,
            host,
          )
        : null}
    </div>
  );
}
