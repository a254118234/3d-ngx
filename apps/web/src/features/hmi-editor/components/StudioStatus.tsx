"use client";

/**
 * Bottom status bar (30px) — the left half is the live app's ONLY feedback
 * channel: every action rewrites that one line, so these strings are behaviour,
 * not decoration (T1 measured all of them on the live page).
 *
 * The bar is two spans, exactly like the live one:
 *   <span role="status">{message}</span><span>{counts}</span>
 * so "hint + tally" is what the live page's `innerText` reads as
 * `请选择至少 2 个未锁定的对象或编组；每个编组算一个整体1400x820 · …`.
 *
 * 1) Three of the four messages have their natural call sites in files owned by
 *    other agents (`ResourcePanel` for 素材/背景, `InspectorControls` for
 *    删除选择), so they are derived here from the shared store — this is the one
 *    component that sees every commit. The fourth, 画布尺寸, is **not** derived
 *    here (H74): the live page writes it at the caller — `onConfirm` is
 *    `e=>{Ln(e), u(`画布尺寸已设置为 ${e.width} × ${e.height}`)}` (@496786) — and
 *    its preset <select> branch (`t&&Ln(t)`) writes nothing at all, so
 *    `ProjectLibrary`'s `handleCustomSize` owns that message and the derived
 *    width/height branch was removed. Measured (clone before → live page):
 *
 *      拖入素材        (no update)          → `已添加 主按钮`
 *      点/拖背景素材    `已添加 蓝色网格科技`  → `画布背景已切换为 蓝色网格科技`
 *      画布尺寸「确定」  (no update)          → `画布尺寸已设置为 800 × 480`   ← 调用点发射，不在此处
 *      右侧「删除选择」  (no update)          → `已删除 1 个所选对象`
 *
 *    Two guards keep the derivation from inventing messages:
 *     · only a SINGLE new object counts as 添加/背景 — a wholesale replacement
 *       (打开工程 JSON / 重置示例) changes many ids at once and stays silent;
 *     · an id seen before (Ctrl+Z re-adding a deleted object) is not "new" —
 *       `seenIds` remembers every id ever rendered;
 *     · a MOVING `store.historyEpoch` silences the derivation completely. The
 *       live page writes nothing on Ctrl+Z / Ctrl+Shift+Z (measured: the bar
 *       keeps the previous message), yet restoring an older project can drop or
 *       re-add objects — without this guard every undo announced
 *       「已删除 1 个所选对象」;
 *     · a canvas-size change alone is NOT a message any more (H74): the derived
 *       width/height branch was removed because the preset <select>, which
 *       applies the very same size, is silent on the live page (measured: the
 *       clone announced 「画布尺寸已设置为 W × H」 there, the live page did not),
 *       while 确定 speaks from its own call site.
 *
 * 2) The canvas cannot render the bar itself, so it publishes "selection is too
 *    small" hints on `SGUE_CANVAS_NOTICE` (`ALIGN_MIN_NOTICE` /
 *    `SPACING_MIN_NOTICE`, both verbatim from the live page) and this component
 *    subscribes. Measured on the live page: the hint REPLACES the left span (the
 *    ordinary message is gone) and then STAYS — clicking the canvas, selecting or
 *    deselecting does not clear it; only the next action that writes the bar
 *    (e.g. 删除选择) does. Hence the hint is cleared when `statusMessage` changes.
 */

import { useEffect, useRef, useState } from "react";

import { statusAdded, statusDeleted, type SgueObject } from "@idt/hmi-core/model";

import { useStudio } from "./StudioContext";
import { isCopyId, isQuietAddId, SGUE_CANVAS_NOTICE } from "./useCanvasEditing";

/** Verbatim from the live DOM; the background is replaced, never stacked. */
const BACKGROUND_ID_PREFIX = "canvas-background";
const statusBackground = (name: string): string => `画布背景已切换为 ${name}`;

/**
 * The live page decides the announcement by the ASSET's kind, not by the id —
 * `rn` (bundle @446131) ends with
 *
 *   u(e.kind === `background` ? `画布背景已切换为 ${e.name}` : `已添加 ${e.name}`)
 *
 * and every library entry stamps its kind onto the object it creates
 * (`assetObject` → `uiFromAsset` → `ui.kind = asset.kind`). Testing the kind
 * therefore covers BOTH entry points — the card click and the drag-and-drop
 * that the id prefix alone missed.
 */
function isBackdrop(object: SgueObject): boolean {
  return (
    (object.kind === "device" || object.kind === "ui") && object.ui?.kind === "background"
  );
}


export function StudioStatus() {
  const { store, statusMessage, setStatusMessage } = useStudio();
  // Derived live from the project — the live page's tally tracks the canvas, so
  // a hard-coded one would silently disagree the moment anything is added.
  const objects = store.project.objects;
  const selection = store.selection;
  const counts = {
    devices: objects.filter((o) => o.kind === "device").length,
    ui: objects.filter((o) => o.kind === "ui").length,
    pipes: objects.filter((o) => o.kind === "pipe").length,
    animations: objects.filter((o) => o.kind === "animation").length,
    texts: objects.filter((o) => o.kind === "text").length,
  };
  const canvasSize = store.project.canvas;

  /**
   * Canvas hint currently overriding the ordinary message. It is stamped with
   * the message it arrived next to, and only rendered while that message is
   * still the current one — the live bar is a single string, so "the next action
   * that writes the bar clears the hint" is exactly a value comparison.
   */
  const [notice, setNotice] = useState<{ text: string; at: string } | null>(null);

  const previous = useRef<{
    ids: string[];
    kinds: Record<string, string>;
    /**
     * task-101: group id → its `children`. A删除 group is gone from `objects` by
     * the time the count is derived, so the membership has to be kept here.
     */
    childIds: Record<string, string[]>;
    selected: string[];
    width: number;
    height: number;
    epoch: number;
  } | null>(null);
  const seenIds = useRef<Set<string>>(new Set());

  // The canvas publishes its "too few objects selected" hint on a window event.
  useEffect(() => {
    const onNotice = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: unknown }>).detail;
      if (detail && typeof detail.message === "string") {
        setNotice({ text: detail.message, at: statusMessage });
      }
    };
    window.addEventListener(SGUE_CANVAS_NOTICE, onNotice);
    return () => window.removeEventListener(SGUE_CANVAS_NOTICE, onNotice);
  }, [statusMessage]);

  useEffect(() => {
    const ids = objects.map((object) => object.id);
    const before = previous.current;
    previous.current = {
      ids,
      kinds: Object.fromEntries(objects.map((object) => [object.id, object.kind])),
      // task-101: 组壳被删掉之后 `objects` 里就查不到成员了，删除计数要用的
      // children 必须在快照里留痕（只存组，别的不占内存）。
      childIds: Object.fromEntries(
        objects.flatMap((object) =>
          object.kind === "group" ? [[object.id, object.children] as [string, string[]]] : [],
        ),
      ),
      selected: selection,
      width: canvasSize.width,
      height: canvasSize.height,
      epoch: store.historyEpoch,
    };

    // Freshness has to be sampled BEFORE the ids are remembered, or every new
    // object would already count as "seen" by the time it is tested.
    const fresh = new Set(ids.filter((id) => !seenIds.current.has(id)));
    ids.forEach((id) => seenIds.current.add(id));
    // Never speak on the very first render: the live page opens on its default
    // hint, not on a message about the project it just loaded.
    if (!before) return;

    // History moved (Ctrl+Z / Ctrl+Shift+Z): the live page leaves this line
    // ALONE — measured, the bar still shows the message of the action before the
    // undo. Restoring an older project can drop or re-add objects, which the
    // derivations below would otherwise report as 「已删除 N 个所选对象」 (the live
    // page never announces an undo), so a moving epoch silences the whole effect.
    if (before.epoch !== store.historyEpoch) return;

    // H74: a canvas-size change is deliberately NOT announced from here. The live
    // page writes 「画布尺寸已设置为 W × H」 at the caller (`handleCustomSize` in
    // `ProjectLibrary`) and writes NOTHING when its preset <select> applies the
    // very same size — this branch used to announce on that path too (measured),
    // and its `return` swallowed a same-commit 添加/删除 announcement. See the
    // guard list at the top of this file.
    const added = ids.filter((id) => !before.ids.includes(id));
    /* 上方 length === 1 已判 */
    if (added.length === 1 && fresh.has(added[0]!)) {
      const object = objects.find((o) => o.id === added[0]!);
      /*
       * Grouping creates an object too, but the live page leaves the bar alone
       * (measured) — only real content additions speak. A COPY never speaks
       * either: `tr()`/`G()` (bundle @468197/@469039) write no status message at
       * all (the whole bundle has 0 hits for 副本), so the bar keeps whatever the
       * previous action said.
       */
      if (object && object.kind !== "group" && !isCopyId(object.id) && !isQuietAddId(object.id)) {
        setStatusMessage(
          isBackdrop(object) || object.id.startsWith(BACKGROUND_ID_PREFIX)
            ? statusBackground(object.name)
            : statusAdded(object.name),
        );
        return;
      }
    }

    if (added.length === 0) {
      /*
       * 删除选择 / 删除图层 remove exactly what was selected —— 但**组要展开**：
       * 原站删掉一个含 2 / 3 个成员的组报 `已删除 2 / 3 个所选对象`（task-101 两端
       * 各 2 遍实测），数的是**被删掉的叶子对象**，组壳本身不计。解组
       * （Ctrl+Shift+G）只删组壳、成员留在工程里 ⇒ 计数 0 ⇒ 保持静默（同实测，
       * 是本件的硬负例）。嵌套组递归展开、按 id 去重。
       */
      const counted = new Set<string>();
      let removedSelected = 0;
      const countRemovedLeaves = (id: string) => {
        if (counted.has(id)) return;
        counted.add(id);
        if (before.kinds[id] === "group") {
          (before.childIds[id] ?? []).forEach((child) => {
            if (!ids.includes(child)) countRemovedLeaves(child);
          });
          return;
        }
        removedSelected += 1;
      };
      before.selected.forEach((id) => {
        if (!ids.includes(id)) countRemovedLeaves(id);
      });
      if (removedSelected > 0) setStatusMessage(statusDeleted(removedSelected));
    }
  }, [objects, selection, canvasSize.width, canvasSize.height, store.historyEpoch, setStatusMessage]);

  return (
    <footer className="studio-status flex h-[30px] shrink-0 items-center justify-between gap-[15px] border-t border-sgue-line-2 bg-sgue-bar px-3.5 text-[11px] max-[1180px]:sticky max-[1180px]:bottom-0 max-[1180px]:z-10">
      <span
        role="status"
        className="overflow-hidden text-ellipsis whitespace-nowrap text-sgue-status-2"
      >
        {notice && notice.at === statusMessage ? notice.text : statusMessage}
      </span>
      <span className="whitespace-nowrap text-sgue-status">
        {`${canvasSize.width}x${canvasSize.height} · ${counts.devices} 台设备 · ${counts.ui} 个 UI · ${counts.pipes} 条管线 · ${counts.animations} 个动画 · ${counts.texts} 个文本`}
      </span>
    </footer>
  );
}
