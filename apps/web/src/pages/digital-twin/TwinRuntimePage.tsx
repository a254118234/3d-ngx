import { lazy, Suspense, useEffect } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import { usableCustomerId, writeLastCustomerId } from "../../auth/customer-scope";
import { Original3dVisualHost } from "../../features/scene-runtime/Original3dVisualHost";

const ClassicTwinRuntime = lazy(() => import("./ClassicTwinRuntime"));

export function TwinRuntimePage() {
  const { sceneId } = useParams();
  const [searchParams] = useSearchParams();
  const useClassicRuntime = searchParams.get("classicRuntime") === "1";
  const { customerId } = useAuthSession();

  useEffect(() => {
    const cid = usableCustomerId(customerId);
    if (cid) writeLastCustomerId(cid);
  }, [customerId]);

  if (!useClassicRuntime && sceneId) {
    return <Original3dVisualHost sceneId={sceneId} mode="runtime" />;
  }

  return (
    <Suspense fallback={<div className="page" style={{ background: "#030915" }} />}>
      <ClassicTwinRuntime sceneId={sceneId} />
    </Suspense>
  );
}
