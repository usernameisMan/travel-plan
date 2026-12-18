import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../session";
import { ErrorText } from "../components";
import { formatTime } from "../format";

interface AdminRow {
  id: number;
  email: string;
  role: "super" | "admin";
  signedIn: boolean;
  fromEnv: boolean;
  createdBy: string | null;
  createdAt: string;
  lastLoginAt: string | null;
}

export default function AdminsView({ isSuper, selfEmail }: { isSuper: boolean; selfEmail: string }) {
  const [admins, setAdmins] = useState<AdminRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "super">("admin");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setAdmins((await api<{ data: AdminRow[] }>("/admins")).data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载失败");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api("/admins", { method: "POST", body: { email: email.trim(), role } });
      setEmail("");
      setRole("admin");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "添加失败");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (admin: AdminRow) => {
    if (!window.confirm(`确认删除管理员 ${admin.email}？对方会立即失去后台权限。`)) return;
    setError(null);
    try {
      await api(`/admins/${admin.id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "删除失败");
    }
  };

  return (
    <section className="stack">
      {isSuper ? (
        <form className="toolbar" onSubmit={add}>
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="管理员登录 PlanPinGo 用的邮箱"
            aria-label="管理员邮箱"
          />
          <select value={role} onChange={(event) => setRole(event.target.value as "admin" | "super")} aria-label="角色">
            <option value="admin">管理员</option>
            <option value="super">超级管理员</option>
          </select>
          <button type="submit" className="primary" disabled={saving}>添加</button>
        </form>
      ) : (
        <p className="muted">只有超级管理员可以添加或删除管理员。</p>
      )}
      <p className="small muted">对方用这个邮箱登录（邮箱需在 Auth0 验证过），第一次登录时绑定账号。管理员可以调整积分、下架路线；超级管理员还能管理管理员。</p>
      <ErrorText error={error} />
      {admins && (
        <table>
          <thead>
            <tr>
              <th>邮箱</th>
              <th>角色</th>
              <th>添加人</th>
              <th>最近登录</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {admins.map((admin) => (
              <tr key={admin.id}>
                <td>
                  {admin.email}
                  {!admin.signedIn && <span className="tag">未登录过</span>}
                </td>
                <td>
                  {admin.role === "super" ? "超级管理员" : "管理员"}
                  {admin.fromEnv && <span className="tag">环境变量</span>}
                </td>
                <td>{admin.createdBy === "env" ? "环境变量" : admin.createdBy || "—"}</td>
                <td>{formatTime(admin.lastLoginAt)}</td>
                <td>
                  {isSuper && !admin.fromEnv && admin.email !== selfEmail && (
                    <button type="button" className="danger" onClick={() => remove(admin)}>删除</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
