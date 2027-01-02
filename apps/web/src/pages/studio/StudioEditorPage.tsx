import { Spin } from "antd";
import { lazy, Suspense, useEffect } from "react";
import { useParams } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import { usableCustomerId, writeLastCustomerId } from "../../auth/customer-scope";

const loadClassicStudioEditor = () => import("./ClassicStudioEditor");
const ClassicStudioEditor = lazy(loadClassicStudioEditor);

/**
 * 项目场景库进入后会在后台预取设计器依赖，避免首次点击设计时出现空白瀑布。
 * 预取只加载代码模块，不读取场景数据，也不会改变当前页面状态。
 */
export function preloadStudioEditor(): void {
  void loadClassicStudioEditor();
}

export function StudioEditorPage() {
  const { sceneId } = useParams();
  const { customerId } = useAuthSession();

  useEffect(() => {
    const id = usableCustomerId(customerId);
    if (id) writeLastCustomerId(id);
  }, [customerId]);

  return (
    <Suspense
      fallback={
        <div
          className="page"
          style={{
            minHeight: "100vh",
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
            background: "#030915",
            color: "var(--ngx-color-muted, #94a3b8)",
          }}
        >
          <Spin />
          <span>正在打开三维设计器…</span>
        </div>
      }
    >
      <ClassicStudioEditor sceneId={sceneId} />
    </Suspense>
  );
}
