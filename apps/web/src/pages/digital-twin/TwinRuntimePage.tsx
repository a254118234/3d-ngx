import { lazy, Suspense, useEffect } from "react";
import { useParams } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import { usableCustomerId, writeLastCustomerId } from "../../auth/customer-scope";

const ClassicTwinRuntime = lazy(() => import("./ClassicTwinRuntime"));

export function TwinRuntimePage() {
  const { sceneId } = useParams();
  const { customerId } = useAuthSession();

  useEffect(() => {
    const cid = usableCustomerId(customerId);
    if (cid) writeLastCustomerId(cid);
  }, [customerId]);

  return (
    <Suspense fallback={<div className="page" style={{ background: "#030915" }} />}>
      <ClassicTwinRuntime sceneId={sceneId} />
    </Suspense>
  );
}
