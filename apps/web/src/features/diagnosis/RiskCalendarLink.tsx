import { isCockpitScopeUuid } from "../cockpit/cockpit-api";
import styles from "../cockpit/CockpitBigScreenHud.module.css";

interface RiskDate {
  siteId?: string;
  deviceId?: string;
  date?: string;
  at?: number;
}

export function riskCalendarPath({ siteId, deviceId, date, at }: RiskDate): string | null {
  if (!isCockpitScopeUuid(siteId) || !isCockpitScopeUuid(deviceId)) return null;
  // Preserve the original observation day from the risk page, including across midnight.
  const instant = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date + "T00:00:00Z") : NaN;
  const day = date && Number.isFinite(instant) && new Date(instant).toISOString().startsWith(date)
    ? date : new Date(at && Number.isFinite(at) && at > 0 && at <= 8640000000000000 ? at : Date.now())
        .toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
  return "/ai-expert/calendar?" + new URLSearchParams({ siteId, deviceId, date: day });
}

export function RiskCalendarLink(props: RiskDate) {
  const href = riskCalendarPath(props);
  return href ? (
    <a href={href} className={`${styles.btn} ${styles.btnSm}`} data-testid="risk-calendar-link">
      查看项目风险日历
    </a>
  ) : null;
}
