import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "../session";
import { ErrorText, Pager } from "../components";
import { formatTime, type Paged } from "../format";

// Same limits as apps/api/api/admin.ts
const TITLE_MAX = 60;
const CONTENT_MAX = 2000;

interface AnnouncementRow {
  version: number;
  titleZh: string;
  contentZh: string;
  titleEn: string | null;
  contentEn: string | null;
  publishedAt: string;
  publishedBy: string;
  withdrawnAt: string | null;
  withdrawnBy: string | null;
}

interface AnnouncementPage extends Paged<AnnouncementRow> {
  latestVersion: number | null;
}

const EMPTY = { titleZh: "", contentZh: "", titleEn: "", contentEn: "" };
type Draft = typeof EMPTY;

const toDraft = (row: AnnouncementRow): Draft => ({
  titleZh: row.titleZh,
  contentZh: row.contentZh,
  titleEn: row.titleEn || "",
  contentEn: row.contentEn || "",
});

function describeError(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback;
  // The backend deploys on its own, so this page can be live before the route exists
  if (err.status === 404 || (err.status === 401 && err.code !== "ADMIN_SESSION_INVALID")) {
    return "后端还没有公告接口，可能正在部署，请稍后刷新";
  }
  return err.message;
}

export default function AnnouncementsView() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<AnnouncementPage | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const filled = useRef(false);

  const load = useCallback(async () => {
    try {
      const next = await api<AnnouncementPage>(`/announcements?page=${page}`);
      setResult(next);
      // Start from the newest version once; never overwrite what is being typed
      if (!filled.current && page === 1) {
        filled.current = true;
        const latest = next.data[0];
        if (latest) setDraft((current) => (current === EMPTY ? toDraft(latest) : current));
      }
    } catch (err) {
      setError(describeError(err, "加载失败"));
    }
  }, [page]);

  useEffect(() => {
    setError(null);
    load();
  }, [load]);

  const run = async (action: () => Promise<unknown>, done: string) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(done);
      if (page === 1) await load();
      else setPage(1);
    } catch (err) {
      setError(describeError(err, "操作失败"));
    } finally {
      setSaving(false);
    }
  };

  const publish = (event: FormEvent) => {
    event.preventDefault();
    if (!window.confirm("发布这条公告？它会成为新版本，所有人下次进入网站都会看到，包括已读过上一版的人。")) return;
    run(() => api("/announcements", { method: "POST", body: draft }), "已发布新版本");
  };

  const withdraw = (row: AnnouncementRow) => {
    if (!window.confirm(`撤下公告 v${row.version}？撤下后网站不再弹出公告，之前的版本也不会恢复展示。`)) return;
    run(() => api(`/announcements/${row.version}/withdraw`, { method: "POST" }), "已撤下");
  };

  const field = (key: keyof Draft) => ({
    value: draft[key],
    onChange: (event: { target: { value: string } }) => {
      const { value } = event.target;
      setDraft((current) => ({ ...current, [key]: value }));
    },
  });

  // English is all or nothing, so an English page never mixes the two languages
  const wantsEnglish = Boolean(draft.titleEn.trim() || draft.contentEn.trim());
  const isCurrent = (row: AnnouncementRow) => row.version === result?.latestVersion && !row.withdrawnAt;

  return (
    <section className="stack">
      <form className="stack" onSubmit={publish}>
        <h2>编辑并发布公告</h2>
        <p className="small muted">
          每次发布都是一个新版本，用户点「已读」后这个版本不再弹出。内容按纯文本显示，保留换行。英文不填时，英文界面显示中文。
        </p>
        <div className="lang-fields">
          <fieldset className="stack">
            <legend>中文（必填）</legend>
            <label>
              标题
              <input className="full" required maxLength={TITLE_MAX} {...field("titleZh")} />
            </label>
            <label>
              内容 <span className="small muted">{draft.contentZh.length}/{CONTENT_MAX}</span>
              <textarea required maxLength={CONTENT_MAX} {...field("contentZh")} />
            </label>
          </fieldset>
          <fieldset className="stack">
            <legend>英文（选填，标题和内容要一起填）</legend>
            <label>
              标题
              <input className="full" lang="en" required={wantsEnglish} maxLength={TITLE_MAX} {...field("titleEn")} />
            </label>
            <label>
              内容 <span className="small muted">{draft.contentEn.length}/{CONTENT_MAX}</span>
              <textarea lang="en" required={wantsEnglish} maxLength={CONTENT_MAX} {...field("contentEn")} />
            </label>
          </fieldset>
        </div>
        <div className="row">
          <button type="submit" className="primary" disabled={saving}>发布新版本</button>
          <button type="button" disabled={saving} onClick={() => setDraft({ ...EMPTY })}>清空</button>
        </div>
      </form>
      <ErrorText error={error} />
      {notice && <p className="ok" role="status">{notice}</p>}
      {result && (
        <>
          <h2>历史版本</h2>
          <table>
            <thead>
              <tr>
                <th className="num">版本</th>
                <th>公告</th>
                <th>状态</th>
                <th>发布</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {result.data.map((row) => (
                <tr key={row.version} className={isCurrent(row) ? "highlight" : undefined}>
                  <td className="num">v{row.version}</td>
                  <td>
                    <strong>{row.titleZh}</strong>
                    <div className="feedback-content">{row.contentZh}</div>
                    {row.titleEn && row.contentEn && (
                      <div className="small muted" lang="en">
                        <strong>{row.titleEn}</strong>
                        <div className="feedback-content">{row.contentEn}</div>
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={isCurrent(row) ? "tag ok" : "tag"}>
                      {isCurrent(row) ? "展示中" : row.withdrawnAt ? "已撤下" : "旧版本"}
                    </span>
                    {row.withdrawnAt && (
                      <div className="small muted">{formatTime(row.withdrawnAt)} · {row.withdrawnBy}</div>
                    )}
                  </td>
                  <td>
                    <div>{formatTime(row.publishedAt)}</div>
                    <div className="small muted">{row.publishedBy}</div>
                  </td>
                  <td>
                    <div className="row">
                      <button type="button" disabled={saving} onClick={() => setDraft(toDraft(row))}>填入编辑框</button>
                      {isCurrent(row) && (
                        <button type="button" className="danger" disabled={saving} onClick={() => withdraw(row)}>撤下</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {result.data.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted">还没有发布过公告</td>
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
