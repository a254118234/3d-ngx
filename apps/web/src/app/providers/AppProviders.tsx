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
      /*
       * ★ 先看 URL 里有没有平台带过来的凭证（guard-server 菜单跳转）。
       *
       * 必须在 restoreGuardConnection 之前：后者只从 storage 恢复，
       * 不知道这次是「从平台菜单进来的」，而 URL 是跨标签页传递身份的
       * 唯一方式。接管成功后会话已在内存建立，跳过 storage 恢复即可。
       *
       * 没有参数时它是空操作（幂等），所以本地直接打开页面不受影响。
       */
      let adoptedFromUrl = false;
      try {
        adoptedFromUrl = (await adoptSessionFromUrl()).adopted;
      } catch {
        /* 接管失败不能挡住登录页 */
      }
      try {
        if (!adoptedFromUrl) {
          await restoreGuardConnection();
        }
      } catch {
        /* 恢复失败保持未登录，由登录页承接，不在整页拉警报 */
      }
      try {
        const { ensureBaselineModelAssets } = await import("../../services/asset/assetService");
        await ensureBaselineModelAssets();
        await listDevices();
        await useDeviceStore.getState().refresh();
      } catch {
        /* 本地数据失败不挡住登录入口 */
      } finally {
        finish();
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
