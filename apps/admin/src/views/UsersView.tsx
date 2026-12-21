import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../session";
import { ErrorText, Modal, Pager } from "../components";
import { formatTime, SHARE_TYPE_LABELS, TX_TYPE_LABELS, type Paged } from "../format";
import AccountMigrationModal from "./AccountMigrationModal";

// userId is the Auth0 sub; uid is our own numeric user ID (null before the account row exists)
interface UserRow {
  userId: string;
  uid?: number | null;
  username: string | null;
  displayName?: string | null;
  email?: string | null;
  connection?: string | null;
  createdAt: string | null;
  balance: number;
  routes: number;
  disabledRoutes: number;
}

interface UserDetail {
  userId: string;
  uid?: number | null;
  username: string | null;
  displayName?: string | null;
  email?: string | null;
  emailVerified?: boolean | null;
  connection?: string | null;
  lastLoginAt?: string | null;
  syncedAt?: string | null;
  createdAt: string | null;
  balance: number | null;
  totalPurchased: number;
  transactions: Array<{ id: number; delta: number; txType: string; note: string | null; createdAt: string }>;
  routes: Array<{ id: number; name: string | null; shareType: string; isPublic: boolean; adminDisabledAt: string | null; createdAt: string }>;
}

type Mode = "add" | "subtract" | "set";
const MODE_LABELS: Record<Mode, string> = { add: "增加", subtract: "扣减", set: "设为" };

export default function UsersView({ isSuper }: { isSuper: boolean }) {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Paged<UserRow> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [migrating, setMigrating] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ q: search, page: String(page) });
      setResult(await api<Paged<UserRow>>(`/users?${params}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载失败");
    }
  }, [search, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section>
      <form
        className="toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setSearch(query.trim());
        }}
      >
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="按用户 ID、昵称、用户名、邮箱或 Auth0 ID 搜索"
          aria-label="搜索用户"
        />
        <button type="submit">搜索</button>
        {isSuper && (
          <button type="button" onClick={() => setMigrating(true)}>账号迁移</button>
        )}
      </form>
      <ErrorText error={error} />
      {result && (
        <>
          <table>
            <thead>
              <tr>
                <th>用户 ID</th>
                <th>昵称</th>
                <th>用户名</th>
                <th>邮箱</th>
                <th className="num">积分</th>
                <th className="num">路线</th>
                <th>注册时间</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {result.data.map((user) => (
                <tr key={user.userId}>
                  <td className="mono" title={user.userId}>{user.uid ?? <span className="muted">（无）</span>}</td>
                  <td>{user.displayName || <span className="muted">—</span>}</td>
                  <td>{user.username ? `@${user.username}` : <span className="muted">（无）</span>}</td>
                  <td>{user.email || <span className="muted">—</span>}</td>
                  <td className="num">{user.balance}</td>
                  <td className="num">
                    {user.routes}
                    {user.disabledRoutes > 0 && <span className="tag danger">{user.disabledRoutes} 条已下架</span>}
                  </td>
                  <td>{formatTime(user.createdAt)}</td>
                  <td>
                    <button type="button" onClick={() => setSelected(user.userId)}>详情 / 调整积分</button>
                  </td>
                </tr>
              ))}
              {result.data.length === 0 && (
                <tr>
                  <td colSpan={8} className="muted">没有找到用户</td>
                </tr>
              )}
            </tbody>
          </table>
          <Pager page={result.page} pageSize={result.pageSize} count={result.data.length} total={result.total} onPage={setPage} />
        </>
      )}
      <UserDetailModal userId={selected} onClose={() => setSelected(null)} onChanged={load} />
      {isSuper && <AccountMigrationModal open={migrating} onClose={() => setMigrating(false)} onDone={load} />}
    </section>
  );
}

function UserDetailModal({ userId, onClose, onChanged }: { userId: string | null; onClose: () => void; onChanged: () => void }) {
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("add");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setError(null);
    try {
      const body = await api<{ data: UserDetail }>(`/users/${encodeURIComponent(userId)}`);
      setDetail(body.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载失败");
    }
  }, [userId]);

  useEffect(() => {
    setDetail(null);
    setAmount("");
    setReason("");
    setNotice(null);
    load();
  }, [load]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!userId) return;
    const value = Number(amount);
    if (!window.confirm(`确认把 ${detail?.username ? "@" + detail.username : userId} 的积分${MODE_LABELS[mode]} ${value}？`)) return;
    setSaving(true);
    setError(null);
    try {
      const body = await api<{ data: { before: number; balance: number } }>(
        `/users/${encodeURIComponent(userId)}/credits`,
        { method: "POST", body: { mode, amount: value, reason: reason.trim() } }
      );
      setNotice(`已调整：${body.data.before} → ${body.data.balance}`);
      setAmount("");
      setReason("");
      await load();
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "调整失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="用户详情" open={userId !== null} onClose={onClose}>
      <ErrorText error={error} />
      {detail && (
        <div className="stack">
          <dl className="facts">
            <dt>用户 ID</dt>
            <dd className="mono">{detail.uid ?? "（无）"}</dd>
            <dt>昵称</dt>
            <dd>{detail.displayName || "（未设置）"}</dd>
            <dt>用户名</dt>
            <dd>{detail.username ? `@${detail.username}` : "（无）"}</dd>
            <dt>邮箱</dt>
            <dd>
              {detail.email || "（还没有同步）"}
              {detail.email && detail.emailVerified === false && <span className="tag danger">未验证</span>}
            </dd>
            <dt>登录方式</dt>
            <dd>{detail.connection || "—"}</dd>
            <dt>Auth0 ID</dt>
            <dd className="mono">{detail.userId}</dd>
            <dt>最近登录</dt>
            <dd>{formatTime(detail.lastLoginAt ?? null)}</dd>
            <dt>积分余额</dt>
            <dd>{detail.balance ?? "（还没有积分账户）"}</dd>
            <dt>累计购买</dt>
            <dd>{detail.totalPurchased}</dd>
            <dt>注册时间</dt>
            <dd>{formatTime(detail.createdAt)}</dd>
          </dl>

          <form className="card stack" onSubmit={submit}>
            <h3>调整积分</h3>
            <p className="muted small">调整会记入流水和操作日志；用户自己的积分记录里不显示这条。</p>
            <div className="row">
              <select value={mode} onChange={(event) => setMode(event.target.value as Mode)} aria-label="调整方式">
                <option value="add">增加</option>
                <option value="subtract">扣减</option>
                <option value="set">设为</option>
              </select>
              <input
                type="number"
                min={mode === "set" ? 0 : 1}
                max={100000}
                step={1}
                required
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="积分"
                aria-label="积分数量"
              />
            </div>
            <textarea
              required
              minLength={2}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="原因（必填），例如：修复生码扣费 bug，补回 6 积分"
              aria-label="调整原因"
            />
            {notice && <p className="ok">{notice}</p>}
            <div className="row">
              <button type="submit" className="primary" disabled={saving}>
                {saving ? "提交中…" : "确认调整"}
              </button>
            </div>
          </form>

          <h3>积分流水（最近 100 条，含管理员调整）</h3>
          <table>
            <thead>
              <tr>
                <th>时间</th>
                <th>类型</th>
                <th className="num">变动</th>
                <th>备注</th>
              </tr>
            </thead>
            <tbody>
              {detail.transactions.map((tx) => (
                <tr key={tx.id} className={tx.txType === "admin_adjust" ? "highlight" : undefined}>
                  <td>{formatTime(tx.createdAt)}</td>
                  <td>{TX_TYPE_LABELS[tx.txType] || tx.txType}</td>
                  <td className="num">{tx.delta > 0 ? `+${tx.delta}` : tx.delta}</td>
                  <td>{tx.note}</td>
                </tr>
              ))}
              {detail.transactions.length === 0 && (
                <tr>
                  <td colSpan={4} className="muted">没有流水</td>
                </tr>
              )}
            </tbody>
          </table>

          <h3>路线（{detail.routes.length}）</h3>
          <ul className="plain">
            {detail.routes.map((route) => (
              <li key={route.id}>
                #{route.id} {route.name || "未命名路线"} ·{" "}
                {route.adminDisabledAt ? <span className="tag danger">已下架</span> : SHARE_TYPE_LABELS[route.shareType] || route.shareType}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="row end">
        <button type="button" onClick={onClose}>关闭</button>
      </div>
    </Modal>
  );
}
