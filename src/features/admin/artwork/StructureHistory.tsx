import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { validLayout, type StructureGroup } from "../../editor/lib/structureLayout";

export function StructureHistory({
  modelKey,
  revision,
  parts,
  en,
  restore,
}: {
  modelKey: string;
  revision: number;
  parts: number;
  en: boolean;
  restore: (groups: StructureGroup[] | null) => void;
}) {
  const [open, show] = useState(false),
    [page, setPage] = useState(0);
  const t = (zh: string, english: string) => (en ? english : zh);
  const { data, isError, isLoading } = useQuery({
    queryKey: ["structure-history", modelKey, revision, page],
    enabled: open,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .from("structure_history")
        .select("revision,changed_at,part_count,groups")
        .eq("model_key", modelKey)
        .lt("revision", revision)
        .order("revision", { ascending: false })
        .range(page * 5, page * 5 + 5)
        .abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setPage(0);
          show(true);
        }}
      >
        {t("版本記錄", "History")}
      </Button>
      <Dialog open={open} onOpenChange={show}>
        <DialogContent className="max-h-[88vh] overflow-auto">
          <DialogTitle>
            {t("版本記錄", "History")} · v{revision}
          </DialogTitle>
          <DialogDescription>
            {t(
              "先還原至草稿，再儲存為新版本。自動版本會重新計算分組。",
              "Restore to a draft, then save as a new version. Automatic layouts are recalculated.",
            )}
          </DialogDescription>
          {isLoading
            ? "…"
            : isError
              ? t("未能讀取記錄", "Cannot load history")
              : !data?.length
                ? t("暫無舊版本", "No previous versions")
                : data.slice(0, 5).map((row) => {
                    const groups = row.groups;
                    const valid = row.part_count === parts && (groups === null || validLayout(groups, parts));
                    return (
                      <div className="border-t pt-3 text-sm" key={row.revision}>
                        <div className="flex items-center gap-2">
                          <strong>v{row.revision}</strong>
                          <span>{new Date(row.changed_at).toLocaleString(en ? "en-GB" : "zh-HK")}</span>
                          <Button
                            size="sm"
                            className="ml-auto"
                            disabled={!valid}
                            onClick={() => {
                              if (valid) {
                                restore(validLayout(groups, parts) ? groups : null);
                                show(false);
                              }
                            }}
                          >
                            {t("還原至草稿", "Restore draft")}
                          </Button>
                        </div>
                        {!valid
                          ? t("版本不相容", "Incompatible")
                          : groups === null
                            ? t("自動", "Automatic")
                            : validLayout(groups, parts) && (
                                <details>
                                  <summary className="cursor-pointer">
                                    {groups.length} {t("組", "groups")} · {groups[0].name}
                                  </summary>
                                  <ul className="max-h-40 overflow-auto">
                                    {groups.map((g) => (
                                      <li key={g.name}>
                                        {g.name} × {g.indices.length}
                                      </li>
                                    ))}
                                  </ul>
                                </details>
                              )}
                      </div>
                    );
                  })}
          <div className="flex justify-between">
            <button disabled={!page || isLoading} onClick={() => setPage(page - 1)}>
              ← {t("較新", "Newer")}
            </button>
            <button disabled={!data || data.length <= 5} onClick={() => setPage(page + 1)}>
              {t("較舊", "Older")} →
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
