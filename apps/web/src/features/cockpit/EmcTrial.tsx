import { TbDetailRow } from "@/components/TbListRow";
import { TbInput, TbSelect } from "@/components/TbFields";
import { useState } from "react";
import { HudPanel } from "./CockpitCharts";
import { useCockpitFlow } from "./CockpitFlow";
import { chinaDate, chinaTime, evidenceCsv, fetchRollup, meterPairs, numberOf, trial, verificationWindows } from "./energy-evidence";
import styles from "./CockpitBigScreenHud.module.css";

export function exportEvidence(name: string, content: Parameters<typeof evidenceCsv>[0]) {
  const url = URL.createObjectURL(new Blob([evidenceCsv(content)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name + "-" + chinaDate() + ".csv";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function evidenceValue(value: unknown, digits = 2) {
  const n = numberOf(value);
  return n == null ? "—" : n.toLocaleString("zh-CN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function EvidenceMetrics({ values }: { values: Array<[string, string, string?]> }) {
  return <div className={styles.triGrid}>{values.map(([label, value, unit]) =>
    <div className={styles.kpiBox} key={label}>
      <div className={styles.kpiLabel}>{label}</div>
      <div className={styles.kpiVal} style={{color:value.startsWith("-") ? "#ffc484" : undefined}}>
        {value}{unit && value !== "—" && <span className={styles.kpiUnit}>{unit}</span>}
      </div>
    </div>)}</div>;
}

const dateLabels = {
  baselineFrom: "基线期起始", baselineTo: "基线期截止", verifyFrom: "核验期起始", verifyTo: "核验期截止",
};
const fmt = evidenceValue;

export function EmcTrial({ site, label, customer }: { site: string; label: string; customer?: string | null }) {
  const { focus, go, clearFocus } = useCockpitFlow();
  const [dates, setDates] = useState(() => ({
    baselineFrom: chinaDate(-30), baselineTo: chinaDate(-16), verifyFrom: chinaDate(-15), verifyTo: chinaDate(-1),
  }));
  const [id, setId] = useState(focus.deviceId || "");
  const [meters, setMeters] = useState<ReturnType<typeof meterPairs>>([]);
  const [rate, setRate] = useState("");
  const [share, setShare] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const meter = meters.find(m => m.id === id);
  const price = numberOf(rate);
  const pct = numberOf(share);
  const invalidPrice = !!rate && (price == null || price < 0);
  const invalidShare = !!share && (pct == null || pct < 0 || pct > 100);
  const result = meter && !invalidPrice && !invalidShare ? trial(meter, price, pct) : null;
  async function read() {
    setMeters([]); setNote(""); setBusy(true);
    try {
      const windows = verificationWindows(dates);
      const [baseline, verify] = await Promise.all([fetchRollup(site, windows.baseline), fetchRollup(site, windows.verify)]);
      const matches = meterPairs(baseline, verify);
      setMeters(matches);
      setNote(!matches.length ? "两期未找到同一块纳入汇总的物理电表。请核对表计关系及上报，缺记录不能按零电量计算。" :
        id && !matches.some(m => m.id === id) ? "原设备未匹配两期电表，请重新选择。" : "");
    } catch (error) {
      setNote(error instanceof Error ? error.message : "读取失败，请稍后重试。");
    } finally { setBusy(false); }
  }
  function download() {
    if (!meter || !result) return;
    exportEvidence("合同节能试算", [
      ["状态", "同表日均折算 · 未作气象与服务量修正 · 未核验、未签认、未出账"],
      ["导出时间（北京时间）", chinaTime(Date.now())], ["项目空间", label, site], ["项目编号", customer],
      ["电表归属", meter.site], ["表计", meter.name, meter.id], ["合同或费率依据", reference],
      ["数据来源", "综合能耗 · 物理根表 · 北京时间起止日均含当日"],
      ["时段", "起始", "截止", "天数", "有效小时", "电量 kWh", "日均 kWh"],
      ["基线", dates.baselineFrom, dates.baselineTo, meter.baseline.days, meter.baseline.hours, meter.baseline.kwh, meter.baseline.kwh! / meter.baseline.days],
      ["核验", dates.verifyFrom, dates.verifyTo, meter.verify.days, meter.verify.hours, meter.verify.kwh, meter.verify.kwh! / meter.verify.days],
      ["折算基线 kWh", result.equivalent], ["节电量 kWh（折算基线减核验实测）", result.delta],
      ["等效单价 元/kWh", price], ["试算节费 元", result.fee], ["服务商比例 %", pct],
      ["服务商试算 元", result.split?.service], ["业主试算 元", result.split?.owner],
      ["分摊假设", "负值表示增支，按同一比例分摊，实际以签认合同为准。"],
    ]);
  }
  return <>
    <HudPanel title="同一块电表，改造前后用了多少电" subText="起止日均计入 · 北京时间"
      rightSlot={<button className={styles.btn} onClick={() => go("energy", "subitem")}>查看表计</button>}>
      <div className={styles.formGrid}>
        {(Object.keys(dateLabels) as (keyof typeof dates)[]).map(k => <label className={styles.fieldLabel} key={k}>
          {dateLabels[k]}
          <TbInput className={styles.inputField} disabled={busy} type="date" value={dates[k]} max={chinaDate(-1)}
            onChange={e => {setDates({...dates, [k]: e.target.value}); setMeters([]); setNote("");}}/>
        </label>)}
      </div>
      <div style={{display:"flex", alignItems:"end", gap:12, flexWrap:"wrap", marginTop:12}}>
        <button className={styles.btn + " " + styles.btnPrimary} disabled={busy} onClick={() => void read()}>
          {busy ? "核对中…" : "读取两期电量"}
        </button>
        <label className={styles.fieldLabel} style={{flex:1}}>同表、同归属的计量点
          <TbSelect className={styles.inputField} disabled={!meters.length} value={meter?.id || ""}
            onChange={e => {setId(e.target.value);setNote("");clearFocus();}}>
            <option value="">请选择参与试算的电表</option>
            {meters.map(m => <option key={m.id} value={m.id}>{m.name} · {m.id.slice(-8)}</option>)}
          </TbSelect>
        </label>
      </div>
      {note && <p role="status" className={styles.noticeBanner}>{note}</p>}
      {meter && <table className={styles.dataTable} style={{marginTop:12}}>
        <thead><tr><th>时段</th><th className="tb-number">天数</th><th className="tb-number">有效小时 / 应有小时</th><th className="tb-number">实测电量 kWh</th><th className="tb-number">日均 kWh</th></tr></thead>
        <tbody>{([["基线期",meter.baseline],["核验期",meter.verify]] as const).map(([name,m]) =>
          <TbDetailRow key={name} title="用电时段详情"><td>{name}</td><td className="tb-number">{m.days}</td><td className="tb-number">{m.hours ?? "—"} / {m.days*24}</td>
            <td className="tb-number">{fmt(m.kwh,3)}</td><td className="tb-number">{fmt(m.kwh == null ? null : m.kwh/m.days,3)}</td></TbDetailRow>)}</tbody>
      </table>}
    </HudPanel>
    <HudPanel title="合同节费与分成试算" subText="仅在本页计算，不生成账单"
      rightSlot={<button className={styles.btn} disabled={!result} onClick={download}>导出试算明细 CSV</button>}>
      <div className={styles.formGrid}>
        <label className={styles.fieldLabel}>合同版本或费率依据
          <TbInput className={styles.inputField} value={reference} placeholder="可选，随明细导出" onChange={e => setReference(e.target.value)}/>
        </label>
        <label className={styles.fieldLabel}>等效电价（元/kWh）
          <TbInput className={styles.inputField} type="number" min={0} step="any" value={rate} placeholder="留空只试算电量" onChange={e => setRate(e.target.value)}/>
        </label>
        <label className={styles.fieldLabel}>服务商分成比例（%）
          <TbInput className={styles.inputField} type="number" min={0} max={100} step="any" value={share} placeholder="按合同填 0 至 100" onChange={e => setShare(e.target.value)}/>
        </label>
      </div>
      <p className={styles.noticeBanner}>{invalidPrice || invalidShare ? "请检查电价和分成比例。电价不可为负，比例应在 0 至 100 之间。" :
        meter && !result ? "存在缺测或小时覆盖不足，暂不折算。请先补齐两期计量记录。" :
        "折算基线为基线日均电量乘核验天数。扣除核验实测电量后，以等效单价试算节费。负值表示增支，暂按同一比例分摊。"}</p>
      <EvidenceMetrics values={[
        ["折算基线",fmt(result?.equivalent,3),"kWh"], ["核验期实测",fmt(meter?.verify.kwh,3),"kWh"],
        ["试算节电",fmt(result?.delta,3),"kWh"], ["试算节费",fmt(result?.fee),"元"],
        ["服务商试算",fmt(result?.split?.service),"元"], ["业主试算",fmt(result?.split?.owner),"元"],
      ]}/>
      <p>请另行核对换表、倍率、气象、服务量、分时电价及基本电费。此结果供 IPMVP 核验准备，尚未签认。</p>
    </HudPanel>
  </>;
}
