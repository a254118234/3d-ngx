import { Spin } from "antd";
import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import { customerScopePath } from "../../auth/access";
import { writeLastCustomerId, usableCustomerId } from "../../auth/customer-scope";
import { EditorShell } from "../../features/scene-editor/EditorShell";
import { Original3dVisualHost } from "../../features/scene-runtime/Original3dVisualHost";
import {
  SciFiSceneTransition,
  consumePendingSciFiWarp,
  peekPendingSciFiWarp,
  type SciFiWarpState,
} from "../../features/scene-runtime/SciFiSceneTransition";
import { fetchRemoteTransitionConfig } from "../../services/transition/transition-registry";
import { SceneOpenFailed } from "../entry/SceneOpenFailed";
import { useCustomerName } from "../entry/useCustomerName";
import { useSceneStore } from "../../stores/scene.store";
import { useSelectionStore } from "../../stores/selection.store";

export function StudioEditorPage() {
  const { sceneId } = useParams();
  const [searchParams] = useSearchParams();
  const useClassicEditor = searchParams.get("classicEditor") === "1";
  const { role, customerId } = useAuthSession();
  const load = useSceneStore((s) => s.load);
  const reset = useSceneStore((s) => s.reset);
  const loading = useSceneStore((s) => s.loading);
  const document = useSceneStore((s) => s.document);
  const error = useSceneStore((s) => s.error);
  const scopeId = usableCustomerId(customerId) ?? usableCustomerId(document?.platform?.customerId);
  const customerName = useCustomerName(scopeId);
  const [activeWarp, setActiveWarp] = useState<SciFiWarpState | null>(() =>
    useClassicEditor ? peekPendingSciFiWarp(sceneId) : null,
  );

  useEffect(() => {
    if (!useClassicEditor) return;
    void fetchRemoteTransitionConfig();
    if (sceneId) {
      const pending = consumePendingSciFiWarp(sceneId);
      if (pending) setActiveWarp(pending);
      void load(sceneId, { role, customerId: usableCustomerId(customerId) });
    }
    return () => {
      reset();
      useSelectionStore.getState().clear();
    };
  }, [useClassicEditor, sceneId, load, reset, role, customerId]);

  useEffect(() => {
    const id = usableCustomerId(customerId) ?? usableCustomerId(document?.platform?.customerId);
    if (id) writeLastCustomerId(id);
  }, [customerId, document?.platform?.customerId]);

  if (!useClassicEditor && sceneId) {
    return <Original3dVisualHost sceneId={sceneId} mode="studio" />;
  }

  if (loading) {
    if (activeWarp) {
      return (
        <div className="page" style={{ background: "#030915" }}>
          <SciFiSceneTransition
            phase="hold"
            targetName={activeWarp.targetName}
            direction={activeWarp.direction}
            animationId={activeWarp.animationId}
            startedAt={activeWarp.startedAt}
            durationMs={activeWarp.durationMs}
            skippable={false}
          />
        </div>
      );
    }
    return (
      <div
        className="page"
        style={{ alignItems: "center", justifyContent: "center", color: "var(--ngx-color-muted)", background: "var(--ngx-color-bg)" }}
      >
        <Spin description="正在打开场景" />
      </div>
    );
  }
  if (error || !document) {
    return (
      <SceneOpenFailed
        message={error}
        backTo={customerScopePath(scopeId)}
        backLabel={scopeId ? "返回场景管理" : "返回选择客户"}
        customerName={customerName}
      />
    );
  }

  return (
    <>
      <EditorShell />
      {activeWarp ? (
        <SciFiSceneTransition
          phase="reveal"
          targetName={activeWarp.targetName}
          direction={activeWarp.direction}
          animationId={activeWarp.animationId}
          startedAt={activeWarp.startedAt}
          durationMs={activeWarp.durationMs}
          onComplete={() => setActiveWarp(null)}
        />
      ) : null}
    </>
  );
}
