import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import {
  fetchAndCacheRoleProfile,
  getAdoptedRoleProfile,
  type AdoptedEnergyRoleProfile,
} from "../../auth/adopt-session-from-url";
import { readLastCustomerId, usableCustomerId } from "../../auth/customer-scope";
import { redirectToPlatformEntry } from "../../auth/PlatformEntryRedirect";
import { readActivePlatformToken } from "../../auth/platform-token-refresh";
import { routes } from "../../constants/routes";
import {
  CockpitBigScreenHud,
  type CockpitSceneMeta,
} from "../../features/cockpit/CockpitBigScreenHud";
import cockpitStyles from "../../features/cockpit/CockpitBigScreenHud.module.css";
import { isValidCockpitMenuKey, type CockpitMenuKey } from "../../features/cockpit/cockpit-role";
import { resolveCachedHmiScreenTitle } from "../../features/hmi-editor/components/HmiBootTransitionOverlay";
import { useHmiBindingStore } from "../../features/hmi-editor/stores/binding.store";
import { Original3dVisualHost } from "../../features/scene-runtime/Original3dVisualHost";

const HmiEditorPage = lazy(() =>
  import("../../features/hmi-editor/HmiEditorPage").then((m) => ({ default: m.HmiEditorPage })),
);

function useResolvedCockpitProfile() {
  const [profile, setProfile] = useState<AdoptedEnergyRoleProfile | null>(() =>
    getAdoptedRoleProfile(),
  );

  useEffect(() => {
    if (profile) return;
    const tok = readActivePlatformToken();
    if (!tok) return;
    let cancelled = false;
    void fetchAndCacheRoleProfile(tok).then((p) => {
      if (!cancelled && p) setProfile(p);
    });
    return () => {
      cancelled = true;
    };
  }, [profile]);

  return profile;
}

export function CockpitHmiRuntimePage() {
  const { hmiId } = useParams();
  const [searchParams] = useSearchParams();
  const nav = useNavigate();
  const { role, authority, customerId, logout } = useAuthSession();
  const profile = useResolvedCockpitProfile();
  const screenMeta = useHmiBindingStore((s) => s.screenMeta);
  const binding = useHmiBindingStore((s) => s.binding);
  const wsStatus = useHmiBindingStore((s) => s.wsStatus);

  const effCid =
    usableCustomerId(screenMeta.id === hmiId ? screenMeta.customerId : undefined) ??
    usableCustomerId(customerId) ??
    usableCustomerId(readLastCustomerId());

  const parent3dPath = useMemo(() => {
    const rawTrail = searchParams.get("trail")?.trim() || "";
    if (!rawTrail) return null;
    try {
      const parsed = JSON.parse(decodeURIComponent(rawTrail)) as Array<{ id?: string; kind?: string; title?: string }>;
      if (!Array.isArray(parsed) || parsed.length === 0) return null;
      const last = parsed[parsed.length - 1];
      if (!last?.id) return null;
      const rest = parsed.slice(0, -1);
      const restParam = rest.length > 0 ? encodeURIComponent(JSON.stringify(rest)) : "";
      if (last.kind === "2d") {
        return `${routes.twinHmiRuntime(last.id)}${restParam ? `?trail=${restParam}` : ""}`;
      }
      return `${routes.twinRuntime(last.id)}${restParam ? `?trail=${restParam}` : ""}`;
    } catch {
      return null;
    }
  }, [searchParams]);

  const dynamic2dTitle = useMemo(() => {
    const liveStoreTitle =
      screenMeta.id === hmiId && screenMeta.title.trim() ? screenMeta.title.trim() : "";
    if (liveStoreTitle) return liveStoreTitle;
    const cachedTitle = resolveCachedHmiScreenTitle(hmiId).trim();
    if (cachedTitle && cachedTitle !== "二维工艺组态") return cachedTitle;
    return binding.siteName
      ? `${binding.siteName}${binding.groupName ? ` · ${binding.groupName}` : ""} 工艺组态`
      : "二维工艺组态可视化大屏";
  }, [hmiId, screenMeta.id, screenMeta.title, binding.siteName, binding.groupName]);

  const hmiSceneMeta = useMemo<CockpitSceneMeta>(
    () => ({
      sceneId: hmiId || "",
      title: dynamic2dTitle,
      siteId: binding.siteId || undefined,
      customerId: effCid ?? undefined,
      weatherText: binding.siteName
        ? `${binding.siteName}${binding.groupName ? ` · ${binding.groupName}` : ""} · 实时在线`
        : "实时遥测在线",
      wsOnline: wsStatus !== "closed",
    }),
    [hmiId, dynamic2dTitle, binding.siteId, binding.siteName, binding.groupName, effCid, wsStatus],
  );

  return (
    <>
      <CockpitBigScreenHud
        sceneTitle={dynamic2dTitle}
        sceneMeta={hmiSceneMeta}
        customerId={effCid}
        role={role}
        authority={authority}
        roleProfile={profile}
        is2dHmi
        hmiId={hmiId}
        onNavigate={(p) => nav(p)}
        onLogout={() => {
          void logout().finally(() => redirectToPlatformEntry());
        }}
        onExit2d={
          parent3dPath
            ? () => {
                nav(parent3dPath);
              }
            : undefined
        }
      />
      <div
        className={cockpitStyles.runtimeFrameOffset}
        style={{ overflow: "hidden", background: "#070b12" }}
      >
        <Suspense fallback={<div style={{ width: "100%", height: "100%", background: "#070b12" }} />}>
          <HmiEditorPage forceRuntime hideRuntimeHud />
        </Suspense>
      </div>
    </>
  );
}

export function CockpitRoutePage() {
  const { menuKey } = useParams();
  const [searchParams] = useSearchParams();
  const nav = useNavigate();
  const { role, authority, customerId, logout } = useAuthSession();
  const profile = useResolvedCockpitProfile();
  const [sceneMeta, setSceneMeta] = useState<CockpitSceneMeta | null>(null);
  const cmdRef = useRef<((cmd: string, extra?: Record<string, unknown>) => void) | null>(null);

  const resolvedMenu: CockpitMenuKey = isValidCockpitMenuKey(menuKey) ? menuKey : "home";
  const sceneId = searchParams.get("sceneId")?.trim() || undefined;
  const effCid =
    usableCustomerId(searchParams.get("customerId") || undefined) ??
    usableCustomerId(customerId) ??
    usableCustomerId(readLastCustomerId());

  const handleMenuChange = (next: CockpitMenuKey) => {
    const qs = searchParams.toString();
    nav(`${routes.cockpitMenu(next)}${qs ? `?${qs}` : ""}`);
  };

  const handleBindCmd = useCallback((fn: (cmd: string, extra?: Record<string, unknown>) => void) => {
    cmdRef.current = fn;
  }, []);

  const handleSendCmd = useCallback((cmd: string, extra?: Record<string, unknown>) => {
    cmdRef.current?.(cmd, extra);
  }, []);

  return (
    <>
      <CockpitBigScreenHud
        customerId={effCid}
        role={role}
        authority={authority}
        roleProfile={profile}
        activeMenu={resolvedMenu}
        onActiveMenuChange={handleMenuChange}
        sceneMeta={sceneMeta}
        onSceneCommand={handleSendCmd}
        onNavigate={(p) => nav(p)}
        onLogout={() => {
          void logout().finally(() => redirectToPlatformEntry());
        }}
      />
      <Original3dVisualHost
        mode="runtime"
        sceneId={sceneId}
        customerIdParam={effCid ?? undefined}
        cockpitMenu={resolvedMenu}
        hideCockpitHud
        onSceneMetaChange={setSceneMeta}
        onBindSceneCommand={handleBindCmd}
      />
    </>
  );
}
