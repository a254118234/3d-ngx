import { lazy, Suspense, useEffect } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import { usableCustomerId, writeLastCustomerId } from "../../auth/customer-scope";
import { Original3dVisualHost } from "../../features/scene-runtime/Original3dVisualHost";

const ClassicStudioEditor = lazy(() => import("./ClassicStudioEditor"));

export function StudioEditorPage() {
  const { sceneId } = useParams();
  const [searchParams] = useSearchParams();
  const useClassicEditor = searchParams.get("classicEditor") === "1";
  const { customerId } = useAuthSession();

  useEffect(() => {
    const id = usableCustomerId(customerId);
    if (id) writeLastCustomerId(id);
  }, [customerId]);

  if (!useClassicEditor && sceneId) {
    return <Original3dVisualHost sceneId={sceneId} mode="studio" />;
  }

  return (
    <Suspense fallback={<div className="page" style={{ background: "#030915" }} />}>
      <ClassicStudioEditor sceneId={sceneId} />
    </Suspense>
  );
}
