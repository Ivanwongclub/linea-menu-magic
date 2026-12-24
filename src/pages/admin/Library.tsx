import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/features/i18n/I18nProvider";
import { SurfaceImage } from "@/features/editor/components/SurfaceImage";
import { catalogue, type DisplayModel } from "@/features/editor/lib/displayGeometry";

export function useLabels() {
  const { language } = useI18n();
  return (en: string, tw: string, cn = tw) => (language === "en" ? en : language === "zh-Hans" ? cn : tw);
}
export function useModels() {
  return useQuery({
    queryKey: ["cms-models"],
    queryFn: async ({ signal }) =>
      (await catalogue(signal, "admin")) as (DisplayModel & {
        product: string | null;
        published: boolean;
        stage?: string;
      })[],
    gcTime: 0,
  });
}
export default function Library() {
  const l = useLabels(),
    { data = [], isError, isLoading } = useModels();
  const [filter, set] = useState(""),
    [page, go] = useState(0),
    [term, search] = useState("");
  const cache = useQueryClient();
  const [saving, save] = useState("");
  const [failed, fail] = useState("");
  async function changeDefault(key:string, code:string) {
    save(key); fail("");
    try {
      const {error}=await supabase.from("artwork_card_defaults")
        .upsert({model_key:key,finish_code:code});
      if(error) throw error;
      await Promise.all(["cms-models","published-trims"].map(k=>cache.invalidateQueries({queryKey:[k]})));
    } catch { fail(key); } finally { save(""); }
  }
  const labels = [
    l("All", "全部"),
    l("Unlinked", "未關聯", "未关联"),
    l("Linked", "已關聯", "已关联"),
    l("Published", "已發布", "已发布"),
  ];
  const rows = data.filter(
    (m) =>
      (!filter ||
        filter === (!m.product ? "1" : "2") ||
        (filter === "3" && m.published && (!m.stage || m.stage === "live"))) &&
      (m.id + " " + m.category).toLowerCase().includes(term.toLowerCase()),
  );
  return (
    <div className="space-y-4 text-sm">
      <div className="flex gap-3 items-center flex-wrap">
        <h1 className="text-xl mr-auto">
          {l("Artwork Centre", "素材中心")} · {rows.length}
        </h1>
        <input
          className="border p-2"
          placeholder={l("Search", "搜尋", "搜索")}
          value={term}
          onChange={(e) => {
            search(e.target.value);
            go(0);
          }}
        />
        <select
          className="border p-2"
          value={filter}
          onChange={(e) => {
            set(e.target.value);
            go(0);
          }}
        >
          {labels.map((v, i) => (
            <option value={i || ""} key={v}>
              {v}
            </option>
          ))}
        </select>
        <Link className="px-4 py-2 bg-foreground text-background" to="?tab=upload">
          {l("Upload & review", "上載及覆核", "上传及复核")}
        </Link>
      </div>
      {isError ? (
        l("Unable to load", "未能載入", "未能载入")
      ) : isLoading ? (
        "…"
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {rows.slice(page * 8, page * 8 + 8).map((m) => (
            <div key={m.key} className="border p-3">
              <SurfaceImage id={m.id} code={m.cardFinish || "07"} className="w-full h-36 object-contain bg-secondary/40" />
              <label className="flex flex-wrap items-center justify-between gap-1 text-xs mt-2">
                {l("Default finish","預設表面處理","默认表面处理")}
                <select disabled={!!saving} value={m.cardFinish || "07"} className="border p-2"
                  onChange={e=>changeDefault(m.key,e.target.value)}>
                  {Array.from({length:10},(_,i)=>String(i+1).padStart(2,"0")).map(code=><option key={code}>{code}</option>)}
                </select>
              </label>
              {failed===m.key && <p role="alert">{l("Save failed","儲存失敗","保存失败")}</p>}
              <div className="flex justify-between my-2">
                <strong>
                  #{m.id} {l(m.category.replace(/^[^ ]+ /, ""), m.category.split(" ")[0],m.category.split(" ")[0].replace(/[鈕環繩飾屬標誌連]/g,c=>"钮环绳饰属标志连"["鈕環繩飾屬標誌連".indexOf(c)]))}
                </strong>
                <Link
                  className="underline"
                  to={m.product ? "/admin/products/" + m.product : "/admin/products/new?model=" + m.key}
                >
                  {m.product ? l("Product", "產品", "产品") : l("Link product", "關聯產品", "关联产品")}
                </Link>
              </div>
              <div className="flex gap-4 text-xs">
                {["structure", "regions"].map((t, i) => (
                  <Link key={t} to={"?tab=" + t} onClick={() => sessionStorage.setItem("cms-model", m.key)}>
                    {i ? l("Regions", "加工區域", "加工区域") : l("Structure", "部件結構", "部件结构")}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-center gap-4">
        <button disabled={!page} onClick={() => go(page - 1)}>
          ←
        </button>
        {page + 1} / {Math.max(1, Math.ceil(rows.length / 8))}
        <button disabled={(page + 1) * 8 >= rows.length} onClick={() => go(page + 1)}>
          →
        </button>
      </div>
    </div>
  );
}
