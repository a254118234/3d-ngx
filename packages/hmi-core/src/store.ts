"use client";

/**
 * The studio store: one project, one selection, one undo stack.
 *
 * Deliberately a plain React hook rather than a state library — the whole
 * editor is client-side, the state is small, and a hand-rolled snapshot stack
 * makes "undo must restore exactly the previous project" trivially true.
 *
 * Every mutating action goes through `commit`, which is the ONLY place history
 * is pushed. That means no action can silently skip the undo stack.
 */

import { useCallback, useMemo, useState } from "react";

import {
  emptyProject,
  nextObjectId,
  type SgueCanvas,
  type SgueObject,
  type SgueProject,
} from "./model";
import initialProjectJson from "./initial-project.json";
import { parseProject } from "./project-json";
import { uiRenderHref } from "./ui-render";

const MAX_HISTORY = 120;

/**
 * NP-104（Fix-2）——「键入 / 连击」合并窗（毫秒）。
 *
 * 上游口径由 `task-186` 只读定因 ＋ `task-189` 补测实测（`_150交接\定因-数值框键入撤销粒度-20261004.md`）：
 * 同一字段相邻两次提交 **≤200 ms 合并成一条**、**≥250 ms 各记一条**；据此窗口落在 (200, 250) 内，
 * 本处取 220。上游**同样合并**非键入路径：连续拖动量程（逐帧 ≈12 ms）整段只记 1 条、`±` 快连点
 * （≈30 ms）3 连点只记 1 条（原站实测 1 次 `Ctrl+Z` 复原；克隆修前分别是 ≈21 条与 3 条）。
 */
const MERGE_WINDOW_MS = 220;

/**
 * `H157`（b）—— 把上游那条不变式落到 **store 层**：`src` 是 `ui` 的派生镜像。
 *
 * `ui-render.ts:11-13` 逐字记着上游口径与 bundle 指针：「上游把 `src` 当作 `ui` 的
 * **派生镜像**，任何 ui / 宽高改动都同步 `src = Oo(ui, w, h)`（改样式 @447423、改几何
 * @447532、创建 @446679、导入 @462232、种子 @427281）」⇒ 触发面是 **`ui` 或宽高**。
 *
 * 克隆此前只落了这条不变式的**计算端**（`uiRenderHref`，画布每次渲染现算），没落
 * **写入端**：面板 `patchUi`（`InspectorControls.tsx:3070-3072`）与内联编辑
 * `commitInlineText`（`useCanvasEditing.ts:1420-1431`）都只写 `ui`，于是对象自己的
 * `src` 停在旧串上。而导出/落盘读的恰恰是 `src`（`export/svg.ts:95-103` 的
 * `deviceInner`：`const src = obj.src ?? ""`；`project-json.ts:499/:510`）⇒ 实测
 * （`#8`，`review/VERIFY-H157-导出旧文案实测.md`）：编辑后画布 `<image href>` 的
 * `len` 863→867，而导出的单设备 SVG 载荷 `len` 仍是 **863**（= 编辑前的旧文案）。
 *
 * 只有 `ui` 自己会画（`uiDrawsItself`：有 `svgMarkup` / `ui.src` / `text`）时才重算，
 * 否则沿用原 `src`（素材对象那种只带 `kind` 的 `ui`，逐字节维持改动前行为）——
 * 该判定**直接复用** `uiRenderHref`，⛔ 不另写一份，免得两处漂移。算出的串与原值相同
 * 时**返回原对象**：引用不变 ⇒ 不触发多余渲染，也不改写那些 `src` 已与新渲染器输出
 * 逐字一致的对象。
 *
 * `H162` —— 这是**唯一**派生点：任何改 `ui` / 改几何的写路都必须经过它。目前挂在两个
 * 入口上：`updateObject`（逐对象）与 `updateObjects`（手势草稿批量）；⛔ 别处不得再写一份
 * 第二实现（`H143` 教训：副本 = 版本漂移面）。`store` 之外的写路（例如工程库改画布尺寸
 * 后重排对象）直接复用本函数。
 */
export function withDerivedSrc(object: SgueObject, touched: boolean): SgueObject {
  if (!touched) return object;
  if (!("src" in object) || !("ui" in object)) return object;
  const href = uiRenderHref(object);
  return href === object.src ? object : ({ ...object, src: href } as SgueObject);
}

/**
 * `修复批 47` —— 动画的 `region` 是它 x/y/width/height 的**派生镜像**（`H162` 同族）。
 *
 * 动画对象的几何**真值在 `region`**：导出 `project-json.ts:402-426`
 * （`x: a.region.x, w: a.region.width`）与**整层**渲染 `AnimationLayer.tsx:1789-1823`
 * （`const region = o.region` ⇒ `x: region?.x ?? o.x`，而 `region` 是必填字段 ⇒ 实际永远取它）
 * 都只读 `region`；studio 画布走的是**另一条路** —— `CanvasScene.tsx:731-752 renderAnimation`
 * 用 `hitBoxOf(object)`（顶层 x/y）＋ `<AnimationEffectGroup effect={object} />`，而
 * `animations.ts:429-433 normalizeAnimationEffect` 是 `num(effect.x, num(region.x, 0))`
 * ⇒ **顶层 x/y 优先**。两条路一旦分叉，画布与导出就各画各的（见下）。
 *
 * 现状缺陷（实测数字见 `_150交接\修复批47-动画复制偏移-20261004.md` §实测）：
 * 移动手势只写顶层（`useCanvasEditing.ts:1995`
 * `applyPatch(id, { x: origin.x + dx, y: origin.y + dy })`，`:1512-1525` 是纯草稿合并、
 * 无归一化）⇒ **拖动动画时画布动了（x/y 驱动）、导出坐标一字不动（`region` 没动）**；
 * 用户报的「复制不偏移」是同一 bug 族的另一形态（画布分开了、导出的 `region` 全叠原点，
 * `makeCopies` 那半已就地修在 `useCanvasEditing.ts`）。
 *
 * 触发面：`kind === "animation"` 且补丁触及 `x` / `y` / `width` / `height`。
 * ⛔ 补丁**自带 `region`** 时一律不动：面板尺寸（`InspectorControls.tsx:1598-1599`
 * `{...patch, region: {...animation.region, ...patch}}`）与工程库缩放
 * （`ProjectLibrary.tsx:126`）自己已经算好 region，再派生一次会两边打架 ——
 * 这一条由 {@link regionPatchTouched} 统一判定，⛔ 别在两处写两份。
 *
 * 算出的 region 与原值逐字段相同 ⇒ **返回原对象**（引用不变 ⇒ 不触发多余渲染，
 * 也不改写落盘字节：E-1 三条金标与 46 例据此不受只动 x/y 之外路径的影响）。
 */
export function withDerivedRegion(object: SgueObject, touched: boolean): SgueObject {
  if (!touched) return object;
  if (object.kind !== "animation") return object;
  const region = object.region;
  if (!region) return object;
  if (
    region.x === object.x &&
    region.y === object.y &&
    region.width === object.width &&
    region.height === object.height
  ) {
    return object;
  }
  return {
    ...object,
    region: { x: object.x, y: object.y, width: object.width, height: object.height },
  } as SgueObject;
}

/**
 * 上面那条派生不变式的**唯一**触发判定：补丁碰了几何、且**没自带** `region`。
 * （自带 region 的写路见 `withDerivedRegion` 的注释。）
 */
function regionPatchTouched(patch: Partial<SgueObject>): boolean {
  if ("region" in patch) return false;
  return "x" in patch || "y" in patch || "width" in patch || "height" in patch;
}

export type ReorderWhere = "top" | "up" | "down" | "bottom";

export interface SgueStore {
  project: SgueProject;
  /** Selected object ids, in click order. */
  selection: string[];
  /**
   * 「主选」 — the ONE object the inspector panel describes, kept apart from the
   * multi-select set because the live page keeps them apart too.
   *
   * Live bundle (@441011): FOUR per-kind primary scalars — `fe` device, `pe` pipe,
   * `me` effect, `he` text — and the panel reads only those (`Ht?.ui && …`
   * @503887, no selection-count gate). The set `M` drives the layer rows, the
   * canvas handles and the export buttons, all of which gate on a PRIMARY
   * (`disabled:!Ht` … @504685, `disabled:!Ht&&!V&&!B&&!Ut` @505637); `M` is never
   * read inside the panel, and the ⌘ multi-select text 「N 个对象 / 多选」 does not
   * exist on the live site at all.
   *
   * It is a separate field rather than "the set's last item" because the two are
   * written by DIFFERENT gestures on the live page: a layer-row click (@464894
   * `Jn`) ALWAYS sets a primary, shift included, while a canvas shift-click
   * (@453503 `wn`) and a ≥3 marquee (@464664) write the set and clear the
   * primaries. Flattening them is exactly the A-state defect (review
   * §6.0 ladder), so the split is the fix, not an implementation detail.
   *
   * Transient UI state: a sibling `useState`, out of `StudioState` — not
   * undoable, not archived, never in the saved JSON (same contract as
   * `animationBackground` below). Consumers must resolve it against the CURRENT
   * `project.objects`, so an id can never leak across a project replacement.
   */
  primaryId: string | null;

  /**
   * 「带背景」 — the animation panel's `label.selection-background-toggle`
   * (bundle @504356): `<input type="checkbox" checked={pt}
   * onChange={e=>mt(e.target.checked)}>` + `<span>带背景</span>`,
   * `title="仅影响当前选择区域的单动画 GIF 导出"`, default `false`.
   *
   * Live structure: the flag is a plain component state in the ONE component
   * that renders both the label and the 单动画 GIF button, and that button hands
   * it straight to the encoder (`onClick:()=>void K(void 0,pt)`,
   * `async function K(e=B,t=!1)`). Our panels split that component in two, so the
   * flag has to live in the ONE state container both sides read — the studio.
   *
   * It is deliberately NOT project state: on the live page it is a `useState`,
   * it never reaches the saved JSON, and toggling it is not undoable.
   */
  animationBackground: boolean;
  /**
   * Sets {@link animationBackground}. Named `set…` after the live setter shape
   * (`mt(e.target.checked)`), NOT a `commit` recipe — see the flag's own note.
   */
  setAnimationBackground: (value: boolean) => void;

  canUndo: boolean;
  canRedo: boolean;
  /**
   * Bumped only when history MOVES (undo/redo), never by a plain commit.
   *
   * The status bar derives a few of its messages from the object list (it is the
   * only component that sees every commit, and some texts belong to files owned
   * by other panels). Deriving "已删除 N 个所选对象" from a shrinking object list
   * cannot tell "the user deleted the selection" from "an older project came
   * back", and the live page leaves that line ALONE when history moves —
   * measured: after Ctrl+Z the bar still shows the previous message, while ours
   * announced a delete on every undo. Comparing this epoch across renders is what
   * lets the bar stay silent on history moves.
   */
  historyEpoch: number;

  objectById: (id: string) => SgueObject | undefined;
  selectedObjects: () => SgueObject[];

  /**
   * The one and only mutation entry point — pushes history.
   *
   * `mergeKey`（NP-104 Fix-2）—— 同一字段的**连击合并键**：与上次提交同键且间隔 <
   * `MERGE_WINDOW_MS` 时这次**不再压 `past`**（栈顶那条已记着连击前的 project）。
   * 字段写入路径（`updateObject`/`updateObjects`）按 `对象 id ＋ patch 顶层键` 自动给出；
   * 结构性操作（增删 / 改序 / 整工程替换）一律不传 ⇒ `mergeKey = null` ⇒ 永不合并。
   */
  commit: (recipe: (project: SgueProject) => SgueProject, mergeKey?: string | null) => void;

  addObject: (object: SgueObject) => void;
  /** NP-104（Fix-2）：`mergeKey` 省略时按 `id ＋ Object.keys(patch)` 自动生成（字段写入可合并）。 */
  updateObject: (id: string, patch: Partial<SgueObject>, mergeKey?: string | null) => void;
  /**
   * 批量写路（`H162`）—— 手势草稿（拖拽 / 缩放 / pipe node 重连）一次落一批 patch。
   *
   * 与逐个 `updateObject` 的区别只有两个：**一条**历史（不是每条 patch 一步），以及
   * 派生判定按每条 patch 自己的键集算。被改对象仍走同一个派生点。
   *
   * NP-104（Fix-2）：`mergeKey` 省略时，若这批 patch 只命中**一个**对象，就按
   * `id ＋ 该 patch 的顶层键` 生成（量程逐帧拖动 ⇒ 整段合并成一条，与原站一致）；
   * 命中多个对象 ⇒ `null` ⇒ 永不合并。
   */
  updateObjects: (patches: ReadonlyMap<string, Partial<SgueObject>>, mergeKey?: string | null) => void;
  /**
   * NP-31（配方 A）—— **手势期间的实时预览发布**：与 `updateObjects` 走**同一个派生口径**
   * （`withDerivedSrc`，`H143`：⛔ 不得写第二份实现），但
   * **⛔ 不压 `past`、⛔ 不清 `future`、⛔ 不动 `MAX_HISTORY`**。
   *
   * 为什么需要它：右栏面板是 `store.project` 的纯投影（`InspectorControls.tsx:374` / `:379`），
   * 而手势草稿原先只活在 `useCanvasEditing` 的本地 state 里（画布实时、面板冻结），松手才
   * `updateObjects` 一次 ⇒ 原站「拖动中面板实时跟随」在克隆上缺失（`task-110` 定因报告）。
   *
   * ★ **手势前基线**：**首次** `publishLive` 把当次的 `project` 记为 `liveBase`，后续帧沿用
   * **不覆盖**；`commit` 压历史时改用 `liveBase ?? project` ⇒ 一次手势仍然只压**一条**历史，
   * 且那条记录的是**手势前的 project**（否则 `Ctrl+Z` 一次撤不回手势前几何，接受项③必红）。
   * `liveBase` 是 store 内部字段：**不进 wire、不进存档、不进历史栈**。
   */
  publishLive: (patches: ReadonlyMap<string, Partial<SgueObject>>) => void;
  /**
   * NP-31 —— 手势被取消（`pointercancel`）时把 `project` 回滚到 `liveBase`：
   * ⛔ 不压历史、⛔ 不动 `future`、⛔ 不动 `epoch`；没有手势在跑（`liveBase === null`）时是**空操作**。
   */
  rollbackLive: () => void;
  removeObjects: (ids: string[]) => void;
  duplicateObjects: (ids: string[]) => void;
  moveObjects: (ids: string[], dx: number, dy: number) => void;
  /** Layer-panel operations. `objects` order IS layer order (last = topmost). */
  reorder: (id: string, where: ReorderWhere) => void;
  /**
   * Groups the given objects and RETURNS the new group's id, so the caller can
   * select it — on the live page 解组 stays usable right after grouping, and
   * without selecting the group, grouping would be irreversible from the panel.
   */
  group: (ids: string[]) => string | undefined;
  ungroup: (id: string) => void;
  setCanvas: (patch: Partial<SgueCanvas>) => void;
  /**
   * Wholesale replacement — 打开工程 JSON / 场景种子 / 恢复草稿 all land here.
   *
   * `resetHistory` mirrors the live page's project importer `zn()` (bundle
   * @461586), which empties BOTH history stacks (`w.current=[]` and
   * `Rt.current=[]`) right after it replaces the project — measured: on the live
   * site a Ctrl+Z after importing the same file changes NOTHING (neither the
   * canvas counts nor the bar), while its draft restore IS undoable. Callers that
   * replace the project the way `zn()` does pass `true`; everybody else keeps the
   * old single-undoable-step behaviour.
   */
  setProject: (project: SgueProject, options?: { resetHistory?: boolean }) => void;
  resetProject: () => void;

  select: (ids: string[]) => void;
  toggleSelect: (id: string) => void;
  clearSelection: () => void;
  /**
   * Sets {@link primaryId}. Named `set…` after the live setter shape (`F(e.id)`,
   * `F(null)`), NOT a `commit` recipe — see the field's own note.
   */
  setPrimary: (id: string | null) => void;

  undo: () => void;
  redo: () => void;
}

function clone(project: SgueProject): SgueProject {
  return {
    ...project,
    canvas: { ...project.canvas },
    objects: project.objects.map((o) => ({ ...o })),
  };
}

/**
 * `H162` —— patch 落盘口径的**唯一**实现（`updateObjects` 与 `publishLive` 共用）。
 *
 * ⛔ 不要再写第二份 `objects.map`：派生触发面（`ui` 或宽高）与 `withDerivedSrc` 只此一处，
 * 两处漂移正是 `H143` 记下的教训（副本 = 版本漂移面）。
 *
 * 返回**新对象**：未命中的对象按引用复用（不动 ⇒ 不触发多余渲染），命中的对象一定是新引用。
 * 因此调用方可以安全地把它当作不可变更新使用，**不必**先 `clone` 整个 project。
 *
 * ⚠ 口径与**原 `updateObjects` 逐字相同**：`locked` 的 `lockedOnWire` 存在性标记只由单对象
 * 入口 `updateObject` 负责（那才是锁定开关的路径），本函数刻意**不**新增该行为 ——
 * 加在这里会改变批量入口的落盘字节（E-1 三条金标），不是本件的事。
 */
function applyPatches(
  project: SgueProject,
  patches: ReadonlyMap<string, Partial<SgueObject>>,
): SgueProject {
  return {
    ...project,
    objects: project.objects.map((o) => {
      const patch = patches.get(o.id);
      if (!patch) return o;
      return withDerivedRegion(
        withDerivedSrc(
          { ...o, ...patch } as SgueObject,
          // H162：几何类 patch（宽高）与 `ui` patch 都要重算，位置类不动。
          "ui" in patch || "width" in patch || "height" in patch,
        ),
        // 修复批 47：动画的 region 与 x/y/width/height 同步（第二条派生不变式，判定见
        // `regionPatchTouched`）。手势草稿的每一帧也走这里（`publishLive` 共用本函数）
        // ⇒ 拖动动画时画布实时跟手，且落盘值与本预览逐值一致。
        regionPatchTouched(patch),
      );
    }),
  };
}

interface StudioState {
  project: SgueProject;
  past: SgueProject[];
  future: SgueProject[];
  epoch: number;
  liveBase: SgueProject | null;
  lastMergeKey: string | null;
  lastMergeAt: number;
}

export function useSgueStore(initial?: SgueProject): SgueStore {
  const [state, setState] = useState<StudioState>(() => ({
    project: initial ?? parseProject(initialProjectJson),
    past: [],
    future: [],
    epoch: 0,
    liveBase: null,
    lastMergeKey: null,
    lastMergeAt: 0,
  }));
  const project = state.project;
  const canUndo = state.past.length > 0;
  const canRedo = state.future.length > 0;
  const historyEpoch = state.epoch;
  const [selection, setSelection] = useState<string[]>(() => {
    const src = initial ?? parseProject(initialProjectJson);
    const firstPipe = src.objects.find((o) => o.kind === "pipe");
    return firstPipe ? [firstPipe.id] : [];
  });
  const [primaryId, setPrimary] = useState<string | null>(() => selection[0] ?? null);
  const [animationBackground, setAnimationBackground] = useState(false);

  const commit = useCallback<SgueStore["commit"]>((recipe, mergeKey) => {
    setState((s) => {
      const now = Date.now();
      const merged =
        mergeKey !== undefined && mergeKey !== null && mergeKey === s.lastMergeKey && now - s.lastMergeAt < MERGE_WINDOW_MS;
      return {
        project: recipe(clone(s.project)),
        past: merged ? s.past : [...s.past.slice(-(MAX_HISTORY - 1)), s.liveBase ?? s.project],
        future: [],
        epoch: s.epoch,
        liveBase: null,
        lastMergeKey: mergeKey ?? null,
        lastMergeAt: now,
      };
    });
  }, []);

  const objectById = useCallback(
    (id: string) => project.objects.find((o) => o.id === id),
    [project],
  );

  const selectedObjects = useCallback(
    () => project.objects.filter((o) => selection.includes(o.id)),
    [project, selection],
  );

  const addObject = useCallback<SgueStore["addObject"]>(
    (object) => commit((p) => ({ ...p, objects: [...p.objects, object] })),
    [commit],
  );

  const updateObject = useCallback<SgueStore["updateObject"]>(
    (id, patch, mergeKey) =>
      commit((p) => ({
        ...p,
        objects: p.objects.map((o) =>
          o.id === id
            ? withDerivedRegion(
                withDerivedSrc(
                  {
                    ...o,
                    ...patch,
                    ...("locked" in patch ? { lockedOnWire: true } : {}),
                  } as SgueObject,
                  "ui" in patch || "width" in patch || "height" in patch,
                ),
                regionPatchTouched(patch),
              )
            : o,
        ),
      }), mergeKey),
    [commit],
  );

  const updateObjects = useCallback<SgueStore["updateObjects"]>(
    (patches, mergeKey) => {
      if (patches.size === 0) return;
      commit((p) => applyPatches(p, patches), mergeKey);
    },
    [commit],
  );

  const publishLive = useCallback<SgueStore["publishLive"]>(
    (patches) => {
      if (patches.size === 0) return;
      setState((s) => ({
        project: applyPatches(s.project, patches),
        past: s.past,
        future: s.future,
        epoch: s.epoch,
        liveBase: s.liveBase ?? s.project,
        lastMergeKey: s.lastMergeKey,
        lastMergeAt: s.lastMergeAt,
      }));
    },
    [],
  );

  const rollbackLive = useCallback<SgueStore["rollbackLive"]>(() => {
    setState((s) =>
      s.liveBase === null
        ? s
        : {
            project: s.liveBase,
            past: s.past,
            future: s.future,
            epoch: s.epoch,
            liveBase: null,
            lastMergeKey: s.lastMergeKey,
            lastMergeAt: s.lastMergeAt,
          },
    );
  }, []);

  const removeObjects = useCallback<SgueStore["removeObjects"]>(
    (ids) => {
      commit((p) => ({ ...p, objects: p.objects.filter((o) => !ids.includes(o.id)) }));
      setSelection((sel) => sel.filter((id) => !ids.includes(id)));
    },
    [commit],
  );

  const duplicateObjects = useCallback<SgueStore["duplicateObjects"]>(
    (ids) =>
      commit((p) => {
        const copies = p.objects
          .filter((o) => ids.includes(o.id))
          .map((o) => ({
            ...o,
            id: nextObjectId(o.kind),
            x: o.x + 24,
            y: o.y + 24,
            name: `${o.name} 副本`,
          })) as SgueObject[];
        return { ...p, objects: [...p.objects, ...copies] };
      }),
    [commit],
  );

  const moveObjects = useCallback<SgueStore["moveObjects"]>(
    (ids, dx, dy) =>
      commit((p) => ({
        ...p,
        objects: p.objects.map((o) =>
          ids.includes(o.id) ? { ...o, x: o.x + dx, y: o.y + dy } : o,
        ),
      })),
    [commit],
  );

  const reorder = useCallback<SgueStore["reorder"]>(
    (id, where) =>
      commit((p) => {
        const objects = [...p.objects];
        const i = objects.findIndex((o) => o.id === id);
        if (i < 0) return p;
        const [item] = objects.splice(i, 1);
        const target =
          where === "top"
            ? objects.length
            : where === "bottom"
              ? 0
              : where === "up"
                ? Math.min(objects.length, i + 1)
                : Math.max(0, i - 1);
        objects.splice(target, 0, item);
        return { ...p, objects };
      }),
    [commit],
  );

  const group = useCallback<SgueStore["group"]>(
    (ids) => {
      // The id is minted OUTSIDE the recipe so it can be returned — `commit` is a
      // pure recipe and its return value is discarded.
      const members = project.objects.filter((o) => ids.includes(o.id));
      if (members.length < 2) return undefined;
      const minX = Math.min(...members.map((m) => m.x));
      const minY = Math.min(...members.map((m) => m.y));
      const maxX = Math.max(...members.map((m) => m.x + m.width));
      const maxY = Math.max(...members.map((m) => m.y + m.height));
      const id = nextObjectId("group");
      const g: SgueObject = {
        id,
        kind: "group",
        name: `组合 (${members.length} 个图层)`,
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        children: ids,
      } as SgueObject;
      commit((p) => ({ ...p, objects: [...p.objects, g] }));
      return id;
    },
    [commit, project.objects],
  );

  const ungroup = useCallback<SgueStore["ungroup"]>(
    (id) =>
      commit((p) => ({ ...p, objects: p.objects.filter((o) => o.id !== id) })),
    [commit],
  );

  const setCanvas = useCallback<SgueStore["setCanvas"]>(
    (patch) => commit((p) => ({ ...p, canvas: { ...p.canvas, ...patch } })),
    [commit],
  );

  const setProject = useCallback<SgueStore["setProject"]>(
    (next, options) => {
      const replaced = {
        ...next,
        canvas: { ...next.canvas },
        objects: next.objects.map((o) => ({ ...o })),
      };
      if (!options?.resetHistory) {
        commit(() => replaced);
        return;
      }
      // `zn()`: replace, then drop both stacks and leave the status line alone.
      // The epoch moves with the wipe so `StudioStatus` stays silent for exactly
      // the same reason it does on undo/redo — an import is NOT a deletion of the
      // selected object, yet the derived text cannot tell the two apart.
      setState((s) => ({
        project: replaced,
        past: [],
        future: [],
        epoch: s.epoch + 1,
        // NP-31：换工程时基线一并作废（手势期外恒为 `null`）。
        liveBase: null,
        // NP-104（Fix-2）：换工程同时清合并键（否则新工程的首帧提交可能并进旧工程的窗）。
        lastMergeKey: null,
        lastMergeAt: 0,
      }));
    },
    [commit],
  );

  const resetProject = useCallback<SgueStore["resetProject"]>(
    () => commit(() => emptyProject()),
    [commit],
  );

  const select = useCallback<SgueStore["select"]>((ids) => setSelection(ids), []);

  const toggleSelect = useCallback<SgueStore["toggleSelect"]>(
    (id) => setSelection((sel) => (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id])),
    [],
  );

  const clearSelection = useCallback(() => setSelection([]), []);

  const undo = useCallback(() => {
    setState((s) => {
      if (s.past.length === 0) return s;
      return {
        project: s.past[s.past.length - 1],
        past: s.past.slice(0, -1),
        future: [s.project, ...s.future],
        epoch: s.epoch + 1,
        // NP-31：历史一动（或没动）基线都作废 —— 手势期外恒为 `null`，此处只是防御。
        liveBase: null,
        // NP-104（Fix-2）：历史一动即断连击窗（否则 `Ctrl+Z` 后的第一次提交会并进被弹掉那条）。
        lastMergeKey: null,
        lastMergeAt: 0,
      };
    });
  }, []);

  const redo = useCallback(() => {
    setState((s) => {
      if (s.future.length === 0) return s;
      const [next, ...rest] = s.future;
      return {
        project: next,
        past: [...s.past, s.project],
        future: rest,
        epoch: s.epoch + 1,
        liveBase: null,
        // NP-104（Fix-2）：同 `undo`。
        lastMergeKey: null,
        lastMergeAt: 0,
      };
    });
  }, []);

  return useMemo<SgueStore>(
    () => ({
      project,
      selection,
      primaryId,
      animationBackground,
      setAnimationBackground,
      canUndo,
      canRedo,
      historyEpoch,
      objectById,
      selectedObjects,
      commit,
      addObject,
      updateObject,
      updateObjects,
      publishLive,
      rollbackLive,
      removeObjects,
      duplicateObjects,
      moveObjects,
      reorder,
      group,
      ungroup,
      setCanvas,
      setProject,
      resetProject,
      select,
      toggleSelect,
      clearSelection,
      setPrimary,
      undo,
      redo,
    }),
    [
      project,
      selection,
      primaryId,
      animationBackground,
      setAnimationBackground,
      canUndo,
      canRedo,
      historyEpoch,
      objectById,
      selectedObjects,
      commit,
      addObject,
      updateObject,
      updateObjects,
      publishLive,
      rollbackLive,
      removeObjects,
      duplicateObjects,
      moveObjects,
      reorder,
      group,
      ungroup,
      setCanvas,
      setProject,
      resetProject,
      select,
      toggleSelect,
      clearSelection,
      setPrimary,
      undo,
      redo,
    ],
  );
}
