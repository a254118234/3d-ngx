import {
  applyDocumentTheme,
  createAntdThemeTokens,
  readStoredTheme,
  type NgxThemeName,
} from "@idt/config";
import { ConfigProvider, type ThemeConfig, theme as antdThemeApi } from "antd";
import zhCN from "antd/locale/zh_CN";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

interface AppThemeValue {
  theme: NgxThemeName;
  setTheme: (theme: NgxThemeName) => void;
}

const AppThemeContext = createContext<AppThemeValue | null>(null);

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<NgxThemeName>(() => readStoredTheme());

  const setTheme = useCallback((next: NgxThemeName) => {
    const name: NgxThemeName = next === "dark" ? "dark" : "light";
    applyDocumentTheme(name);
    setThemeState(name);
  }, []);

  const antdTheme = useMemo<ThemeConfig>(
    () => ({
      algorithm: theme === "dark" ? antdThemeApi.darkAlgorithm : antdThemeApi.defaultAlgorithm,
      token: {
        ...createAntdThemeTokens(theme),
        controlOutlineWidth: 2,
        lineWidthFocus: 2,
      },
      components: {
        Form: { labelFontSize: 14, itemMarginBottom: 16, verticalLabelPadding: "0 0 6px", labelColonMarginInlineEnd: 8 },
        Input: { controlHeight: 40, borderRadius: 4, paddingInline: 12 },
        InputNumber: { controlHeight: 40, borderRadius: 4, paddingInline: 12 },
        Select: { controlHeight: 40, borderRadius: 4, optionHeight: 40, optionPadding: "8px 12px" },
        DatePicker: { controlHeight: 40, borderRadius: 4 },
        Button: { controlHeight: 40, borderRadius: 4 },
        Checkbox: { borderRadiusSM: 2, controlInteractiveSize: 18 },
        Radio: { radioSize: 18, dotSize: 10 },
        Tabs: { horizontalItemGutter: 24, horizontalItemPadding: "12px 0" },
      },
    }),
    [theme],
  );

  return (
    <AppThemeContext.Provider value={{ theme, setTheme }}>
      <ConfigProvider locale={zhCN} theme={antdTheme}>
        {children}
      </ConfigProvider>
    </AppThemeContext.Provider>
  );
}

export function useAppTheme(): AppThemeValue {
  const value = useContext(AppThemeContext);
  if (!value) throw new Error("useAppTheme 必须在 AppThemeProvider 内使用");
  return value;
}
