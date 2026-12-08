"use client";

/**
 * One tile of the UI 素材 grid.
 *
 * The live markup is a `div.asset-card` wrapping a full-bleed `button.asset-add`
 * (thumbnail + name) plus a `button.favorite-button` absolutely positioned in the
 * top-right corner. Keeping the star as a sibling — not a child — of the activate
 * button is what stops its click from bubbling into "add to canvas" on the real
 * site, so the structure is reproduced verbatim.
 *
 * Values come from 04-resource-panel.spec.md (getComputedStyle on 2026-10-02):
 * card 111×113 / bg #172538 / border #2b3c51 / radius 6px, thumb 95×68 / #0e1826,
 * name 12px #bdcce0 centred, star button 23×23 at 7/7 over rgba(23,38,56,.85).
 */

import { EgStar as Star } from "@/icons/energy-glyph";

import type { SgueAsset } from "@idt/hmi-core/assets";
import { assetDragPayload } from "@idt/hmi-core/asset-object";
import { resolveSgueRuntimeAssetUrl } from "@idt/hmi-core/ui-render";

export interface AssetCardProps {
  asset: SgueAsset;
  /** Whether the asset NAME is currently in the studio's favourites list. */
  favourited: boolean;
  /**
   * Whether this entry IS the canvas' current background — passed only for
   * `action: "background"` cards, and left `undefined` for every other entry.
   *
   * Both channels come from one live expression (bundle @419381):
   *   div    `asset-card ${t.kind==='background' && r===t.name ? 'is-active-background' : ''}`
   *   button `"aria-pressed": t.kind==='background' ? r===t.name : void 0`
   * so an unset value must stay `undefined`, not `false`: a non-background card
   * carries NEITHER the class NOR the attribute. `r` is the panel's
   * `activeBackground` prop, itself a pure derivation —
   * `activeBackground={objects.find(o=>o.ui?.kind==='background')?.name}` (@488108).
   * `title` is already the live string: `assets.ts` stores `切换为 X` for
   * background entries and `添加 X` for the rest (@419399).
   */
  active?: boolean;
  /**
   * Called with the asset's NAME, not its id: 收藏 is persisted as a list of
   * names (`localStorage["hmi-ui-favorites"] = ["主按钮","暗按钮"]`), which is
   * exactly what the live page writes. Passing the id still type-checks — both
   * are `string` — but then no star ever lights up, because the reader looks the
   * name up. Keep this argument and `ResourcePanel`'s `includes(asset.name)` in
   * lockstep.
   */
  onToggleFavourite: (name: string) => void;
  /** Card click: swap the canvas backdrop for background assets, add an object otherwise. */
  onActivate: (asset: SgueAsset) => void;
}

/**
 * The live drag payload is `{name, kind, className, props}` — the entry's OWN
 * fields, straight off the library catalog (`asset-object.ts`). `kind` is an
 * English type (`button` / `icon` / `background` / `animation` / `svg` / `text`
 * / `label` / `image`), and `props` carries the creation values (按钮 150×48
 * `#0a72ce` …) that `ko(e) = {kind:e.kind, ...e.props}` turns into the object.
 */
/*
 * V-8 残差 R-b（2026-10-03）：卡片盒原先写死 `h-[113px] w-[111px]`，而上游
 * `.asset-card` 只有 `min-width:0 / position:relative / overflow:hidden` + 背景与
 * 描边 —— **宽高都由内容与网格列驱动**。去掉这两个固定值后：>1250 档网格列恒
 * `111px`、卡片随列拉伸（默认 `stretch`）⇒ 宽 111 不变；≤1250 档由追加的 4 条
 * `@media` 里 `.asset-grid .asset-card{width:100%}` 接管。
 * ✅ **已闭合（2026-10-03 · W2b · `task-42`）**：残余 26px 的根因确在**按钮**的 `h-[111px]` 是固定值
 * （上游是 `height:auto; min-height:111px`）——上一个窗口按任务书只改了本文件的卡片 div（`:73`），
 * 故留下 26px；W2b 已把按钮改成 `min-h-[111px]`（本文件 `:76`）。注入/模拟态读数：1250×800 与
 * 1024×768 两档网格总高 **2431 → 2457 = 原站 2457（剩余差 0px）**、逐行行高与原站逐值相同，
 * 且 **1440×900 的 52 键 0 位移**（硬门）。⚠ 该窗口禁构建、构建产物里 `.asset-card` 仍带 `h-[113px]`
 * ⇒ 真实读数待 **W3 在新 `BUILD_ID` 上复采**（见 `_150交接\修复-V8残余与视口读数-20261003.md`）。
 */
export function AssetCard({ asset, favourited, active, onToggleFavourite, onActivate }: AssetCardProps) {
  /*
   * N-1（2026-10-03）：`SVG 图标` 分页的缩略图盒是**浅灰底**，其余分页是深色底。
   *
   * 活原站实测（本次窗口，1440×900，`button` 文案 `SVG 图标` 点击后）：
   *   52 张卡片的 `.asset-image` class 全集 = `asset-image asset-image-svg`（唯一值），
   *   生效背景色全集 = `rgb(168, 173, 181)`（唯一值）。
   *   `UI 素材 / 按钮` 分页 39 张：class 全集 = `asset-image`，背景全集 = `rgb(14, 24, 38)`。
   * 判据 = 条目自己的 `kind`：`assets.ts` 里 52 条 `category:"SVG 图标"` 每条都带
   * `"kind": "svg"`，而 `category:"图标"`（24 条）是 `"kind": "icon"` —— 所以**不能**按
   * 分页名/`category` 判定。
   */
  const imageClasses = [
    "asset-image flex h-[68px] w-[95px] items-center justify-center overflow-hidden rounded bg-sgue-thumb",
    asset.kind === "svg" ? "asset-image-svg" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={`asset-card group relative overflow-hidden rounded-[6px] border border-sgue-line-4 bg-sgue-card transition-[background,border-color] duration-[120ms] hover:border-[#558be0] hover:bg-sgue-card-hover ${active ? "is-active-background" : ""}`}>
      <button
        type="button"
        className="asset-add flex min-h-[111px] w-[109px] cursor-pointer flex-col items-center gap-2 rounded-sgue px-[7px] pt-[7px] pb-[9px] transition-[background,border-color] duration-[120ms] hover:bg-sgue-hover"
        title={asset.title}
        aria-pressed={active}
        onClick={(event) => {
          // 点击后立刻把焦点移出按钮 —— 依据实测的事件序列（task-25）：
          //   原站 pointerdown → focus(button.asset-add) → click → blur(button.asset-add) @+4ms
          //   克隆 pointerdown → focus(button.asset-add) → click → （无 blur，焦点留在按钮上）
          // 浏览器在 mousedown 时默认聚焦按钮，之后的 Enter 会合成 click：原站焦点已回到
          // BODY，所以 Enter 落在 BODY 上、什么都不做；克隆焦点还在按钮上，于是每按一次
          // Enter 就再添加一个对象（tester P2）。原站节点并未被重建（同一节点引用仍为 true，
          // 且卡片 rect 不变），所以「让卡片随项目版本重建 key」不是原站机制；只有主动
          // blur() 能得到同样的可观测行为。收藏键不 blur（原站实测同样保留焦点），故不动它。
          const button = event.currentTarget;
          onActivate(asset);
          button.blur();
        }}
        draggable
        onDragStart={(event) => {
          // The live app's payload type is `application/hmi-asset` and the body
          // is {name, kind, className, props}. Native HTML5 DnD is required —
          // synthesised pointer events do not start a drag on the real site
          // either, which is why the canvas listens for `drop`, not pointerup.
          event.dataTransfer.setData("application/hmi-asset", assetDragPayload(asset));
          event.dataTransfer.effectAllowed = "copy";
        }}
      >
        <div className={imageClasses}>
          {/* `.asset-image img{object-fit:contain;max-width:100%;max-height:100%}` —
              max-* only ever SHRINK, so a thumbnail keeps its intrinsic size
              (68×68 stays 68×68, 91×68 stays 91×68) exactly like the live grid.
              `w-full`/`h-auto` here stretched every thumb to the 95px slot and
              then cropped it against the 68px box. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={resolveSgueRuntimeAssetUrl(asset.src)}
            alt={asset.name}
            loading="lazy"
            decoding="async"
            className="block max-h-full max-w-full object-contain"
          />
        </div>
        <span className="w-full text-center text-xs text-sgue-asset-name">{asset.name}</span>
      </button>

      <button
        type="button"
        className={`favorite-button absolute top-[7px] right-[7px] grid h-[23px] w-[23px] cursor-pointer place-items-center rounded-sgue bg-[rgba(23,38,56,.85)] text-sgue-fav transition-[background,border-color] duration-[120ms] hover:bg-sgue-hover ${favourited ? "is-favorite" : ""}`}
        aria-label={favourited ? `取消收藏${asset.name}` : `收藏${asset.name}`}
        onClick={() => onToggleFavourite(asset.name)}
        /* 上游 @419987 的 `button.favorite-button` 只有 aria-label
           （`${c.includes(t.name) ? '取消收藏' : '收藏'}${t.name}`，无空格拼接）；该键**没有** aria-pressed、
           也**没有** title（title 全表 @419621 那条属于卡片主体键 `button.asset-add`）。
           克隆此前多给了 aria-pressed 与 title（带空格版文案）⇒ task-72 按「只改多给/值不同」删掉这两条。 */
      >
        <Star size={12} className={favourited ? "fill-current text-[#f5c268]" : ""} />
      </button>
    </div>
  );
}
