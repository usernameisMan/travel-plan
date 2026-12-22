import { useEffect, useState } from "react";
import { api, ApiError } from "../session";
import { ErrorText, Pager } from "../components";
import { AUDIT_ACTION_LABELS, formatTime, type Paged } from "../format";

interface AuditRow {
  id: number;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  detail: Record<string, unknown> | null;
  reason: string | null;
  createdAt: string;
}

function describe(row: AuditRow): string {
  const detail = row.detail || {};
  if (row.action === "credits_adjust") return `${detail.before} → ${detail.after}`;
  if (row.action === "admin_add" || row.action === "admin_remove") {
    return detail.role === "super" ? "超级管理员" : "管理员";
  }
  if (row.targetType === "announcement") return String(detail.title ?? "");
  return "";
}

export default function AuditView() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Paged<AuditRow> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    api<Paged<AuditRow>>(`/audit-log?page=${page}`)
      .then(setResult)
      .catch((err) => setError(err instanceof ApiError ? err.message : "加载失败"));
  }, [page]);

  return (
    <section>
      <ErrorText error={error} />
      {result && (
        <>
          <table>
            <thead>
              <tr>
                <th>时间</th>
                <th>管理员</th>
                <th>操作</th>
                <th>对象</th>
                <th>变化</th>
                <th>原因</th>
              </tr>
            </thead>
            <tbody>
              {result.data.map((row) => (
                <tr key={row.id}>
                  <td>{formatTime(row.createdAt)}</td>
                  <td>{row.adminEmail}</td>
                  <td>{AUDIT_ACTION_LABELS[row.action] || row.action}</td>
                  <td className="mono">
                    {row.targetType === "route"
                      ? `路线 #${row.targetId}`
                      : row.targetType === "announcement"
                        ? `公告 v${row.targetId}`
                        : row.targetId}
                  </td>
                  <td>{describe(row)}</td>
                  <td>{row.reason}</td>
                </tr>
              ))}
              {result.data.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">还没有操作记录</td>
                </tr>
              )}
            </tbody>
          </table>
          <Pager page={result.page} pageSize={result.pageSize} count={result.data.length} onPage={setPage} />
        </>
      )}
    </section>
  );
}
