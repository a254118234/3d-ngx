import { Spin } from "antd";
import { lazy, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { parseSceneOwner } from "@idt/data-adapter";
import type { SceneOwnerRef } from "@idt/shared-types";
import { useAuthSession } from "../../auth/AuthSession";
import { canDesignProjectScene } from "../../auth/adopt-session-from-url";
import { customerScopePath } from "../../auth/access";
import { usableCustomerId, writeLastCustomerId } from "../../auth/customer-scope";
import { RuntimeShell } from "../../features/scene-runtime/RuntimeShell";
import {
  SciFiSceneTransition,
  ensureInitialEnterWarp,
  peekPendingSciFiWarp,
} from "../../features/scene-runtime/SciFiSceneTransition";
import { routes } from "../../constants/routes";
import { visibleSceneLabel } from "../../services/scene/scene-label";
import { fetchRemoteTransitionConfig } from "../../services/transition/transition-registry";
import { SceneOpenFailed } from "../entry/SceneOpenFailed";
import { useCustomerName } from "../entry/useCustomerName";
import { useSceneStore } from "../../stores/scene.store";
import { useSelectionStore } from "../../stores/selection.store";

const EditorShell = lazy(() => import("../../features/scene-editor/EditorShell").then((m) => ({ default: m.EditorShell })));

export default function ClassicTwinRuntime({ sceneId }: { sceneId?: string }) {
  const { role, customerId } = useAuthSession();
  const [searchParams] = useSearchParams();
  const designMode = canDesignProjectScene(role) && searchParams.get("mode") === "design";
  const owner = parseSceneOwnerFromParams(searchParams);
  const load = useSceneStore((s) => s.load);
  const reset = useSceneStore((s) => s.reset);
  const loading = useSceneStore((s) => s.loading);
  const document = useSceneStore((s) => s.document);
  const error = useSceneStore((s) => s.error);

  useEffect(() => {
    void fetchRemoteTransitionConfig();
    if (sceneId) {
      ensureInitialEnterWarp(sceneId, visibleSceneLabel(undefined, undefined, sceneId));
      void load(sceneId, { role, customerId: usableCustomerId(customerId), ...(owner ? { owner } : {}) });
    }
    return () => {
      reset();
      useSelectionStore.getState().clear();
    };
  }, [sceneId, load, reset, role, customerId, owner?.type, owner?.id]);

  const scopeId = usableCustomerId(customerId) ?? usableCustomerId(document?.platform?.customerId);
  const customerName = useCustomerName(scopeId);

  useEffect(() => {
    if (scopeId) writeLastCustomerId(scopeId);
  }, [scopeId]);

  if (loading) {
    const warp = peekPendingSciFiWarp(sceneId);
    if (warp) {
      return (
        <div className="page" style={{ background: "#030915" }}>
          <SciFiSceneTransition
            phase="hold"
            targetName={warp.targetName}
            direction={warp.direction}
            animationId={warp.animationId}
            startedAt={warp.startedAt}
            durationMs={warp.durationMs}
            skippable={false}
          />
        </div>
      );
    }
    return (
      <div
        className="page"
        style={{
          alignItems: "center",
          justifyContent: "center",
          color: "var(--ngx-color-muted)",
          background: "var(--ngx-color-bg)",
        }}
      >
        <Spin />
      </div>
    );
  }

  if (error || !document) {
    const tenantBack = customerScopePath(scopeId);
    return (
      <SceneOpenFailed
        message={error}
        backTo={role === "tenant" ? tenantBack : routes.runtime}
        backLabel={role === "tenant" ? (scopeId ? "返回场景管理" : "返回选择项目") : "返回默认场景"}
        customerName={customerName}
      />
    );
  }
  if (designMode) return <EditorShell />;
  return <RuntimeShell />;
}

function parseSceneOwnerFromParams(params: URLSearchParams): SceneOwnerRef | undefined {
  const type = params.get("ownerType");
  const id = params.get("ownerId");
  if (!type || !id) return undefined;
  return parseSceneOwner({
    type,
    id,
    name: params.get("ownerName") || undefined,
    path: params.get("ownerPath") || undefined,
    dimension: params.get("scopeDimension") || undefined,
  });
}
