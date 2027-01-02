import { Alert, Button, Empty, Select, Spin, Tag } from "antd";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Device, SceneDocument, SceneScopeDimension, SceneSpatialMapping } from "@idt/shared-types";
import { getConnectedGuardClient, getTopologyApi, listRealtimeDevices, resolveSceneScope, type TopologyScopeOption } from "@idt/data-adapter";
import styles from "./SpatialMappingPanel.module.css";

function mappingId(entityId: string): string {
  return `spatial-${entityId}`;
}

export function SpatialMappingPanel({
  document,
  devices,
  selectedEntityId: preferredEntityId,
  onChange,
  onSelectEntity,
  onClose,
}: {
  document: SceneDocument;
  devices: Device[];
  selectedEntityId?: string | null;
  onChange: (next: SceneDocument, history: string) => void;
  onSelectEntity?: (entityId: string, nodeName?: string) => void;
  onClose: () => void;
}) {
  const mappingForEntity = (entity: SceneDocument["entities"][number]) =>
    document.spatialMappings?.find(
      (item) => item.sceneEntityId === entity.id || item.sceneEntityId === entity.nodeName || item.nodeName === entity.nodeName,
    );
  const bindingForEntity = (entity: SceneDocument["entities"][number]) =>
    document.bindings.find(
      (item) => item.sceneEntityId === entity.id || item.sceneEntityId === entity.nodeName,
    );
  const firstConfiguredEntity = document.entities.find((entity) => mappingForEntity(entity) || bindingForEntity(entity));
  const initialEntityId =
    (preferredEntityId && document.entities.some((entity) => entity.id === preferredEntityId) ? preferredEntityId : undefined)
    || firstConfiguredEntity?.id
    || document.entities[0]?.id
    || null;
  const [locations, setLocations] = useState<TopologyScopeOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadNote, setLoadNote] = useState<string>();
  const [locationDevices, setLocationDevices] = useState<Device[]>([]);
  const [locationDeviceState, setLocationDeviceState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [selectedId, setSelectedId] = useState<string | null>(initialEntityId);
  const selected = document.entities.find((entity) => entity.id === selectedId);
  const selectedMapping = selected ? mappingForEntity(selected) : undefined;
  const selectedBinding = selected ? bindingForEntity(selected) : undefined;
  const sceneDimension = resolveSceneScope(document).dimension;
  const [mappingDimension, setMappingDimension] = useState<SceneScopeDimension>(selectedMapping?.scopeDimension ?? sceneDimension);
  const previousSelectedId = useRef(selectedId);
  const selectedScopeId = selectedMapping?.scopeId || selectedMapping?.locationId;

  const scopeQueryViewType = useMemo(() => {
    if (mappingDimension === "logical") {
      const kind = selectedMapping?.scopeKind?.trim().toLowerCase() || "";
      if (kind.includes("item") || kind.includes("分项")) return "item";
      if (kind.includes("usage") || kind.includes("energy") || kind.includes("能耗")) return "usage";
      return "area";
    }
    const viewType = document.platform?.viewType?.trim().toLowerCase();
    return viewType && !["logical", "physical", "item", "area", "usage"].includes(viewType) ? viewType : "space";
  }, [document.platform?.viewType, mappingDimension, selectedMapping?.scopeKind]);
  const persistedScopeOption = useMemo<TopologyScopeOption | undefined>(() => {
    if (!selectedMapping || !selectedScopeId) return undefined;
    return {
      id: selectedScopeId,
      name: selectedMapping.scopeName || selectedMapping.locationName || selectedScopeId,
      path: selectedMapping.scopePath || selectedMapping.locationPath,
      type: selectedMapping.scopeKind,
      kind: selectedMapping.scopeKind,
      level: selectedMapping.level,
    };
  }, [selectedMapping, selectedScopeId]);

  useEffect(() => {
    if (previousSelectedId.current === selectedId) return;
    previousSelectedId.current = selectedId;
    setMappingDimension(selectedMapping?.scopeDimension ?? sceneDimension);
    // 仅在切换模型节点时从文档恢复作用域。切换当前节点的作用域会先清空旧映射，
    // 若监听 selectedMapping 变化会把刚选的逻辑区域立即重置回场景默认物理区域。
  }, [sceneDimension, selectedId, selectedMapping?.scopeDimension]);

  // 模型导入/替换后实体列表可能变化，避免面板继续引用已不存在的节点，
  // 或在面板打开时一直停留在空选中态。
  useEffect(() => {
    if (preferredEntityId && document.entities.some((entity) => entity.id === preferredEntityId)) {
      setSelectedId(preferredEntityId);
      return;
    }
    if (selectedId && document.entities.some((entity) => entity.id === selectedId)) return;
    setSelectedId(
      document.entities.find((entity) => mappingForEntity(entity) || bindingForEntity(entity))?.id
      || document.entities[0]?.id
      || null,
    );
  }, [document.entities, document.bindings, document.spatialMappings, preferredEntityId, selectedId]);

  useEffect(() => {
    const locationId = selectedScopeId;
    const siteId = document.platform?.siteId;
    if (!locationId || !siteId) {
      setLocationDevices([]);
      setLocationDeviceState("idle");
      return;
    }
    if (!getConnectedGuardClient()) {
      setLocationDevices([]);
      setLocationDeviceState("error");
      return;
    }
    let cancelled = false;
    // 切换位置后先清掉上一位置的设备，等待新范围返回期间保持收口。
    setLocationDevices([]);
    setLocationDeviceState("loading");
    void listRealtimeDevices({
      siteId,
      topologyId: document.platform?.topologyId,
      roots: [locationId],
      scopeDimension: mappingDimension,
      customerId: document.platform?.customerId,
    })
      .then((result) => {
        if (cancelled) return;
        setLocationDevices(result);
        setLocationDeviceState("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setLocationDevices([]);
        setLocationDeviceState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [document.platform?.customerId, document.platform?.siteId, document.platform?.topologyId, mappingDimension, selectedScopeId]);

  useEffect(() => {
    const siteId = document.platform?.siteId;
    if (!siteId) {
      setLocations([]);
      setLoadNote("当前场景没有关联项目空间");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadNote(undefined);
    let api: ReturnType<typeof getTopologyApi>;
    try {
      api = getTopologyApi();
    } catch {
      setLocations([]);
      setLoadNote("后台连接尚未就绪，可先使用场景已有范围或手动映射");
      setLoading(false);
      return;
    }
    void api
      .scopeOptions(siteId, scopeQueryViewType)
      .then((result) => {
        if (cancelled) return;
        const options = persistedScopeOption && !result.data.options.some((item) => item.id === persistedScopeOption.id)
          ? [persistedScopeOption, ...result.data.options]
          : result.data.options;
        setLocations(options);
        if (result.missing) setLoadNote("后台位置接口暂不可用，可先使用场景已有范围或手动映射");
        else if (!result.data.options.length && persistedScopeOption) setLoadNote("当前值来自已保存映射，后台暂未返回其他替换候选");
        else if (!result.data.options.length) setLoadNote("后台没有返回可选位置，请检查项目空间范围配置");
      })
      .catch(() => {
        if (!cancelled) {
          setLocations(persistedScopeOption ? [persistedScopeOption] : []);
          setLoadNote("后台位置读取失败，未修改现有映射");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [document.platform?.siteId, mappingDimension, persistedScopeOption, scopeQueryViewType]);

  const locationOptions = useMemo(
    () => locations.map((item) => ({ value: item.id, label: item.path ? `${item.name}（${item.path}）` : item.name })),
    [locations],
  );
  const deviceOptions = useMemo(
    () => {
      const candidates = selectedScopeId
        ? locationDevices
        : devices;
      const options = candidates.map((item) => ({ value: item.id, label: `${item.label || item.name} · ${item.id}` }));
      const currentDeviceId = selectedBinding?.deviceId || selectedBinding?.target?.entityId;
      if (currentDeviceId && !options.some((item) => item.value === currentDeviceId)) {
        options.unshift({ value: currentDeviceId, label: `${selectedBinding?.deviceName || currentDeviceId} · ${currentDeviceId}` });
      }
      return options;
    },
    [devices, locationDevices, selectedBinding, selectedScopeId],
  );
  const sceneRootLabel = document.platform?.rootNames?.[0] || document.platform?.topologyName || "未设置";

  const changeDimension = (next: SceneScopeDimension) => {
    if (!selected) return;
    setMappingDimension(next);
    const restMappings = (document.spatialMappings ?? []).filter(
      (item) => item.sceneEntityId !== selected.id && item.sceneEntityId !== selected.nodeName && item.nodeName !== selected.nodeName,
    );
    const restBindings = document.bindings.filter((item) => item.sceneEntityId !== selected.id && item.sceneEntityId !== selected.nodeName);
    onChange(
      {
        ...document,
        spatialMappings: restMappings.length ? restMappings : undefined,
        bindings: restBindings,
      },
      next === "logical" ? "切换到逻辑区域" : "切换到物理区域",
    );
  };

  const changeLocation = (locationId: string | undefined) => {
    if (!selected) return;
    const location = locations.find((item) => item.id === locationId);
    const locationChanged = selectedScopeId !== location?.id;
    const rest = (document.spatialMappings ?? []).filter(
      (item) => item.sceneEntityId !== selected.id && item.sceneEntityId !== selected.nodeName && item.nodeName !== selected.nodeName,
    );
    const nextMappings: SceneSpatialMapping[] = location
      ? [
          ...rest,
          {
            id: mappingId(selected.id),
            sceneEntityId: selected.id,
            nodeName: selected.nodeName,
            ...(mappingDimension === "physical"
              ? { locationId: location.id, locationName: location.name, locationPath: location.path }
              : {}),
            scopeDimension: mappingDimension,
            scopeId: location.id,
            scopeName: location.name,
            scopePath: location.path,
            scopeKind: location.kind || location.type,
            level: location.level,
            source: "topology",
            status: "mapped",
          },
        ]
      : rest;
    // 位置是设备可见范围的上界。位置切换后，旧设备绑定不能继续留在文档里，
    // 否则编辑器会显示一个不属于新位置的设备，运行态也会产生跨位置数据。
    const nextBindings = locationChanged
      ? document.bindings.filter((item) => item.sceneEntityId !== selected.id)
      : document.bindings;
    onChange(
      {
        ...document,
        spatialMappings: nextMappings.length ? nextMappings : undefined,
        bindings: nextBindings,
      },
      locationChanged ? "切换后台空间位置并清理设备映射" : "映射后台空间位置",
    );
  };

  const changeDevice = (deviceId: string | undefined) => {
    if (!selected) return;
    const rest = document.bindings.filter((item) => item.sceneEntityId !== selected.id && item.sceneEntityId !== selected.nodeName);
    if (!deviceId) {
      onChange({ ...document, bindings: rest }, "解除设备映射");
      return;
    }
    const device = (selectedScopeId ? locationDevices : devices).find((item) => item.id === deviceId);
    if (!device) return;
    const existing = selectedBinding;
    onChange(
      {
        ...document,
        bindings: [
          ...rest,
          {
            id: existing?.id || `binding-${selected.id}`,
            sceneEntityId: selected.id,
            deviceId: device.id,
            deviceName: device.label || device.name,
            telemetryMappings: existing?.telemetryMappings ?? [],
            actionMappings: existing?.actionMappings ?? [],
            statusMapping: existing?.statusMapping,
            target: { entityType: "DEVICE", entityId: device.id, name: device.label || device.name },
            points: existing?.points ?? [],
          },
        ],
      },
      "映射后台设备",
    );
  };

  return (
    <aside className={styles.panel} data-testid="spatial-mapping-panel">
      <header className={styles.header}>
        <div>
          <strong>空间 / 位置 / 设备</strong>
          <span>{document.platform?.siteName || "未关联项目空间"} · 场景根范围：{sceneRootLabel}</span>
        </div>
        <Button type="text" onClick={onClose}>关闭</Button>
      </header>
      {loadNote ? <Alert type="warning" showIcon message={loadNote} className={styles.alert} /> : null}
      <div className={styles.content}>
        <section className={styles.entityList} aria-label="模型节点">
          <div className={styles.sectionTitle}>模型节点</div>
          {!document.entities.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="模型暂无可映射节点" /> : null}
          {document.entities.map((entity) => {
            const mapping = mappingForEntity(entity);
            const binding = bindingForEntity(entity);
            return (
              <button
                type="button"
                key={entity.id}
                className={`${styles.entity} ${selectedId === entity.id ? styles.entityActive : ""}`}
                onClick={() => {
                  setSelectedId(entity.id);
                  onSelectEntity?.(entity.id, entity.nodeName);
                }}
              >
                <span className={styles.entityName}>{entity.name}</span>
                <span className={styles.entityMeta}>
                  <Tag color={mapping ? "green" : "default"}>
                    {mapping ? (mapping.scopeDimension === "logical" ? "已映射逻辑区域" : "已映射物理位置") : "未映射区域"}
                  </Tag>
                  <Tag color={binding ? "blue" : "default"}>{binding ? "已绑定设备" : "未绑定设备"}</Tag>
                </span>
              </button>
            );
          })}
        </section>
        <section className={styles.detail} aria-label="映射详情">
          {!selected ? (
            <Empty description="选择一个模型节点" />
          ) : (
            <>
              <div className={styles.detailTitle}>{selected.name}</div>
              <div className={styles.nodeName}>{selected.nodeName || selected.id}</div>
              <label className={styles.field}>
                <span>作用域类型</span>
                <Select
                  value={mappingDimension}
                  options={[
                    { value: "physical", label: "物理区域" },
                    { value: "logical", label: "逻辑区域" },
                  ]}
                  onChange={changeDimension}
                />
              </label>
              <label className={styles.field}>
                <span>{mappingDimension === "logical" ? "逻辑区域" : "物理区域"}</span>
                {loading ? <Spin size="small" /> : null}
                <Select
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  value={selectedScopeId}
                  options={locationOptions}
                  placeholder="未设置，点击选择项目空间中的位置"
                  onChange={changeLocation}
                />
              </label>
              <label className={styles.field}>
                <span>后台设备</span>
                {selectedScopeId && locationDeviceState === "loading" ? <Spin size="small" /> : null}
                <Select
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  value={selectedBinding?.deviceId || selectedBinding?.target?.entityId}
                  options={deviceOptions}
                  placeholder={`未设置，点击选择该${mappingDimension === "logical" ? "逻辑区域" : "物理区域"}对应的设备`}
                  onChange={changeDevice}
                />
              </label>
              {selectedScopeId && locationDeviceState === "ready" && !locationDevices.length ? (
                <div className={styles.hint}>该位置当前没有可见设备，设备绑定已按位置范围收口。</div>
              ) : null}
              {selectedScopeId && locationDeviceState === "error" ? (
                <Alert type="warning" showIcon message="位置设备读取失败，已隐藏项目内其他位置的设备，避免跨位置误绑。" />
              ) : null}
              <div className={styles.hint}>
                {mappingDimension === "logical" ? "逻辑区域映射保存分组 ID" : "物理区域映射保存位置 ID"}，设备绑定继续保存设备 ID。模型坐标仍由 GLB 节点和实体 transform 管理。
                {!selectedMapping ? ` 当前场景只有根范围（${sceneRootLabel}），尚未给该模型节点设置${mappingDimension === "logical" ? "逻辑区域" : "物理区域"}。` : ""}
              </div>
            </>
          )}
        </section>
      </div>
    </aside>
  );
}
