import { useState } from "react";
import { NgxSelect } from "@/components/ngx-inspector-ui";
import type { ScenePlatformRef } from "@idt/shared-types";
import {
  widgetScopeKey,
  type SceneWidget,
  type SceneWidgetScope,
  type TopologySite,
  type TopologyScopeOption,
} from "@idt/data-adapter";
import { widgetBindableDevices } from "./widget-values";
import styles from "./WidgetOverlay.module.css";
import { assetPickerErrorText, useAssetAttributeKeys, useCustomerAssets } from "../../hooks/useAssetPicker";

function scopeSelectValue(scope?: SceneWidgetScope): string {
  return widgetScopeKey(scope) ?? "";
}

function ScopeBinder(props: {
  widget: SceneWidget;
  platform?: ScenePlatformRef;
  sites: TopologySite[];
  aggregate: boolean;
  scopeOptionsAvailable?: boolean;
  locationOptions?: TopologyScopeOption[];
  onChange: (scope: SceneWidgetScope | undefined) => void;
}) {
  const { platform, sites } = props;
  const options: Array<{ value: string; label: string; scope: SceneWidgetScope }> = [];
  if (platform?.siteId) {
    options.push({
      value: `site:${platform.siteId}`,
      label: platform.siteName ? `本场景项目空间（${platform.siteName}）` : "本场景项目空间",
      scope: { kind: "site", siteId: platform.siteId, siteName: platform.siteName },
    });
  }
  if (platform?.topologyId) {
    options.push({
      value: `topology:${platform.topologyId}`,
      label: platform.topologyName ? `本场景拓扑（${platform.topologyName}）` : "本场景拓扑",
      scope: {
        kind: "topology",
        topologyId: platform.topologyId,
        topologyName: platform.topologyName,
        siteId: platform.siteId,
        siteName: platform.siteName,
      },
    });
  }
  for (const location of props.locationOptions ?? []) {
    if (!location.id || options.some((item) => item.value === `location:${location.id}`)) continue;
    options.push({
      value: `location:${location.id}`,
      label: location.path ? `位置（${location.path}）` : `位置（${location.name}）`,
      scope: {
        kind: "location",
        locationId: location.id,
        locationName: location.name,
        locationPath: location.path,
        siteId: platform?.siteId,
        siteName: platform?.siteName,
        topologyId: platform?.topologyId,
        topologyName: platform?.topologyName,
      },
    });
  }
  for (const site of sites) {
    if (site.id && !options.some((item) => item.value === `site:${site.id}`)) {
      options.push({
        value: `site:${site.id}`,
        label: site.name ? `项目空间（${site.name}）` : `项目空间 ${site.id}`,
        scope: { kind: "site", siteId: site.id, siteName: site.name },
      });
    }
  }

  return (
    <>
      <label className={styles.field}>
        <span>{props.aggregate ? "汇总范围" : "先限定范围（可选）"}</span>
        <NgxSelect
          data-testid="widget-scope-select"
          ariaLabel={props.aggregate ? "汇总范围" : "先限定范围（可选）"}
          value={scopeSelectValue(props.widget.scope)}
          onChange={(value) => props.onChange(options.find((item) => item.value === value)?.scope)}
          options={[
            { value: "", label: props.aggregate ? "选择项目空间、位置或本场景拓扑" : "不限定，直接选设备" },
            ...options,
          ]}
        />
      </label>
      {props.aggregate ? (
        <p className={styles.hint}>选中范围后，这张卡会按范围内的实时设备自动汇总。没有选范围时不会用模型上已绑的设备凑数。</p>
      ) : (
        <p className={styles.hint}>限定范围只缩小下面的设备列表，不会自动出数，还要再选实时设备和测点。</p>
      )}
      {props.scopeOptionsAvailable ? (
        <p className={styles.hint}>位置范围会按位置根节点过滤设备。能耗历史汇总仍遵循后台已提供的项目空间统计口径。</p>
      ) : null}
    </>
  );
}

function slotPresetsForType(type: string, slotCount: number): Array<Partial<import("@idt/data-adapter").SceneWidgetSlot> & { key: string; label: string }> {
  if (type === "metric-card") {
    return [
      { key: "main", label: "主值" },
      { key: "left", label: "左分解" },
      { key: "right", label: "右分解" },
    ];
  }
  if (type === "ratio-ring") {
    const groups = Math.max(1, Math.ceil(slotCount / 2) || 1);
    const list: Array<{ key: string; label: string }> = [];
    for (let index = 0; index < groups; index += 1) {
      list.push({ key: `used-${index}`, label: `已用 ${index + 1}` });
      list.push({ key: `total-${index}`, label: `总数 ${index + 1}` });
    }
    return list;
  }
  if (type === "gauge-ring") {
    /*
     * 仪表默认**两槽一组**：值 + 量程（2026-11-23）。
     *
     * 量程那格用 `constant` 预设 100：百分比类指标占绝大多数，
     * 预填 100 就能直接用；要改成 kW 量程就在配置面板里改一个数，
     * 不用再去找一个「上报总量」的设备。
     *
     * 注意：预设里的 constant 会被用户后续覆盖，所以它只是**起点**，
     * 不是写死的——`parseWidgetSlot` 两边的值优先。
     */
    const groups = Math.max(1, Math.ceil(slotCount / 2) || 1);
    const list: Array<{ key: string; label: string; constant?: number }> = [];
    for (let index = 0; index < groups; index += 1) {
      list.push({ key: `value-${index}`, label: `当前值 ${index + 1}` });
      list.push({ key: `max-${index}`, label: `满量程 ${index + 1}`, constant: 100 });
    }
    return list;
  }
  if (type === "trend-chart") {
    const count = Math.max(1, slotCount);
    return Array.from({ length: count }, (_, index) => ({ key: `series-${index}`, label: `系列 ${index + 1}` }));
  }
  return [{ key: "value", label: "绑定设备" }];
}

/**
 * 槽位绑定器（2026-11-23 起支持资产属性）。
 *
 * <h2>为什么用「来源」切换而不是两个独立下拉</h2>
 *
 * 一个槽只能有一种来源：要么读设备遥测，要么读资产属性。
 * 并排放两个下拉会让人以为可以同时填，填完却只有一种生效 ——
 * 那种「填了没用」的状态最难排查。
 *
 * <h2>资产模式只用于「设备级指标表达不了的东西」</h2>
 *
 * 装机容量、投运日期、合同编号这类属于资产自身属性，设备上没有；
 * 而机组出水温度仍应走设备遥测（有 ts、有新鲜度）。
 * 所以资产下拉只列客户资产、属性下拉只列该资产已存在的属性键。
 */
function SlotBinder(props: {
  label: string;
  slot?: import("@idt/data-adapter").SceneWidgetSlot;
  bindOptions: ReturnType<typeof widgetBindableDevices>;
  customerId?: string;
  onBind: (deviceId: string, telemetryKey?: string) => void;
  onBindAsset: (assetId: string, attributeKey?: string) => void;
}) {
  const slot = props.slot;
  // 首次切换来源时还没有资产 ID，保留本槽的选择以便继续选择资产。
  const [choosingAsset, setChoosingAsset] = useState(false);
  const assetMode = Boolean(slot?.assetId || (!slot?.deviceId && choosingAsset));
  const assets = useCustomerAssets(props.customerId, assetMode && Boolean(props.customerId));
  const attrs = useAssetAttributeKeys(slot?.assetId, assetMode);
  const assetError = assetPickerErrorText(assets.error);
  const attrError = assetPickerErrorText(attrs.error);

  return (
    <>
      <label className={styles.field}>
        <span>{props.label} · 来源</span>
        <NgxSelect
          ariaLabel={`${props.label} · 来源`}
          value={assetMode ? "asset" : "device"}
          onChange={(value) => {
            if (assetMode === (value === "asset")) return;
            setChoosingAsset(value === "asset");
            if (value === "asset") props.onBindAsset("", undefined);
            else props.onBind("", undefined);
          }}
          options={[{ value: "device", label: "设备遥测" }, { value: "asset", label: "资产属性" }]}
        />
      </label>

      {assetMode ? (
        <>
          <label className={styles.field}>
            <span>资产</span>
            <NgxSelect
              ariaLabel="资产"
              value={slot?.assetId ?? ""}
              onChange={(value) => {
                setChoosingAsset(!value);
                props.onBindAsset(value, undefined);
              }}
              options={[
                { value: "", label: assets.loading ? "读取中…" : "选择资产" },
                ...assets.assets.map((item) => ({ value: item.id, label: item.label || item.name })),
              ]}
            />
          </label>
          {assetError ? <p className={styles.hint}>{assetError}</p> : null}
          {slot?.assetId ? (
            <label className={styles.field}>
              <span>属性</span>
              <NgxSelect
                ariaLabel="属性"
                value={slot.attributeKey ?? ""}
                onChange={(value) => props.onBindAsset(slot.assetId!, value)}
                options={[
                  { value: "", label: attrs.loading ? "读取中…" : "选择属性" },
                  ...attrs.attributes.map((item) => ({ value: item.key, label: item.key })),
                ]}
              />
            </label>
          ) : null}
          {attrError ? <p className={styles.hint}>{attrError}</p> : null}
          {slot?.assetId && !attrs.loading && !attrs.attributes.length && !attrError ? (
            <p className={styles.hint}>这个资产还没有任何属性。先在设备/资产管理里写入属性值。</p>
          ) : null}
        </>
      ) : (
        <>
          <label className={styles.field}>
            <span>{props.label}</span>
            <NgxSelect
              ariaLabel={props.label}
              value={slot?.deviceId ?? ""}
              onChange={(value) => props.onBind(value)}
              options={[
                { value: "", label: "选择实时设备" },
                ...props.bindOptions.map((item) => ({ value: item.deviceId, label: item.deviceName || item.deviceId })),
              ]}
            />
          </label>
          {slot?.deviceId ? (
            <label className={styles.field}>
              <span>遥测或属性</span>
              <NgxSelect
                ariaLabel="遥测或属性"
                value={slot.telemetryKey || slot.key || ""}
                onChange={(value) => props.onBind(slot.deviceId!, value)}
                options={(props.bindOptions.find((item) => item.deviceId === slot.deviceId)?.keys ?? []).map(
                  (item) => ({ value: item.telemetryKey, label: item.label }),
                )}
              />
            </label>
          ) : null}
        </>
      )}
    </>
  );
}

export { scopeSelectValue, ScopeBinder, slotPresetsForType, SlotBinder };
