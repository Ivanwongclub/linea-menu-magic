import {BatchProduction} from "./BatchProduction";
import { useArtworkText } from "@/features/admin/artwork/useArtworkText";
import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { inspectStructure, applyStructure, templates, type BatchModel, type Result } from "./batchReview";

export function StructureBatch({
  list,
  en,
  open,
  lock,
}: {
  list: BatchModel[];
  en: boolean;
  open: (id: string) => void;
  lock: (v: boolean) => void;
}) {
  const t = useArtworkText(en);
  const reasons = {
    header: t("檔頭面數不符，請查原檔", "Face count mismatch · check source", "档头面数不符，请查原档"),
    points: t("含點狀部件，請檢視", "Inspect point layers", "含点状部件，请检视"),
    missing: t("原件或面數異常，核對原檔", "Check missing parts or face counts", "原件或面数异常，核对原档"),
    saved: t("已儲存，保留原設定", "Existing settings protected", "已储存，保留原设定"),
    none: t("未有同分類及件數的模板", "No template for this category and part count", "未有同分类及件数的模板"),
    mismatch: t("幾何不符，請逐件核對", "Geometry mismatch · inspect parts", "几何不符，请逐件核对"),
    multiple: t("多個配對，請自行選擇", "Multiple matches · choose manually", "多个配对，请自行选择"),
    error: t("無法確認，請重新掃描", "Unconfirmed · scan again", "无法确认，请重新扫描"),
    conflict: t("資料已更新，請重新掃描", "Changed · scan again", "资料已更新，请重新扫描"),
    applied: t("已套用", "Applied"),
    ready: t("相容", "Compatible"),
    pending: t("未掃描", "Not scanned", "未扫描"),
  };
  const [results, set] = useState<Record<string, Result>>({}),
    [selected, select] = useState<string[]>([]),
    [scope, limit] = useState("all"),
    [tab, filter] = useState("all"),
    [page, go] = useState(0),
    [progress, report] = useState(""),
    [notice, say] = useState("");
  const controller = useRef<AbortController | null>(null);
  const busy = !!progress;
  useEffect(() => () => controller.current?.abort(), []);
  const scoped = list.filter((m) => scope === "all" || (scope === "private") === !!m.private);
  const status = (m: BatchModel) => results[m.key]?.status ?? "pending";
  const review = (m: BatchModel) => !["ready", "pending", "applied", "saved"].includes(status(m));
  const ready = scoped.filter((m) => status(m) === "ready");
  const chosen = ready.filter((m) => selected.includes(m.key));
  const views = [
    { key: "all", label: t("全部", "All"), items: scoped },
    {
      key: "issues",
      label: t("異常提示", "Alerts", "异常提示"),
      items: scoped.filter((m) =>
        ["header", "points", "missing", "error", "conflict", "mismatch"].includes(status(m)),
      ),
    },
    { key: "ready", label: t("可套用", "Compatible"), items: ready },
    { key: "review", label: t("待覆核", "Needs review"), items: scoped.filter(review) },
    {
      key: "done",
      label: t("已儲存", "Saved", "已储存"),
      items: scoped.filter((m) => ["saved", "applied"].includes(status(m))),
    },
  ];
  const visible = views.find((v) => v.key === tab)!.items;
  const pageIndex = Math.min(page, Math.max(0, Math.ceil(visible.length / 20) - 1));
  async function run(write: boolean) {
    if (controller.current) return;
    const targets = write ? chosen : scoped;
    const live = targets.filter((m) => !m.private).length;
    if (
      !targets.length ||
      (write &&
        !confirm(
          t(
            "套用到 " +
              targets.length +
              " 款？其中 " +
              live +
              " 款已公開，會同步到 Editor。私人款仍需另行發布。",
            "Apply to " +
              targets.length +
              " models? " +
              live +
              " public models will sync to Editor. Private models still require approval and publication.",
          ),
        ))
    )
      return;
    const ctrl = new AbortController();
    controller.current = ctrl;
    lock(true);
    say("");
    report("…");
    select([]);
    go(0);
    filter("all");
    if (!write)
      set((prev) => {
        const copy = { ...prev };
        for (const m of targets) delete copy[m.key];
        return copy;
      });
    let done = 0,
      successful = 0;
    try {
      const pool = write ? [] : await templates();
      for (const m of targets) {
        if (ctrl.signal.aborted) break;
        report(done + 1 + " / " + targets.length + " · #" + m.id);
        const previous = results[m.key];
        let row: Result;
        try {
          if (write) {
            if (previous?.status !== "ready") continue;
            row = await applyStructure(m, previous);
          } else row = await inspectStructure(m, pool, ctrl.signal);
        } catch {
          if (ctrl.signal.aborted) break;
          row = { status: "error" };
        }
        if (row.status === "applied") successful++;
        set((prev) => ({ ...prev, [m.key]: row }));
        done++;
      }
      say(
        (ctrl.signal.aborted ? t("已停止 · ", "Stopped · ") : "") +
          (write
            ? t("已套用 ", "Applied ") + successful + " / " + targets.length
            : t("已掃描 ", "Scanned ", "已扫描 ") + done + " / " + targets.length),
      );
    } catch {
      say(t("未能載入模板，請重試", "Cannot load templates. Retry.", "未能载入模板，请重试"));
    } finally {
      controller.current = null;
      lock(false);
      report("");
    }
  }
  return (
    <section className="space-y-4"><BatchProduction {...{list,en,lock}} disabled={busy}/>
      <div className="rounded-lg bg-teal-50 p-4 space-y-3">
        <div className="flex gap-2 flex-wrap items-center">
          <h2 className="text-lg font-semibold mr-auto">{t("批量覆核", "Batch review")}</h2>
          <select
            aria-label="Visibility"
            className="rounded border p-2"
            disabled={busy}
            value={scope}
            onChange={(e) => {
              limit(e.target.value);
              select([]);
              go(0);
              filter("all");
            }}
          >
            <option value="all">{t("全部款式", "All artwork")}</option>
            <option value="private">{t("私人款式", "Private only")}</option>
            <option value="public">{t("公開款式", "Public only", "公开款式")}</option>
          </select>
          {busy ? (
            <Button variant="outline" onClick={() => controller.current?.abort()}>
              {t("停止", "Stop")}
            </Button>
          ) : (
            <Button variant="outline" disabled={!scoped.length} onClick={() => run(false)}>
              {t("掃描推薦", "Scan matches", "扫描推荐")} · {scoped.length}
            </Button>
          )}
          <Button disabled={busy || !chosen.length} onClick={() => run(true)}>
            {t("套用已選", "Apply selected", "套用已选")} · {chosen.length}
          </Button>
        </div>
        <p>
          {t(
            "只建議唯一配對。已儲存的結構會保留。套用後公開款會同步，私人款維持私人。",
            "Only unique matches qualify. Saved structures are protected. Public changes sync to Editor. Private models stay private.",
          )}
        </p>
        <p role="status" className="font-medium text-teal-900">
          {progress || notice}
        </p>
      </div>
      <div className="flex gap-2 flex-wrap">
        {views.map((v) => (
          <Button
            key={v.key}
            variant={tab === v.key ? "default" : "outline"}
            onClick={() => {
              filter(v.key);
              go(0);
            }}
          >
            {v.label} · {v.items.length}
          </Button>
        ))}
        <button
          className="underline ml-auto"
          disabled={busy || !ready.length}
          onClick={() => {
            select(chosen.length === ready.length ? [] : ready.map((m) => m.key));
            filter("ready");
            go(0);
          }}
        >
          {chosen.length && chosen.length === ready.length
            ? t("取消全選", "Clear selection", "取消全选")
            : t("全選相容款式", "Select all compatible", "全选相容款式")}
        </button>
      </div>
      <div className="border rounded divide-y">
        {visible.slice(pageIndex * 20, pageIndex * 20 + 20).map((m) => {
          const r = results[m.key];
          return (
            <div key={m.key} data-testid="batch-row" className="flex gap-3 p-3 items-center flex-wrap">
              <input
                className="size-4 accent-teal-800"
                aria-label={"#" + m.id}
                type="checkbox"
                disabled={busy || r?.status !== "ready"}
                checked={selected.includes(m.key)}
                onChange={(e) =>
                  select(e.target.checked ? [...selected, m.key] : selected.filter((k) => k !== m.key))
                }
              />
              <b className="w-16">#{m.id}</b>
              <span className="w-16">{m.private ? t("私人", "Private") : t("公開", "Public", "公开")}</span>
              <span className="min-w-48">
                {m.category} · {m.layers.length} {t("件", "parts")}
              </span>
              <div className="flex-1 min-w-48">
                {r?.status === "ready" ? (
                  <details>
                    <summary className="cursor-pointer text-teal-800 font-medium">
                      {r.template.label} · {r.layout.length} {t("組", "groups", "组")}
                    </summary>
                    <ul className="max-h-36 overflow-auto">
                      {r.layout.map((g) => (
                        <li key={g.name}>
                          {g.name} × {g.indices.length}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : (
                  <span className={review(m) ? "text-amber-800" : ""}>
                    {reasons[status(m)]}
                    {r?.status === "header" ? " · Δ " + Math.abs(m.missing) : ""}
                  </span>
                )}
              </div>
              <button
                className="underline"
                disabled={busy}
                onClick={() => {
                  select([]);
                  say("");
                  set((prev) => {
                    const next = { ...prev };
                    delete next[m.key];
                    return next;
                  });
                  open(m.key);
                }}
              >
                {t("檢視", "Inspect", "检视")} ↗
              </button>
            </div>
          );
        })}
        {!visible.length && <p className="p-4">{t("沒有符合項目", "No matching artwork", "没有符合项目")}</p>}
      </div>
      {visible.length > 20 && (
        <div className="flex justify-center gap-4">
          <button disabled={!pageIndex} onClick={() => go(pageIndex - 1)}>
            ←
          </button>
          {pageIndex + 1} / {Math.ceil(visible.length / 20)}
          <button disabled={(pageIndex + 1) * 20 >= visible.length} onClick={() => go(pageIndex + 1)}>
            →
          </button>
        </div>
      )}
    </section>
  );
}
