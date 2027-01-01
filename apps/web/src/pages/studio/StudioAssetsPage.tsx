
import { Button, Card, Empty, Tag, Typography, Upload, message } from "antd";
import { useEffect, useState } from "react";
import { importAssetFile, deleteAsset, listAssets } from "../../services/asset/assetService";
import type { StoredAsset } from "../../services/storage/db";

const MODEL_TYPES = new Set(["glb", "gltf", "gsplat"]);

export function StudioAssetsPage() {
  const [rows, setRows] = useState<StoredAsset[]>([]);
  const refresh = () => void listAssets().then((assets) => setRows(assets.filter((asset) => MODEL_TYPES.has(asset.type))));
  useEffect(() => { refresh(); }, []);

  return (
    <div className="page">
      <div className="page-body">
        <div className="page-head">
          <div>
            <h1 className="page-title">模型库</h1>
            <p className="page-sub">统一管理 GLB、GLTF 和 GSplat 模型，设计器和创建场景向导复用同一资产服务。</p>
          </div>
          <Upload
            accept=".glb,.gltf,.splat,.ply,.sog,.ksplat"
            showUploadList={false}
            beforeUpload={async (file) => {
              try {
                await importAssetFile(file);
                message.success("已导入");
                refresh();
              } catch (error) {
                message.error(error instanceof Error ? error.message : "导入失败");
              }
              return false;
            }}
          >
            <Button type="primary">导入文件</Button>
          </Upload>
        </div>
        {rows.length === 0 ? <Empty description="还没有资源" /> : (
          <div className="card-grid">
            {rows.map((a) => (
              <Card key={a.id} title={a.name} extra={a.type.toUpperCase()} actions={[
                <Button type="link" danger key="del" onClick={() => void deleteAsset(a.id).then(refresh)}>删除</Button>,
              ]}>
                <Typography.Text type="secondary">
                  <Tag color={a.type === "gsplat" ? "purple" : "blue"}>{a.type.toUpperCase()}</Tag>
                  {formatSize(a.fileSize)} · {a.status === "ready" ? "可用" : a.status}
                </Typography.Text>
                {a.type === "gsplat" ? <div style={{ marginTop: 8 }}>GSplat 资源由独立加载器处理，不会按普通网格解析。</div> : null}
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function formatSize(size?: number): string {
  if (!size) return "—";
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
}
