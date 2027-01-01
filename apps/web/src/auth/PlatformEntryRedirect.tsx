import { useEffect } from "react";

function deploymentBasePath(): string {
  return (import.meta.env.BASE_URL ?? "/").replace(/\/+$/, "") || "/";
}

/** 返回主平台登录入口。生产子路径部署时跳出 /ngx，根路径开发时保持当前应用。 */
export function platformEntryHref(): string {
  if (typeof window === "undefined") return "/";
  return deploymentBasePath() === "/" ? "/" : `${window.location.origin}/login`;
}

export function redirectToPlatformEntry(): void {
  if (typeof window === "undefined" || deploymentBasePath() === "/") return;
  const target = `${window.location.origin}/login`;
  if (window.location.href !== target) window.location.replace(target);
}

/** 3d-ngx 不再承接独立登录。没有平台会话时直接回宿主平台入口。 */
export function PlatformEntryRedirect() {
  useEffect(() => {
    redirectToPlatformEntry();
  }, []);

  return (
    <div
      role="status"
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "#070b12",
        color: "var(--ngx-color-muted, #94a3b8)",
      }}
    >
      正在返回能源管理平台登录…
    </div>
  );
}
