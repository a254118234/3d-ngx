/**
 * 告警跑马灯的一句话摘要。
 *
 * 平台告警原文带有测点名、时间戳和检测机制说明，适合运维看详情，
 * 不适合在大屏上直接展示。这里只保留“发生了什么”，原文仍在详情弹窗里。
 */
export function summarizeAlarmText(message: string | null | undefined): string {
  let text = (message || "").trim();
  if (!text) return "";
  // “测点 [current_a, ...] 已滞后…” → “部分测点已滞后…”
  text = text.replace(/(?:能效派生)?测点\s*\[[^\]]*\]?/g, "部分测点");
  // “设备仍在刷新（最新帧 …），但” 这类铺垫只留转折后的结论
  const turn = text.match(/^[^，,]*（最新帧[^）]*）[，,]\s*但/);
  if (turn) text = text.slice(turn[0].length);
  // 去掉带英文技术词或时间戳的括号说明
  text = text.replace(/[（(][^（）()]*(?:[A-Za-z_]{3,}|\d{4}-\d{2}-\d{2})[^（）()]*[）)]/g, "");
  // 去掉“，请检查 PLC/Modbus …”这类处置建议，详情里有
  text = text.replace(/[，,]\s*请(?:检查|核查)[^。]*。?$/, "");
  text = text.replace(/\s{2,}/g, " ").replace(/[，,。\s]+$/, "").trim();
  return text || (message || "").trim();
}
