import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App as AntApp } from "antd";
import type { PropsWithChildren } from "react";
import { useEffect } from "react";
import { restoreGuardConnection } from "@idt/data-adapter";
import { adoptSessionFromUrl } from "../../auth/adopt-session-from-url";
import { listDevices } from "../../services/device/deviceService";
import { useAppStore } from "../../stores/app.store";
import { useDeviceStore } from "../../stores/device.store";
import { AuthSessionProvider } from "../../auth/AuthSession";
import { AppThemeProvider } from "../../theme/AppThemeProvider";

const client = new QueryClient();

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), ms);
    promise
      .then((val) => {
        window.clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        window.clearTimeout(timer);
        resolve(null);
      });
  });
}

export function AppProviders({ children }: PropsWithChildren) {
  const setReady = useAppStore((s) => s.setReady);

  useEffect(() => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      setReady(true);
    };

    void (async () => {
      let adoptedFromUrl = false;
      try {
        const adopted = await withTimeout(adoptSessionFromUrl(), 1800);
        adoptedFromUrl = Boolean(adopted?.adopted);
      } catch {
        /* 接管失败不能挡住登录页 */
      }
      try {
        if (!adoptedFromUrl) {
          await withTimeout(restoreGuardConnection(), 1800);
        }
      } catch {
        /* 恢复失败保持未登录，由登录页承接 */
      }
      // 鉴权快照就绪后再挂载路由视图。已有 session 也必须先完成一次恢复校验，
      // 避免过期会话先渲染出看似已登录的 2D/3D 页面。
      finish();

      try {
        const { ensureBaselineModelAssets } = await import("../../services/asset/assetService");
        await ensureBaselineModelAssets();
        await listDevices();
        await useDeviceStore.getState().refresh();
      } catch {
        /* 后台预热失败不阻塞主界面 */
      }
    })();
    return () => {
      settled = true;
    };
  }, [setReady]);

  return (
    <QueryClientProvider client={client}>
      <AppThemeProvider>
        <AntApp>
          <AuthSessionProvider>{children}</AuthSessionProvider>
        </AntApp>
      </AppThemeProvider>
    </QueryClientProvider>
  );
}
