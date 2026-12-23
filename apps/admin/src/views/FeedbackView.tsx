import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../session";
import { ErrorText, Pager } from "../components";
import { FEEDBACK_STATUS_LABELS, formatTime, type Paged } from "../format";

interface FeedbackRow {
  id: number;
  userId: string;
  uid: number | null;
  username: string | null;
  displayName: string | null;
  email: string | null;
  content: string;
  pagePath: string | null;
  status: "open" | "accepted" | "resolved";
  createdAt: string;
  acceptedAt: string | null;
  resolvedAt: string | null;
  updatedBy: string | null;
}

type Filter = "unresolved" | "open" | "accepted" | "resolved" | "all";
const FILTER_LABELS: Record<Filter, string> = {
  unresolved: "未解决",
  open: "待处理",
  accepted: "已受理",
  resolved: "已解决",
  all: "全部",
};

const SITE = "https://www.planpingo.site";
/** Sent with feedback from the mini program (its pages/feedback); the website has no such page */
const MINI_PROGRAM_PATH = "/miniprogram";

export default function FeedbackView() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("unresolved");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Paged<FeedbackRow> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ q: search, status: filter, page: String(page) });
      setResult(await api<Paged<FeedbackRow>>(`/feedback?${params}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载失败");
    }
  }, [search, filter, page]);

  useEffect(() => {
    load();
  }, [load]);

  const setStatus = async (row: FeedbackRow, status: "accepted" | "resolved") => {
    if (status === "resolved" && !window.confirm(`把 #${row.id} 标记为已解决？用户之后就可以提交新的反馈，已解决不能改回。`)) return;
    setSavingId(row.id);
    setError(null);
    try {
      await api(`/feedback/${row.id}/status`, { method: "POST", body: { status } });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "操作失败");
    } finally {
      setSavingId(null);
    }
  };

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
          placeholder="按反馈内容、用户名、用户 ID、邮箱搜索"
          aria-label="搜索反馈"
        />
        <select
          value={filter}
          onChange={(event) => {
            setPage(1);
            setFilter(event.target.value as Filter);
          }}
          aria-label="状态"
        >
          {(Object.keys(FILTER_LABELS) as Filter[]).map((key) => (
            <option key={key} value={key}>{FILTER_LABELS[key]}</option>
          ))}
        </select>
        <button type="submit">搜索</button>
      </form>
      <p className="small muted">每个用户同时只能有一条未解决的反馈；标记「已解决」后用户才能再提交。</p>
      <ErrorText error={error} />
      {result && (
        <>
          <table>
            <thead>
              <tr>
                <th className="num">ID</th>
                <th>用户</th>
                <th>内容</th>
                <th>状态</th>
                <th>提交时间</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {result.data.map((row) => (
                <tr key={row.id} className={row.status === "open" ? "highlight" : undefined}>
                  <td className="num">{row.id}</td>
                  <td>
                    <div>{row.displayName || (row.username ? `@${row.username}` : <span className="mono">{row.userId}</span>)}</div>
                    <div className="small muted">
                      {row.uid ? `ID ${row.uid}` : ""}
                      {row.username && row.displayName ? ` · @${row.username}` : ""}
                    </div>
                    {row.email && <div className="small muted">{row.email}</div>}
                  </td>
                  <td>
                    <div className="feedback-content">{row.content}</div>
                    {row.pagePath && (
                      <div className="small muted">
                        页面：
                        {row.pagePath === MINI_PROGRAM_PATH ? (
                          "微信小程序"
                        ) : (
                          <a href={`${SITE}${row.pagePath}`} target="_blank" rel="noreferrer">{row.pagePath}</a>
                        )}
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={row.status === "resolved" ? "tag ok" : row.status === "open" ? "tag danger" : "tag"}>
                      {FEEDBACK_STATUS_LABELS[row.status] || row.status}
                    </span>
                    {row.status !== "open" && (
                      <div className="small muted">
                        {formatTime(row.status === "resolved" ? row.resolvedAt : row.acceptedAt)}
                        {row.updatedBy ? ` · ${row.updatedBy}` : ""}
                      </div>
                    )}
                  </td>
                  <td>{formatTime(row.createdAt)}</td>
                  <td>
                    <div className="row">
                      {row.status === "open" && (
                        <button type="button" disabled={savingId === row.id} onClick={() => setStatus(row, "accepted")}>
                          受理
                        </button>
                      )}
                      {row.status !== "resolved" && (
                        <button type="button" className="primary" disabled={savingId === row.id} onClick={() => setStatus(row, "resolved")}>
                          解决
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {result.data.length === 0 && (
                <tr>
                  <td colSpan={6} className="muted">没有反馈</td>
                </tr>
              )}
            </tbody>
          </table>
          <Pager page={result.page} pageSize={result.pageSize} count={result.data.length} total={result.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}
