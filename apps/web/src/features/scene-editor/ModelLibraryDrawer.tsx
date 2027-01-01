import { Alert, Button, Drawer, Empty, List, Tag, Typography, Upload, message } from "antd";
import { useEffect, useState } from "react";
import type { ScenePlatformRef } from "@idt/shared-types";
import { getTopologyApi } from "@idt/data-adapter";
import type { StoredAsset } from "../../services/storage/db";
import { attachRemoteAsset, deleteAsset, importAssetFile, listAssets } from "../../services/asset/assetService";
import styles from "./ModelLibraryDrawer.module.css";

const MODEL_TYPES = new Set(["glb", "gltf", "gsplat"]);

export function ModelLibraryDrawer({
  open,
  onClose,
  onSelect,
  protectedAssetId,
  platform,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (asset: StoredAsset) => void;
  /** 当前场景正在使用的模型不可从库中删除，避免删除后画布变成空模型。 */
  protectedAssetId?: string;
  /** 当前场景上下文，用于把 GLB 直接写入腾讯云 COS。 */
  platform?: ScenePlatformRef;
}) {
  const [rows, setRows] = useState<StoredAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  const refresh = () => {
    setLoading(true);
    setLoadError(undefined);
    void listAssets()
      .then((assets) => setRows(assets.filter((asset) => MODEL_TYPES.has(asset.type))))
      .catch((error) => {
        setRows([]);
        setLoadError(error instanceof Error ? error.message : "模型库读取失败");
      })
      .finally(() => setLoading(false));
  };

  const removeAsset = async (asset: StoredAsset) => {
    if (asset.id === protectedAssetId) {
      message.warning("当前场景正在使用该模型，请先切换模型再删除");
      return;
    }
    try {
      await deleteAsset(asset.id);
      message.success(`已删除模型：${asset.name}`);
      refresh();
    } catch (error) {
      message.error(error instanceof Error ? error.message : "模型删除失败");
    }
  };

  useEffect(() => {
    if (open) refresh();
  }, [open]);

  return (
    <Drawer
      title="模型库"
      open={open}
      onClose={onClose}
      placement="left"
      size={430}
      styles={{ body: { padding: 14 } }}
      data-testid="model-library-drawer"
    >
      <div className={styles.intro}>
        这里选择大屏中央的 3D 模型或高斯泼溅实景模型，周围的信息卡片会保留不变。二维工艺图请进入独立的二维组态设计器。
      </div>
      <Upload
        accept=".glb,.gltf,.splat,.ply,.sog,.ksplat"
        showUploadList={false}
        beforeUpload={async (file) => {
          try {
            const stored = await importAssetFile(file, { source: "scene-model-library" });
            const isGlb = /\.glb$/i.test(file.name);
            const siteId = platform?.siteId?.trim();
            const topologyId = platform?.topologyId?.trim();
            if (isGlb && siteId && topologyId) {
              try {
                const remote = await getTopologyApi().uploadAsset(file, { kind: "glb", siteId, topologyId });
                await attachRemoteAsset(stored.id, remote);
                message.success(`已上传到腾讯云 COS 并加入模型库：${file.name}`);
              } catch (error) {
                message.warning(error instanceof Error ? `本地模型已保留，COS 上传失败：${error.message}` : "本地模型已保留，COS 上传失败");
              }
            } else {
              message.success(`已加入本地模型库：${file.name}`);
            }
            refresh();
          } catch (error) {
            message.error(error instanceof Error ? error.message : "模型上传失败");
          }
          return false;
        }}
      >
        <Button type="primary" block>上传模型</Button>
      </Upload>
      {loadError ? <Alert type="warning" showIcon message={loadError} className={styles.alert} /> : null}
      <List
        loading={loading}
        className={styles.list}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="模型库暂无资源" /> }}
        dataSource={rows}
        renderItem={(asset) => (
          <List.Item
            key={asset.id}
            actions={[
              <Button key="use" type="link" onClick={() => { onSelect(asset); onClose(); }}>用于当前场景</Button>,
              <Button
                key="delete"
                type="link"
                danger
                disabled={asset.id === protectedAssetId}
                title={asset.id === protectedAssetId ? "当前场景正在使用" : undefined}
                onClick={() => void removeAsset(asset)}
              >删除</Button>,
            ]}
          >
            <List.Item.Meta
              title={<span className={styles.assetName}>{asset.name}</span>}
              description={
                <span className={styles.assetMeta}>
                  <Tag color={asset.type === "gsplat" ? "purple" : "blue"}>{asset.type.toUpperCase()}</Tag>
                  {formatSize(asset.fileSize)} · {asset.status === "ready" ? "可用" : asset.status}
                </span>
              }
            />
          </List.Item>
        )}
      />
      <Typography.Text type="secondary" className={styles.note}>
        GLB 会在有项目空间上下文时同步到腾讯云 COS，并记录 objectKey。没有上下文时先保留本地草稿，保存场景时再上传。
      </Typography.Text>
    </Drawer>
  );
}

function formatSize(size?: number): string {
  if (!size) return "—";
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}
