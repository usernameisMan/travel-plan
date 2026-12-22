import { useEffect, useState } from "react";
import {
  ApiError,
  clearSession,
  loadSession,
  logout,
  onSessionExpired,
  resumeLogin,
  startLogin,
  type AdminSession,
} from "./session";
import UsersView from "./views/UsersView";
import RoutesView from "./views/RoutesView";
import FeedbackView from "./views/FeedbackView";
import AnnouncementsView from "./views/AnnouncementsView";
import AdminsView from "./views/AdminsView";
import AuditView from "./views/AuditView";

type Tab = "users" | "routes" | "feedback" | "announcements" | "admins" | "audit";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "users", label: "账号与积分" },
  { id: "routes", label: "路线" },
  { id: "feedback", label: "用户反馈" },
  { id: "announcements", label: "公告" },
  { id: "admins", label: "管理员" },
  { id: "audit", label: "操作日志" },
];

export default function App() {
  const [session, setSession] = useState<AdminSession | null>(() => loadSession());
  const [checking, setChecking] = useState(!session);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("users");

  useEffect(() => {
    onSessionExpired(() => setSession(null));
    return () => onSessionExpired(null);
  }, []);

  useEffect(() => {
    if (session) return;
    let cancelled = false;
    resumeLogin()
      .then((next) => !cancelled && setSession(next))
      .catch((err) => !cancelled && setError(err instanceof ApiError ? err.message : "登录失败，请重试"))
      .finally(() => !cancelled && setChecking(false));
    return () => {
      cancelled = true;
    };
  }, [session]);

  if (!session) {
    return (
      <main className="login">
        <div className="card login-card">
          <h1>PlanPinGo 管理后台</h1>
          {checking ? (
            <p className="muted">正在确认登录状态…</p>
          ) : (
            <>
              <p className="muted">用 PlanPinGo 的账号登录。只有管理员名单里的账号能进入。</p>
              {error && <p className="error" role="alert">{error}</p>}
              <div className="row">
                <button type="button" className="primary" onClick={() => startLogin()}>
                  {error ? "换个账号登录" : "登录"}
                </button>
                {error && (
                  <button type="button" onClick={() => logout()}>
                    退出 Auth0 登录
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </main>
    );
  }

  const isSuper = session.admin.role === "super";
  return (
    <div className="shell">
      <header className="topbar">
        <strong>PlanPinGo 管理后台</strong>
        <nav aria-label="管理功能">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={tab === item.id ? "tab active" : "tab"}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <span className="who">
          {session.admin.email} · {isSuper ? "超级管理员" : "管理员"}
        </span>
        <button
          type="button"
          onClick={() => {
            clearSession();
            logout();
          }}
        >
          退出
        </button>
      </header>
      <main className="content">
        {tab === "users" && <UsersView isSuper={isSuper} />}
        {tab === "routes" && <RoutesView />}
        {tab === "feedback" && <FeedbackView />}
        {tab === "announcements" && <AnnouncementsView />}
        {tab === "admins" && <AdminsView isSuper={isSuper} selfEmail={session.admin.email} />}
        {tab === "audit" && <AuditView />}
      </main>
    </div>
  );
}
