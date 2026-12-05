import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { getConnectedGuardClient } from "@idt/data-adapter";

import { useAuthSession } from "@/auth/AuthSession";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import "./hmi.css";
import { StudioShell } from "./components/StudioShell";

function readFallbackEngineToken(): string | null {
  try {
    const raw = sessionStorage.getItem("3dngx_session");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string };
    return typeof parsed?.token === "string" && parsed.token ? parsed.token : null;
  } catch {
    return null;
  }
}

export function HmiEditorPage({ forceRuntime = false }: { forceRuntime?: boolean }) {
  const [searchParams] = useSearchParams();
  const { role, customerId } = useAuthSession();
  const setRole = useStudioBusStore((s) => s.setRole);
  const isRuntimeMode = forceRuntime || searchParams.get("mode") === "runtime";

  useEffect(() => {
    if (role === "anonymous") return;
    const token = getConnectedGuardClient()?.getState().token ?? readFallbackEngineToken();
    setRole(role === "customer" ? "CUSTOMER_USER" : "TENANT_ADMIN", customerId ?? null, token);
  }, [role, customerId, setRole]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100vh", overflow: "hidden" }}>
      <StudioShell runtimeOnly={isRuntimeMode} />
    </div>
  );
}

export default HmiEditorPage;
