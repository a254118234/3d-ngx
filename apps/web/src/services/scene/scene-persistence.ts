import type { SceneDocument } from "@idt/shared-types";
import {
  saveSceneBindings,
  saveSceneWidgets,
  sceneScopeTopologyPatch,
  validateSceneScopeContext,
  TopologyApi,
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

const TOPOLOGY_META_WRITERS = new Set(["TENANT_ADMIN", "SYS_ADMIN"]);

export function canUpdateTopologyMeta(client: GuardClient): boolean {
  return TOPOLOGY_META_WRITERS.has(client.getState().authority ?? "");
}

/**
 * 只有用户真的改过名才把名字写回平台。
 *
 * 本机副本里的 `scene.name` 可能是旧模型文件名（例如换模型时留下的 GLB 内部名），
 * 每次保存都带上它会把平台上已经改正的大屏名称冲掉。
 * `platform.topologyName` 记录的是上次从平台读到或写成功的名字，两者一致就不发。
 */
export function topologyNamePatch(doc: SceneDocument): { name?: string } {
  const name = doc.scene.name?.trim();
  if (!name || name === doc.platform?.topologyName?.trim()) return {};
  return { name };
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
  const scopeProblems = validateSceneScopeContext(input.document);
  if (scopeProblems.length) {
    throw new Error(`大屏范围绑定无效：${scopeProblems.join("；")}`);
  }
  let saved = await saveScene(input.document, input.note);
  const topologyId = saved.platform?.topologyId;
  let persistence: ScenePersistenceState = {
    available: false,
    bindingsSource: "local-draft",
    widgetsSource: "empty",
  };
  let sceneWidgets = input.sceneWidgets;

  if (topologyId) {
    if (input.client && canUpdateTopologyMeta(input.client)) {
      // 保存链路使用本次会话的客户端，避免读取全局客户端造成跨账号串请求。
      // 拓扑元数据接口仅企业/系统管理员可写；项目用户调用必然 403，故跳过（可用整改 A1）。
      const topologyApi = new TopologyApi(input.client);
      const glb = saved.platform?.glb;
      // 内置模型也要写回，否则换成上传模型后再也恢复不到原版（后端只接受 /models/ 下的 glb/gltf）。
      const objectKey = glb?.objectKey?.trim() || "";
      const savable = objectKey.startsWith("builtin-model:")
        ? /^builtin-model:\/models\/[A-Za-z0-9._-]+\.(glb|gltf)$/.test(objectKey)
        : Boolean(objectKey);
      const platformGlb = savable ? { objectKey, fileName: glb?.fileName } : undefined;
      const namePatch = topologyNamePatch(saved);
      await topologyApi.update(topologyId, {
        ...namePatch,
        ...sceneScopeTopologyPatch(saved),
        // 换模型后保存即写入平台引用，换浏览器也能看到新模型（可用整改 A3）。
        ...(platformGlb ? { glb: platformGlb } : {}),
      });
      if (namePatch.name && saved.platform) {
        saved = { ...saved, platform: { ...saved.platform, topologyName: namePatch.name } };
      }
    }
    const bindings = await saveSceneBindings(input.client, topologyId, saved.bindings);
    const layoutWithSources = sceneWidgets
      ? {
          ...sceneWidgets,
          dataSources: saved.dataSources ?? [],
          // 空间映射属于 3D 场景实例，和部件布局一起落到平台，避免换浏览器丢失。
          spatialMappings: saved.spatialMappings ?? [],
        }
      : sceneWidgets;
    const widgets = await saveSceneWidgets(input.client, topologyId, layoutWithSources, undefined, saved.scene.id);
    sceneWidgets = widgets.document;
    if (input.client && (bindings.source !== "platform" || widgets.source !== "platform")) {
      // 已连平台却落到本机：不能静默提示成功，否则用户以为已入库（可用整改）。
      throw new Error("平台保存失败，改动仅暂存在本机浏览器，请检查网络后重新保存");
    }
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
