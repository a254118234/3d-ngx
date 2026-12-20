import { TbInput } from "@/components/TbFields";
import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuthSession } from "../../auth/AuthSession";
import { postLoginPath } from "../../auth/access";
import { Original3dVisualHost } from "../../features/scene-runtime/Original3dVisualHost";
import { ThemeToggle } from "../../theme/ThemeToggle";
import { loginFailureMessage, loginMissingMessage } from "./login-card-message";
import styles from "./LoginPage.module.css";

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const useClassicLogin = searchParams.get("classicLogin") === "1";
  const { login } = useAuthSession();
  const nav = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!useClassicLogin) {
    return <Original3dVisualHost mode="login" />;
  }

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const missing = loginMissingMessage(username, password);
    if (missing) {
      setError(missing);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const session = await login(username.trim(), password);
      nav(postLoginPath(session.authority, session.customerId), { replace: true });
    } catch (err) {
      setError(loginFailureMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.stage}>
      <div className={styles.grid} />
      <header className={styles.top}>
        <span className={styles.brand} data-testid="app-logo">
          智慧能源管理平台 · 数据分析可视化大屏
        </span>
        <ThemeToggle />
      </header>
      <main className={styles.main}>
        <form className={styles.card} onSubmit={onSubmit} noValidate>
          <h1 className={styles.cardTitle}>智慧能源管理平台</h1>
          <label className={styles.field}>
            <span>账号</span>
            <TbInput
              type="text"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </label>
          <label className={styles.field}>
            <span>密码</span>
            <TbInput
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {error ? (
            <div className={styles.error} role="alert">
              {error}
            </div>
          ) : null}
          <button type="submit" className={styles.submit} disabled={busy}>
            {busy ? "正在登录" : "登录"}
          </button>
        </form>
      </main>
    </div>
  );
}
