import { useAuthSession } from "../../auth/AuthSession";
import { Original3dVisualHost } from "../../features/scene-runtime/Original3dVisualHost";

export function DefaultRuntimePage() {
  const { customerId } = useAuthSession();
  const defaultSceneId =
    customerId && customerId !== "customer-002"
      ? "7ab70310-ef37-11f1-ab10-4ba0b32640cd"
      : "7eb44bf0-ef85-11f1-ab10-4ba0b32640cd";
  return <Original3dVisualHost mode="runtime" sceneId={defaultSceneId} />;
}
