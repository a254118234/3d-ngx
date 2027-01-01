import type { SceneDocument } from "@idt/shared-types";
import {
  saveSceneBindings,
  saveSceneWidgets,
  type GuardClient,
  type SceneWidgetsDocument,
} from "@idt/data-adapter";
import { saveScene } from "./sceneService";

export interface ScenePersistenceState {
  available: boolean;
  bindingsSource: "platform" | "local-draft";
  widgetsSource: "platform" | "local-draft" | "empty";
}

export interface SceneAggregatePersistenceInput {
  document: SceneDocument;
  sceneWidgets: SceneWidgetsDocument | null;
  client: GuardClient | null;
  note?: string;
}

export interface SceneAggregatePersistenceResult {
  document: SceneDocument;
  sceneWidgets: SceneWidgetsDocument | null;
  persistence: ScenePersistenceState;
}

/**
 * 旧版场景曾把模板卡片直接塞进布局。新版设计器只接收 kit 产生的外围卡片，
 * 旧布局在打开时清空，避免旧医院卡片继续伪装成新设计器内容。
 */
export function isLegacySceneWidgetsDocument(layout: SceneWidgetsDocument | null | undefined): boolean {
  if (!layout?.widgets?.length) return false;
  // 天骄套件由场景仓库负责按版本迁移。只有没有版本号的残缺数据才清空。
  if (layout.kitId === "tianjiao-cockpit") return (layout.kitVersion ?? 0) <= 0;
  if (layout.kitId) return false;
  if (layout.templateId || layout.templateDraft || layout.interfaceBindings?.length || layout.regionTitles) return true;
  return layout.widgets.some((widget) =>
    /^(hospital|campus|chiller|legacy|sx5h)-/i.test(`${widget.id} ${widget.type}`),
  );
}

/**
 * 场景聚合的唯一保存入口。
 *
 * 这里暂时复用现有三个存储适配器，先把保存顺序、数据源同步和回写状态
 * 收口到一个 seam。后续接入服务端事务或 outbox 时只需要替换这个模块。
 */
export async function persistSceneAggregate(
  input: SceneAggregatePersistenceInput,
): Promise<SceneAggregatePersistenceResult> {
  const saved = await saveScene(input.document, input.note);
  const topologyId = saved.platform?.topologyId;
  let persistence: ScenePersistenceState = {
    available: false,
    bindingsSource: "local-draft",
    widgetsSource: "empty",
  };
  let sceneWidgets = input.sceneWidgets;

  if (topologyId) {
    const bindings = await saveSceneBindings(input.client, topologyId, saved.bindings);
    const layoutWithSources = sceneWidgets && saved.dataSources
      ? { ...sceneWidgets, dataSources: saved.dataSources }
      : sceneWidgets;
    const widgets = await saveSceneWidgets(input.client, topologyId, layoutWithSources, undefined, saved.scene.id);
    sceneWidgets = widgets.document;
    persistence = {
      available: bindings.source === "platform" || widgets.source === "platform",
      bindingsSource: bindings.source,
      widgetsSource: widgets.source,
    };
  } else if (sceneWidgets) {
    const widgets = await saveSceneWidgets(null, null, sceneWidgets, undefined, saved.scene.id);
    sceneWidgets = widgets.document;
    persistence = {
      ...persistence,
      widgetsSource: "local-draft",
    };
  }

  return { document: saved, sceneWidgets, persistence };
}
