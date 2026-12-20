import { TbInput } from "@/components/TbFields";
import { Drawer } from "antd";
import { useMemo, useState } from "react";
import { assetUrl } from "../../config/asset-base";
import {
  CHILLER_MANUAL_FILENAME,
  CHILLER_MANUAL_PDF_URL,
  CHILLER_MANUAL_REVISION,
  MANUAL_FAULT_CODES,
  MANUAL_GLYCOL_TABLE,
  MANUAL_MODBUS_REGISTERS,
  MANUAL_NOMINAL_SPECS,
} from "../../services/manual/chiller-unit-manual";
import styles from "./UnitManualDrawer.module.css";

type ManualTab = "specs" | "modbus" | "faults" | "pdf";

export function UnitManualDrawer(props: {
  open: boolean;
  onClose: () => void;
  initialTab?: ManualTab;
}) {
  const [tab, setTab] = useState<ManualTab>(props.initialTab ?? "specs");
  const [faultQuery, setFaultQuery] = useState("");

  const filteredFaults = useMemo(() => {
    const q = faultQuery.trim().toLowerCase();
    if (!q) return MANUAL_FAULT_CODES;
    return MANUAL_FAULT_CODES.filter((item) =>
      `${item.code} ${item.category} ${item.title} ${item.trigger} ${item.action}`.toLowerCase().includes(q),
    );
  }, [faultQuery]);

  return (
    <Drawer
      open={props.open}
      onClose={props.onClose}
      size="min(780px, 100vw)"   /* antd 6：width 已废弃，size 接受 number/string */
      title={
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ color: "#f8fafc", fontSize: 15, fontWeight: 600 }}>
            📘 {CHILLER_MANUAL_FILENAME}
          </span>
          <span style={{ color: "#94a3b8", fontSize: 11.5, fontWeight: 400 }}>
            设备文档源：/Volumes/Data/workspace/设备文档 · 版本 {CHILLER_MANUAL_REVISION}
          </span>
        </div>
      }
      styles={{
        header: { background: "#091526", borderBottom: "1px solid rgba(56,189,248,0.22)" },
        body: { overflow: "hidden", minHeight: 0, background: "#071120", padding: "14px 18px" },
      }}
    >
      <div className={styles.drawerBody} data-testid="unit-manual-drawer">
        <div className={styles.tabBar}>
          <div className={styles.tabs}>
            <button
              type="button"
              className={`${styles.tabBtn} ${tab === "specs" ? styles.tabBtnActive : ""}`}
              onClick={() => setTab("specs")}
            >
              工况包络与防冻表
            </button>
            <button
              type="button"
              className={`${styles.tabBtn} ${tab === "modbus" ? styles.tabBtnActive : ""}`}
              onClick={() => setTab("modbus")}
            >
              §17 Modbus 点表与三维联动
            </button>
            <button
              type="button"
              className={`${styles.tabBtn} ${tab === "faults" ? styles.tabBtnActive : ""}`}
              onClick={() => setTab("faults")}
            >
              §18 故障代码排障速查
            </button>
            <button
              type="button"
              className={`${styles.tabBtn} ${tab === "pdf" ? styles.tabBtnActive : ""}`}
              onClick={() => setTab("pdf")}
            >
              原版 PDF 手册全文
            </button>
          </div>
          <a
            href={assetUrl(CHILLER_MANUAL_PDF_URL)}
            target="_blank"
            rel="noreferrer"
            className={styles.openLink}
          >
            新窗口打开原版 PDF ↗
          </a>
        </div>

        {tab === "specs" ? (
          <div className={styles.scrollArea}>
            <div className={styles.sectionTitle}>一、机组额定技术参数与水力边界</div>
            <div className={styles.specGrid}>
              {MANUAL_NOMINAL_SPECS.map((item) => (
                <div key={item.label} className={styles.specCard}>
                  <div className={styles.specLabel}>
                    <span>{item.label}</span>
                    <span className={styles.specSource}>{item.source}</span>
                  </div>
                  <div className={styles.specVal}>{item.value}</div>
                </div>
              ))}
            </div>

            <div className={styles.sectionTitle}>二、冬季乙二醇防冻冰点与压降修正表（手册 §8.6 p.67）</div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>质量浓度</th>
                    <th>溶液冰点</th>
                    <th>安全出水下限（≥10K 裕度）</th>
                    <th>板换水压降修正系数</th>
                  </tr>
                </thead>
                <tbody>
                  {MANUAL_GLYCOL_TABLE.map((row) => (
                    <tr key={row.concentration}>
                      <td><span className={styles.codeBadge}>{row.concentration}</span></td>
                      <td>{row.freezingPoint}</td>
                      <td>{row.safeMinOutlet}</td>
                      <td>{row.pressureDropFactor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={styles.sectionTitle}>三、三维机柜组 GLB 内置 HMI Schema 状态与动作映射</div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>GLB 节点</th>
                    <th>内置状态与动作剪辑</th>
                    <th>遥测键 (Telemetry)</th>
                    <th>服务端属性 (SERVER_SCOPE)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><span className={styles.codeBadge}>1 ~ 9</span> 模块机</td>
                    <td>风扇旋转 <code>spin:fan</code>、指示灯 <code>blink:led</code>、控制面板启停</td>
                    <td><code>sys_run_state</code>、<code>water_out_temp</code>、<code>power_total</code>、<code>load_rate</code></td>
                    <td><code>rated_cooling_kw</code>、<code>glycol_pct</code>、<code>nominal_water_dp_kpa</code></td>
                  </tr>
                  <tr>
                    <td><span className={styles.codeBadge}>XV-101 ~ XV-109</span></td>
                    <td>电动阀 <code>open / close</code> + 关阀变红 + 支管停流变暗</td>
                    <td><code>valve_open</code>（随模块机运行联锁）</td>
                    <td>—</td>
                  </tr>
                  <tr>
                    <td><span className={styles.codeBadge}>立式管道离心泵 / _2</span></td>
                    <td>压力表摆针 <code>swing:gauge</code> + 主管蝶阀 <code>V-101..106</code> 水流</td>
                    <td><code>running</code>、<code>pump_freq</code>、<code>pv_power_kw</code></td>
                    <td><code>rated_flow_m3h</code>、<code>rated_head_m</code></td>
                  </tr>
                  <tr>
                    <td><span className={styles.codeBadge}>PLC控制柜 / _2</span></td>
                    <td>运行灯闪烁 <code>blink:led</code>、柜门开合 <code>swing:door</code></td>
                    <td><code>running</code>、<code>online_slaves</code>、<code>cabinet_door_open</code></td>
                    <td><code>protocol_spec</code></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {tab === "modbus" ? (
          <div className={styles.scrollArea}>
            <div className={styles.sectionTitle}>第 17 章 MODBUS RTU 通讯寄存器点表（9600 bps, 8N1, 扫描周期 ≥500ms）</div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>寄存器</th>
                    <th>类型</th>
                    <th>手册参数名</th>
                    <th>平台标准键 / RPC</th>
                    <th>量纲与联动说明</th>
                  </tr>
                </thead>
                <tbody>
                  {MANUAL_MODBUS_REGISTERS.map((r) => (
                    <tr key={r.register}>
                      <td><span className={styles.codeBadge}>{r.register}</span></td>
                      <td>{r.funcCode}</td>
                      <td style={{ color: "#f8fafc", fontWeight: 500 }}>{r.name}</td>
                      <td><span className={styles.codeBadge}>{r.telemetryKey}</span></td>
                      <td>
                        <div style={{ color: "#bae6fd" }}>{r.rangeAndUnit}</div>
                        <div style={{ color: "#94a3b8", fontSize: 11.5 }}>{r.note}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {tab === "faults" ? (
          <div className={styles.scrollArea}>
            <TbInput
              type="search"
              className={styles.searchInput}
              placeholder="输入故障码或关键词筛选（如 SW754、RT823、VF115、防冻、滤网、高压）…"
              value={faultQuery}
              onChange={(e) => setFaultQuery(e.target.value)}
            />
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>故障代码</th>
                    <th>保护分类</th>
                    <th>触发机理与现场处置规程</th>
                    <th>复位寄存器</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFaults.map((f) => (
                    <tr key={f.code}>
                      <td><span className={styles.faultCodeBadge}>{f.code}</span></td>
                      <td style={{ whiteSpace: "nowrap" }}>{f.category}</td>
                      <td>
                        <div style={{ color: "#f8fafc", fontWeight: 600 }}>{f.title}</div>
                        <div style={{ color: "#94a3b8", marginTop: 2 }}>触发：{f.trigger}</div>
                        <div style={{ color: "#7dd3fc", marginTop: 2 }}>处置：{f.action}</div>
                      </td>
                      <td><span className={styles.codeBadge}>{f.resetReg}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {tab === "pdf" ? (
          <iframe
            title={CHILLER_MANUAL_FILENAME}
            src={assetUrl(CHILLER_MANUAL_PDF_URL)}
            className={styles.pdfFrame}
          />
        ) : null}
      </div>
    </Drawer>
  );
}
