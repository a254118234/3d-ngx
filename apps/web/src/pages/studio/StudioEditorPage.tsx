import { lazy, Suspense, useEffect } from "react";
import { useParams } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import { usableCustomerId, writeLastCustomerId } from "../../auth/customer-scope";

const ClassicStudioEditor = lazy(() => import("./ClassicStudioEditor"));

export function StudioEditorPage() {
  const { sceneId } = useParams();
  const { customerId } = useAuthSession();

  useEffect(() => {
    const id = usableCustomerId(customerId);
    if (id) writeLastCustomerId(id);
  }, [customerId]);

  return (
    <Suspense fallback={<div className="page" style={{ background: "#030915" }} />}>
      <ClassicStudioEditor sceneId={sceneId} />
    </Suspense>
  );
}
