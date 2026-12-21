import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../session";
import { ErrorText, Modal } from "../components";

// Super admins only: move everything from an old Auth0 ID to a new one (e.g. after an Auth0 tenant move)

interface AccountSummary {
  userId: string;
  uid: number | null;
  username: string | null;
  email: string | null;
}

interface RowCount {
  table: string;
  column: string;
  label: string;
  rows: number;
}

interface Preview {
  from: AccountSummary;
  to: AccountSummary;
  counts: RowCount[];
  total: number;
  targetReady: boolean;
}

function describe(account: AccountSummary): string {
  const parts = [
    account.uid !== null ? `用户 ID ${account.uid}` : "没有用户名记录",
    account.username ? `@${account.username}` : null,
    account.email,
  ];
  return parts.filter(Boolean).join(" · ");
}

export default function AccountMigrationModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [fromUserId, setFromUserId] = useState("");
  const [toUserId, setToUserId] = useState("");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFromUserId("");
    setToUserId("");
    setReason("");
    setPreview(null);
    setError(null);
    setNotice(null);
  }, [open]);

  // Any edit to the IDs invalidates the preview
  const ids = { fromUserId: fromUserId.trim(), toUserId: toUserId.trim() };
  const previewMatches = preview && preview.from.userId === ids.fromUserId && preview.to.userId === ids.toUserId;

  const loadPreview = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const body = await api<{ data: Preview }>("/account-migration/preview", { method: "POST", body: ids });
      setPreview(body.data);
    } catch (err) {
      setPreview(null);
      setError(err instanceof ApiError ? err.message : "预览失败");
    } finally {
      setBusy(false);
    }
  };

  const migrate = async () => {
    if (!preview || !previewMatches) return;
    if (!window.confirm(`确认把旧账号的 ${preview.total} 行数据迁移到新账号？此操作不能撤销。`)) return;
    setBusy(true);
    setError(null);
    try {
      const body = await api<{ data: { total: number; to: AccountSummary } }>("/account-migration", {
        method: "POST",
        body: { ...ids, reason: reason.trim() },
      });
      setNotice(`已迁移 ${body.data.total} 行。新账号现在是：${describe(body.data.to)}`);
      setPreview(null);
      setReason("");
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "迁移失败");
    } finally {
      setBusy(false);
    }
  };

  const moved = preview?.counts.filter((item) => item.rows > 0) ?? [];

  return (
    <Modal title="账号迁移" open={open} onClose={onClose}>
      <div className="stack">
        <p className="muted small">
          把旧 Auth0 ID 名下的路线、积分、分享码、好友等全部改到新 Auth0 ID。保留旧账号的用户 ID 和用户名；积分和 AI 点数相加。
          新账号要先登录过一次网站。在「用户」页按邮箱搜索可以看到两个账号的 Auth0 ID。重复执行不会出错。
        </p>
        <form className="stack" onSubmit={loadPreview}>
          <input
            required
            value={fromUserId}
            onChange={(event) => setFromUserId(event.target.value)}
            placeholder="旧 Auth0 ID（数据从这里迁出）"
            aria-label="旧 Auth0 ID"
            className="mono full"
          />
          <input
            required
            value={toUserId}
            onChange={(event) => setToUserId(event.target.value)}
            placeholder="新 Auth0 ID（数据迁到这里）"
            aria-label="新 Auth0 ID"
            className="mono full"
          />
          <div className="row">
            <button type="submit" disabled={busy}>{busy && !preview ? "查询中…" : "预览"}</button>
          </div>
        </form>
        <ErrorText error={error} />
        {notice && <p className="ok">{notice}</p>}
        {preview && previewMatches && (
          <div className="card stack">
            <dl className="facts">
              <dt>旧账号</dt>
              <dd>{describe(preview.from)}</dd>
              <dt>新账号</dt>
              <dd>
                {describe(preview.to)}
                {!preview.targetReady && <span className="tag danger">还没登录过网站</span>}
              </dd>
            </dl>
            {moved.length === 0 ? (
              <p className="muted">旧 Auth0 ID 名下没有数据，不需要迁移。</p>
            ) : (
              <>
                <table>
                  <thead>
                    <tr>
                      <th>内容</th>
                      <th className="num">行数</th>
                    </tr>
                  </thead>
                  <tbody>
                    {moved.map((item) => (
                      <tr key={`${item.table}.${item.column}`}>
                        <td>{item.label}</td>
                        <td className="num">{item.rows}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <textarea
                  required
                  minLength={2}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="原因（必填），例如：更换 Auth0 租户后迁移旧账号"
                  aria-label="迁移原因"
                />
                <div className="row">
                  <button
                    type="button"
                    className="primary"
                    disabled={busy || !preview.targetReady || reason.trim().length < 2}
                    onClick={migrate}
                  >
                    {busy ? "迁移中…" : `确认迁移 ${preview.total} 行`}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
      <div className="row end">
        <button type="button" onClick={onClose}>关闭</button>
      </div>
    </Modal>
  );
}
