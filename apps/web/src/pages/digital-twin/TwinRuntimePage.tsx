import { lazy, Suspense, useEffect, useMemo, useCallback } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import { usableCustomerId, writeLastCustomerId } from "../../auth/customer-scope";
import { parseRiskFocus } from "../../features/scene-runtime/RiskLocation";
import { Original3dVisualHost } from "../../features/scene-runtime/Original3dVisualHost";
import { PageLoading } from "../../components/PageLoading";

const ClassicTwinRuntime = lazy(() => import("./ClassicTwinRuntime"));

export function TwinRuntimePage() {
  const { sceneId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const focus = useMemo(() => parseRiskFocus(sceneId, searchParams), [sceneId, searchParams]);
  const consume = useCallback(() => {
    const params = new URLSearchParams(searchParams);
    for (const key of ["focusDeviceId", "siteId", "date"]) params.delete(key);
    if (window.location.pathname.endsWith("/runtime/" + sceneId)) {
      setSearchParams(params, { replace: true });
    }
  }, [sceneId, searchParams, setSearchParams]);
  useEffect(() => {
    if (!focus && searchParams.has("focusDeviceId")) consume();
  }, [consume, focus, searchParams]);
  const useClassicRuntime = searchParams.get("classicRuntime") === "1";
  const { customerId } = useAuthSession();

  useEffect(() => {
    const cid = usableCustomerId(customerId);
    if (cid) writeLastCustomerId(cid);
  }, [customerId]);

  if ((!useClassicRuntime || focus) && sceneId) {
    return <Original3dVisualHost sceneId={sceneId} mode="runtime" riskFocus={focus} consumeRiskFocus={consume} />;
  }

  return (
    <Suspense fallback={<PageLoading label="正在加载三维运行态" />}>
      <ClassicTwinRuntime sceneId={sceneId} />
    </Suspense>
  );
}
