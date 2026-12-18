import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../session";
import { ErrorText, Modal, Pager } from "../components";
import { formatTime, SHARE_TYPE_LABELS, type Paged } from "../format";

interface RouteRow {
  id: number;
  name: string | null;
  userId: string | null;
  username: string | null;
  shareType: string;
  isPublic: boolean;
  shareViews: number | null;
  adminDisabledAt: string | null;
  adminDisabledReason: string | null;
  adminDisabledBy: string | null;
  createdAt: string;
  updatedAt: string;
  days: number;
}

type Status = "all" | "public" | "private" | "disabled";
const STATUS_LABELS: Record<Status, string> = { all: "全部", public: "公开", private: "私密", disabled: "已下架" };

const SITE = "https://www.planpingo.site";

export default function RoutesView() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Paged<RouteRow> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState<{ route: RouteRow; action: "disable" | "enable" } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({ q: search, status, page: String(page) });
      setResult(await api<Paged<RouteRow>>(`/routes?${params}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载失败");
    }
  }, [search, status, page]);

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
          placeholder="按路线名、路线 ID、作者用户名或用户 ID 搜索"
          aria-label="搜索路线"
        />
        <select
          value={status}
          onChange={(event) => {
            setPage(1);
            setStatus(event.target.value as Status);
          }}
          aria-label="状态"
        >
          {(Object.keys(STATUS_LABELS) as Status[]).map((key) => (
            <option key={key} value={key}>{STATUS_LABELS[key]}</option>
          ))}
        </select>
        <button type="submit">搜索</button>
      </form>
      <ErrorText error={error} />
      {result && (
        <>
          <table>
            <thead>
              <tr>
                <th className="num">ID</th>
                <th>路线</th>
                <th>作者</th>
                <th>状态</th>
                <th className="num">天数</th>
                <th>更新时间</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {result.data.map((route) => (
                <tr key={route.id} className={route.adminDisabledAt ? "highlight" : undefined}>
                  <td className="num">{route.id}</td>
                  <td>
                    {route.isPublic && !route.adminDisabledAt ? (
                      <a href={`${SITE}/travelPlans/${route.id}`} target="_blank" rel="noreferrer">
                        {route.name || "未命名路线"}
                      </a>
                    ) : (
                      route.name || "未命名路线"
                    )}
                  </td>
                  <td>{route.username ? `@${route.username}` : <span className="mono">{route.userId}</span>}</td>
                  <td>
                    {route.adminDisabledAt ? (
                      <span title={`${route.adminDisabledBy || ""} · ${route.adminDisabledReason || ""}`}>
                        <span className="tag danger">已下架</span>
                        <span className="small muted"> {formatTime(route.adminDisabledAt)}</span>
                      </span>
                    ) : (
                      SHARE_TYPE_LABELS[route.shareType] || route.shareType
                    )}
                  </td>
                  <td className="num">{route.days}</td>
                  <td>{formatTime(route.updatedAt)}</td>
                  <td>
                    {route.adminDisabledAt ? (
                      <button type="button" onClick={() => setActing({ route, action: "enable" })}>解除下架</button>
                    ) : (
                      <button type="button" className="danger" onClick={() => setActing({ route, action: "disable" })}>
                        下架
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {result.data.length === 0 && (
                <tr>
                  <td colSpan={7} className="muted">没有找到路线</td>
                </tr>
              )}
            </tbody>
          </table>
          <Pager page={result.page} pageSize={result.pageSize} count={result.data.length} total={result.total} onPage={setPage} />
        </>
      )}
      <RouteActionModal
        acting={acting}
        onClose={() => setActing(null)}
        onDone={() => {
          setActing(null);
          load();
        }}
      />
    </section>
  );
}

function RouteActionModal({ acting, onClose, onDone }: {
  acting: { route: RouteRow; action: "disable" | "enable" } | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReason("");
    setError(null);
  }, [acting]);

  const disable = acting?.action === "disable";
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!acting) return;
    setSaving(true);
    setError(null);
    try {
      await api(`/routes/${acting.route.id}/${acting.action}`, { method: "POST", body: { reason: reason.trim() } });
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "操作失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={disable ? "强制下架路线" : "解除下架"} open={acting !== null} onClose={onClose}>
      {acting && (
        <form className="stack" onSubmit={submit}>
          <p>
            #{acting.route.id}「{acting.route.name || "未命名路线"}」
          </p>
          {acting.route.adminDisabledAt && (
            <p className="small muted">
              下架于 {formatTime(acting.route.adminDisabledAt)}，操作人 {acting.route.adminDisabledBy}，原因：
              {acting.route.adminDisabledReason}
            </p>
          )}
          <p className="small muted">
            {disable
              ? "下架后路线改为私密：精选路线、创作者主页、分享链接都打不开，已兑换的读者也无法再看；创作者会看到「已被官方停用，请联系客服」，自己不能重新发布。"
              : "解除后路线仍是私密，由创作者自己决定是否重新发布。"}
          </p>
          <textarea
            required
            minLength={2}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={disable ? "下架原因（必填，只有管理员能看到）" : "解除原因（必填）"}
            aria-label="原因"
          />
          <ErrorText error={error} />
          <div className="row end">
            <button type="button" onClick={onClose}>取消</button>
            <button type="submit" className={disable ? "danger primary" : "primary"} disabled={saving}>
              {saving ? "提交中…" : disable ? "确认下架" : "确认解除"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
