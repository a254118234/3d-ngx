import { Button, Modal, Table, Tag, Tooltip } from "antd";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { routes } from "../../constants/routes";
import type { CustomerSceneRow } from "../../services/scene/customer-scenes";
import { loadBindingOverview, type BindingOverviewRow } from "./binding-overview";

/**
 * 绑定总览：一张表看全项目每块三维大屏绑了哪些区域、多少设备、还差什么。
 * 点“去核对”直接进设计模式并打开“核对绑定”面板。
 */
export function BindingOverviewDialog({
  open,
  rows,
  onClose,
}: {
  open: boolean;
  rows: CustomerSceneRow[];
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [data, setData] = useState<BindingOverviewRow[] | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setData(null);
    void loadBindingOverview(rows).then((next) => {
      if (!cancelled) setData(next);
    });
    return () => { cancelled = true; };
  }, [open, rows]);

  const openBindings = (topologyId: string, panel: "bindings" | "spatial") => {
    navigate(`${routes.studioEditor(topologyId)}?panel=${panel}`);
  };

  return (
    <Modal
      title="绑定总览"
      open={open}
      onCancel={onClose}
      footer={null}
      width={1080}
      centered
      data-testid="binding-overview-dialog"
    >
      <p style={{ margin: "0 0 12px", color: "var(--ngx-color-muted)", fontSize: 13 }}>
        数据来自平台，和换一台电脑看到的一致。“待配置”不为 0 的大屏，运行时会有卡片显示不出数据。
      </p>
      <Table<BindingOverviewRow>
        rowKey="topologyId"
        size="middle"
        loading={!data}
        dataSource={data ?? []}
        pagination={false}
        columns={[
          {
            title: "大屏",
            dataIndex: "name",
            render: (name: string, row) => (
              <div>
                <div style={{ fontWeight: 600 }}>{name}</div>
                <div style={{ fontSize: 12, color: "var(--ngx-color-muted)" }}>{row.model}</div>
              </div>
            ),
          },
          {
            title: "所属项目 · 范围",
            render: (_, row) => `${row.siteName} · ${row.scope}`,
          },
          {
            title: "已绑设备",
            align: "center",
            render: (_, row) => (
              <Tooltip title={`模型里 ${row.boundObjects} 个对象已对应到平台设备`}>
                <b>{row.boundDevices}</b> 台
              </Tooltip>
            ),
          },
          { title: "卡片", dataIndex: "cards", align: "center" },
          {
            title: "空间映射",
            align: "center",
            render: (_, row) => row.spatialMappings ? `${row.spatialMappings} 处` : <span style={{ color: "var(--ngx-color-muted)" }}>未映射</span>,
          },
          {
            title: "待配置",
            align: "center",
            render: (_, row) => row.error
              ? <Tooltip title={row.error}><Tag color="default">读取失败</Tag></Tooltip>
              : row.pending
                ? <Tag color="orange">{row.pending} 项</Tag>
                : <Tag color="green">已配齐</Tag>,
          },
          {
            title: "",
            align: "right",
            render: (_, row) => (
              <span style={{ display: "inline-flex", gap: 6 }}>
                <Button size="small" type={row.pending ? "primary" : "default"} onClick={() => openBindings(row.topologyId, "bindings")}>去核对</Button>
                <Button size="small" onClick={() => openBindings(row.topologyId, "spatial")}>看区域</Button>
              </span>
            ),
          },
        ]}
      />
    </Modal>
  );
}
