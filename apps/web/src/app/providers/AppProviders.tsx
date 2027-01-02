import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App as AntApp } from "antd";
import type { PropsWithChildren } from "react";
import { useEffect } from "react";
import { getAuthSnapshot, restoreGuardConnection } from "@idt/data-adapter";
import { adoptSessionFromUrl } from "../../auth/adopt-session-from-url";
import { readEngineSessionFallback } from "../../auth/AuthSession";
import { listDevices } from "../../services/device/deviceService";
import { ensureAccountScope } from "../../services/storage/account-scope";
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
      // 换账号后先清掉上一个账号的本机草稿，再挂载页面，避免页面读到别人的缓存。
      // 若当前已有 3dngx_session 会话（如从控制台点击进入 2D 大屏或刷新页面），清理后立即解除加载遮罩，后台异步恢复连接与设备缓存
      const fallback = readEngineSessionFallback();
      if (fallback.active) {
        await withTimeout(ensureAccountScope(fallback), 1500);
        finish();
      }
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
      const snapshot = getAuthSnapshot();
      if (snapshot.connected) {
        await withTimeout(ensureAccountScope(snapshot), 1500);
      }
      // 鉴权快照就绪后立即挂载路由视图（2D / 3D / 控制台），绝不因远端设备列表慢请求卡在「加载中」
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
