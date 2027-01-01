import { Spin } from "antd";
import { useEffect, useState } from "react";
import { useAuthSession } from "../../auth/AuthSession";
import { customerScopePath } from "../../auth/access";
import { usableCustomerId, writeLastCustomerId } from "../../auth/customer-scope";
import { EditorShell } from "../../features/scene-editor/EditorShell";
import {
  SciFiSceneTransition,
  consumePendingSciFiWarp,
  isTianjiaoScene,
  peekPendingSciFiWarp,
  type SciFiWarpState,
} from "../../features/scene-runtime/SciFiSceneTransition";
import { fetchRemoteTransitionConfig } from "../../services/transition/transition-registry";
import { SceneOpenFailed } from "../entry/SceneOpenFailed";
import { useCustomerName } from "../entry/useCustomerName";
import { useSceneStore } from "../../stores/scene.store";
import { useSelectionStore } from "../../stores/selection.store";

export default function ClassicStudioEditor({ sceneId }: { sceneId?: string }) {
  const { role, customerId } = useAuthSession();
  const load = useSceneStore((s) => s.load);
  const reset = useSceneStore((s) => s.reset);
  const loading = useSceneStore((s) => s.loading);
  const document = useSceneStore((s) => s.document);
  const error = useSceneStore((s) => s.error);
  const scopeId = usableCustomerId(customerId) ?? usableCustomerId(document?.platform?.customerId);
  const customerName = useCustomerName(scopeId);
  const [activeWarp, setActiveWarp] = useState<SciFiWarpState | null>(() =>
    isTianjiaoScene(sceneId) ? null : peekPendingSciFiWarp(sceneId),
  );

  useEffect(() => {
    void fetchRemoteTransitionConfig();
    if (sceneId) {
      const pending = consumePendingSciFiWarp(sceneId);
      if (isTianjiaoScene(sceneId)) {
        if (pending) {
          // 天骄科技园直接打开设计器，丢弃可能残留的运行态过场。
          setActiveWarp(null);
        }
      } else if (pending) {
        setActiveWarp(pending);
      }
      void load(sceneId, { role, customerId: usableCustomerId(customerId) });
    }
    return () => {
      reset();
      useSelectionStore.getState().clear();
    };
  }, [sceneId, load, reset, role, customerId]);

  useEffect(() => {
    const id = usableCustomerId(customerId) ?? usableCustomerId(document?.platform?.customerId);
    if (id) writeLastCustomerId(id);
  }, [customerId, document?.platform?.customerId]);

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
        style={{
          alignItems: "center",
          justifyContent: "center",
          color: "var(--ngx-color-muted)",
          background: "var(--ngx-color-bg)",
        }}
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
        backLabel={scopeId ? "返回场景管理" : "返回选择项目"}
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
