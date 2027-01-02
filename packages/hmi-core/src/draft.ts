import { useCallback, useEffect, useRef, useState } from "react";

import type { SgueProject, SgueProjectWire } from "./model";
import { parseProject, serializeProject } from "./project-json";

export const DRAFT_DB_NAME = "hmi-process-studio";
export const DRAFT_DB_VERSION = 1;
export const DRAFT_STORE_NAME = "projects";
export const DRAFT_RECORD_KEY = "draft";

/**
 * 每个 2D 工程各存一份草稿（可用整改第三阶段）。
 * 原来所有工程共用一条 `draft` 记录，打开 B 工程会弹出 A 工程的恢复条，
 * 点了恢复就把 A 的画面盖到 B 上。没有工程 ID 的独立页沿用旧键。
 */
export function draftRecordKey(projectId?: string | null): string {
  const id = projectId?.trim();
  return id ? `${DRAFT_RECORD_KEY}:${id}` : DRAFT_RECORD_KEY;
}

export const DRAFT_AUTOSAVE_DELAY = 900;

export const DRAFT_STATUS_IDLE = "本机草稿";
export const DRAFT_STATUS_SAVING = "正在保存…";
export const DRAFT_STATUS_SAVED = "已保存到本机";
export const DRAFT_STATUS_FAILED = "本机保存失败 · 请导出工程";
export const DRAFT_STATUS_RESTORED = "已恢复上次工程";
export const DRAFT_STATUS_READ_FAILED = "草稿读取失败，请打开工程文件";

export const DRAFT_RECOVERY_TEXT = "找到上次保存在本机的工程草稿";
export const DRAFT_RESTORE_LABEL = "恢复草稿";
export const DRAFT_DISCARD_LABEL = "使用当前示例";

export interface SgueDraftPayload {
  devices: SgueProjectWire["devices"];
  pipes: SgueProjectWire["pipes"];
  effects: SgueProjectWire["effects"];
  texts: SgueProjectWire["texts"];
  layerOrder: SgueProjectWire["layerOrder"];
  backgroundSrc: SgueProjectWire["backgroundSrc"];
  canvasSize: SgueProjectWire["canvasSize"];
}

/** 工程 → 草稿载荷（显式挑键，顺序与原站一致）。 */
export function toDraftPayload(project: SgueProject): SgueDraftPayload {
  const wire = serializeProject(project);
  return {
    devices: wire.devices,
    pipes: wire.pipes,
    effects: wire.effects,
    texts: wire.texts,
    layerOrder: wire.layerOrder,
    backgroundSrc: wire.backgroundSrc,
    canvasSize: wire.canvasSize,
  };
}

/**
 * 草稿载荷 → 工程。`parseProject()` 本来就容得下缺 app/version 的输入
 * （它只读 devices/pipes/effects/texts/layerOrder/canvasSize），所以草稿
 * 不需要先把三键补回来。
 */
export function fromDraftPayload(payload: unknown): SgueProject {
  return parseProject(payload);
}

function draftSupported(): boolean {
  return typeof indexedDB !== "undefined";
}

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DRAFT_DB_NAME, DRAFT_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DRAFT_STORE_NAME)) {
        db.createObjectStore(DRAFT_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("draft db open failed"));
  });
}

/**
 * 库里到底有没有 `hmi-process-studio`。`indexedDB.open()` 的副作用是创建，
 * 所以「没有存稿」这个读数必须先问 `databases()`；只有拿不到 `databases()`
 * 的老浏览器才退回「直接开」。
 */
async function draftDbExists(): Promise<boolean> {
  if (!draftSupported()) return false;
  if (typeof indexedDB.databases !== "function") return true;
  const list = await indexedDB.databases();
  return list.some((entry) => entry.name === DRAFT_DB_NAME);
}

/** 读存稿；没有库 / 没有记录都返回 `null`（绝不创建库）。 */
export async function readDraft(key: string = DRAFT_RECORD_KEY): Promise<unknown | null> {
  if (!draftSupported()) return null;
  if (!(await draftDbExists())) return null;
  const db = await openDraftDb();
  try {
    return await new Promise<unknown | null>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE_NAME, "readonly");
      const request = tx.objectStore(DRAFT_STORE_NAME).get(key);
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error ?? new Error("draft read failed"));
    });
  } finally {
    db.close();
  }
}

/** 写存稿（会创建库与 store —— 与首次自动保存时的原站行为一致）。 */
export async function writeDraft(payload: SgueDraftPayload, key: string = DRAFT_RECORD_KEY): Promise<void> {
  const db = await openDraftDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE_NAME, "readwrite");
      tx.objectStore(DRAFT_STORE_NAME).put(payload, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("draft write failed"));
      tx.onabort = () => reject(tx.error ?? new Error("draft write aborted"));
    });
  } finally {
    db.close();
  }
}

export interface SgueDraftOptions {
  /** 当前工程 —— 每变一次就重置 900ms 计时器。 */
  project: SgueProject;
  /** 恢复草稿时整体替换工程（`store.setProject`）。 */
  applyProject: (project: SgueProject) => void;
  /** 状态栏左格（恢复/失败提示写这里）。 */
  setStatusMessage: (message: string) => void;
  /** 草稿记录键，见 {@link draftRecordKey}。默认共用旧键。 */
  draftKey?: string;
}

export interface SgueDraftState {
  /** 顶栏 `.draft-status` 的文案。 */
  status: string;
  /** 是否显示恢复条。 */
  offer: boolean;
  restore: () => void;
  discard: () => void;
}

/**
 * 草稿状态机。顶栏文案与恢复条都由它驱动，自动保存 effect 也在这里。
 *
 * 左格消息走 `notice` 再在 effect 里落地，是因为「已恢复上次工程」必须压过
 * `StudioStatus` 自己的推导：恢复草稿把工程整体换掉，相对当前示例恰好多出
 * 1 个对象 —— 正是 StudioStatus 会喊「已添加 X」的形状。StudioStatus 是本
 * 组件的子树，React 的 effect 自底向上 flush，所以父组件这一笔写在后面。
 * `notice` 带序号是为了让每次恢复都能重新写一遍（lint 也不许 effect 里
 * 自己 setState，所以序号用 ref 记、不在 effect 里清）。
 */
export function useDraftPersistence({
  project,
  applyProject,
  setStatusMessage,
  draftKey = DRAFT_RECORD_KEY,
}: SgueDraftOptions): SgueDraftState {
  /** 已经读过存稿的键；换工程后读完新键之前不自动保存，免得把当前画面写进别的工程。 */
  const readKey = useRef<string | null>(null);
  const [status, setStatus] = useState(DRAFT_STATUS_IDLE);
  const [offer, setOffer] = useState(false);
  /** 自动保存的闸门：有存稿时关着，直到用户恢复或丢弃。 */
  const [gate, setGate] = useState(false);
  const [notice, setNotice] = useState<{ text: string; seq: number } | null>(null);
  const noticeSeq = useRef(0);
  /** 写入队列 —— 串行化，同一时刻只有一个事务。 */
  const chain = useRef<Promise<void>>(Promise.resolve());
  /**
   * 挂载时读到的草稿副本。原站点「恢复草稿」用的是**挂载时读进内存的那一份**
   * （bundle 里 onClick 直接 `tn(yc(S))`，点击时不再碰 IndexedDB）—— 所以记录在
   * 点之前被删掉时，原站照样把工程恢复出来。克隆若在点击时重读库，遇到记录不在
   * 就会报「草稿读取失败」并且不 applyProject ⇒ 用户可见后果是草稿永久丢失。
   */
  const mountDraft = useRef<unknown | null>(null);

  const announce = useCallback((text: string) => {
    noticeSeq.current += 1;
    setNotice({ text, seq: noticeSeq.current });
  }, []);

  // 挂载只读一次：有存稿 ⇒ 弹恢复条并把闸门关着（原站实测：有存稿刷新后
  // 到 1.2s 都没出现「正在保存…」）；没有 ⇒ 开闸门，900ms 后写第一笔。
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const stored = await readDraft(draftKey);
        if (cancelled) return;
        readKey.current = draftKey;
        if (stored === null) setGate(true);
        else {
          mountDraft.current = stored;
          setGate(false);
          setOffer(true);
        }
      } catch {
        if (cancelled) return;
        readKey.current = draftKey;
        setStatusMessage(DRAFT_STATUS_READ_FAILED);
        setGate(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setStatusMessage, draftKey]);

  // 自动保存：闸门开着时，工程每变一次就重置计时器，900ms 后写一笔。
  useEffect(() => {
    if (!gate || readKey.current !== draftKey) return;
    const timer = setTimeout(() => {
      const payload = toDraftPayload(project);
      chain.current = chain.current
        .catch(() => {
          /* 上一笔失败不影响下一笔 —— 原站的链也是这么接的 */
        })
        .then(async () => {
          setStatus(DRAFT_STATUS_SAVING);
          try {
            await writeDraft(payload, draftKey);
            setStatus(DRAFT_STATUS_SAVED);
          } catch {
            setStatus(DRAFT_STATUS_FAILED);
          }
        });
    }, DRAFT_AUTOSAVE_DELAY);
    return () => clearTimeout(timer);
  }, [gate, project, draftKey]);

  const restore = useCallback(() => {
    void (async () => {
      // 先读库（另一标签页可能写进了更新的存稿），读不到就退回挂载副本 ——
      // 原站点击时用的正是挂载副本，所以「记录被删」不该让草稿丢掉。
      let stored = mountDraft.current;
      try {
        const fresh = await readDraft(draftKey);
        if (fresh !== null) stored = fresh;
      } catch {
        /* 读库失败 ≠ 没有草稿：手里那份还能用 */
      }
      if (stored === null) {
        // 挂载时没有、点击时也没有 —— 真的没什么可恢复的。
        setOffer(false);
        announce(DRAFT_STATUS_READ_FAILED);
        return;
      }
      try {
        applyProject(fromDraftPayload(stored));
        setOffer(false);
        setGate(true); // 闸门重开：900ms 后把恢复出来的工程再存一笔（原站实测）
        announce(DRAFT_STATUS_RESTORED);
      } catch {
        // 解析失败时恢复条留着，用户还能再点一次（原站的 setOffer/setGate 也在 try 内）。
        announce(DRAFT_STATUS_READ_FAILED);
      }
    })();
  }, [announce, applyProject, draftKey]);

  const discard = useCallback(() => {
    // 原站实测：关条后不动左格、不动工程，900ms 后把当前示例存成新草稿。
    setOffer(false);
    setGate(true);
  }, []);

  // notice 的落地：只往父组件的 setStatusMessage 写，不在 effect 里动自己的
  // state（lint 的 react-hooks/set-state-in-effect 不许，序号已保证每笔都写）。
  const writtenNotice = useRef(0);
  useEffect(() => {
    if (notice === null || notice.seq === writtenNotice.current) return;
    writtenNotice.current = notice.seq;
    setStatusMessage(notice.text);
  }, [notice, setStatusMessage]);

  return { status, offer, restore, discard };
}
