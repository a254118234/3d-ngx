import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { getConnectedGuardClient } from "@idt/data-adapter";

import { useAuthSession } from "@/auth/AuthSession";
import { EnergyGlyph } from "@/components/EnergyGlyph";
import { routes } from "@/constants/routes";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import "./hmi.css";
import { StudioShell } from "./components/StudioShell";

export function HmiEditorPage() {
  const nav = useNavigate();
  const { role, customerId } = useAuthSession();
  const setRole = useStudioBusStore((s) => s.setRole);

  useEffect(() => {
    if (role === "anonymous") return;
    const token = getConnectedGuardClient()?.getState().token ?? null;
    setRole(role === "customer" ? "CUSTOMER_USER" : "TENANT_ADMIN", customerId ?? null, token);
  }, [role, customerId, setRole]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100vh", overflow: "hidden" }}>
      <StudioShell />
      <button
        type="button"
        onClick={() => nav(routes.selectCustomer)}
        title="一键返回 3D 数字孪生控制台与三维场景"
        style={{
          position: "fixed",
          right: 16,
          bottom: 16,
          zIndex: 9999,
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "7px 14px",
          borderRadius: 999,
          border: "1px solid rgba(56,189,248,0.55)",
          background: "rgba(9,16,32,0.92)",
          color: "#7dd3fc",
          fontSize: 12,
          fontWeight: 700,
          cursor: "pointer",
          boxShadow: "0 8px 24px rgba(0,0,0,0.45)",
        }}
      >
        <EnergyGlyph name="digital-twin" size={15} />
        返回 3D 数字孪生
      </button>
    </div>
  );
}

export default HmiEditorPage;
