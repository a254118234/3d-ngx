import type { SceneEntity } from "@idt/shared-types";
import { NGX_CARD_CLS, NGX_LABEL_CLS } from "../../components/ngx-inspector-ui";

/** 仅展示对象信息（对齐 2D 检查器卡片视觉规范）。 */
export function PropertyPanel({ entity }: { entity?: SceneEntity }) {
  if (!entity) {
    return (
      <div style={{ padding: 14 }}>
        <div className={NGX_CARD_CLS} style={{ color: "#9fb5d1", fontSize: 12.5 }}>
          在场景中点选模型，或从设备列表选择。
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: 14 }}>
      <div className={NGX_CARD_CLS}>
        <div className="ngx-insp-card-title">
          <span>构件信息</span>
          <span className="ngx-insp-badge">三维节点</span>
        </div>
        <div className={NGX_LABEL_CLS}>
          <span>名称</span>
          <div style={{ color: "#e6f0fc", fontSize: 13, fontWeight: 600 }}>{entity.name}</div>
        </div>
        <div className={NGX_LABEL_CLS}>
          <span>节点标识</span>
          <div style={{ color: "#7dd3fc", fontFamily: "monospace", fontSize: 12 }}>
            {entity.nodeName || entity.name || "未命名对象"}
          </div>
        </div>
        <div style={{ color: "#7f95b5", fontSize: 12, lineHeight: 1.55 }}>
          模型位置以 GLB 为准，这里只做可视化与绑定，不会改写模型里的坐标。
        </div>
      </div>
    </div>
  );
}
