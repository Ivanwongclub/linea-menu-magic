import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useFlatCrudTable } from "@/features/admin/hooks/useFlatCrudTable";
import { useLabels } from "./Library";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
export default function Members() {
  const l = useLabels(),
    [name, set] = useState(""),
    [term, search] = useState(""),
    [brand, choose] = useState(""),
    [busy, lock] = useState(false);
  const { query, create, update } = useFlatCrudTable("brands");
  const members = useQuery({
    queryKey: ["cms-members"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("cms_members");
      if (error) throw error;
      return data as { id: string; email: string; brands: string[] }[];
    },
  });
  const selected = query.data?.find((b) => b.id === brand);
  async function run(task: () => Promise<unknown>) {
    lock(true);
    try {
      await task();
      await members.refetch();
    } catch {
      toast.error(l("Could not save", "未能儲存", "无法保存"));
    } finally {
      lock(false);
    }
  }
  return (
    <section className="space-y-5 text-sm">
      <h1 className="text-xl">{l("Customers & Brands", "會員與品牌", "会员与品牌")}</h1>
      <div className="flex gap-3 flex-wrap">
        <input
          className="border px-3"
          placeholder={l("Brand name", "品牌名稱", "品牌名称")}
          value={name}
          onChange={(e) => set(e.target.value)}
        />
        <Button
          disabled={busy || !name.trim()}
          onClick={() =>
            run(async () => {
              const slug = crypto.randomUUID();
              await create.mutateAsync({ name: name.trim(), slug });
              set("");
              choose((await query.refetch()).data?.find((b) => b.slug === slug)?.id ?? "");
            })
          }
        >
          {l("Add brand", "新增品牌")}
        </Button>
        <select className="border p-2" value={brand} onChange={(e) => choose(e.target.value)}>
          <option value="">{l("Choose brand", "選擇品牌", "选择品牌")}</option>
          {query.data?.map((b) => (
            <option value={b.id} key={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        {selected && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => run(() => update.mutateAsync({ id: brand, values: { is_active: !selected.is_active } }))}
          >
            {selected.is_active ? l("Disable brand", "停用品牌") : l("Enable brand", "啟用品牌", "启用品牌")}
          </Button>
        )}
      </div>
      <input
        className="border p-2"
        value={term}
        placeholder={l("Find member", "搜尋會員", "搜索会员")}
        onChange={(e) => search(e.target.value)}
      />
      <div className="max-h-[52vh] overflow-auto">
        {members.isError && l("Unable to load", "未能載入", "未能载入")}
        {members.data
          ?.filter((m) => m.email?.toLowerCase().includes(term.toLowerCase()))
          .map((m) => (
            <div className="border-b p-3 flex justify-between" key={m.id}>
              {m.email}
              {selected && (
                <label>
                  <input
                    type="checkbox"
                    disabled={busy || !selected.is_active}
                    checked={m.brands.includes(brand)}
                    onChange={(e) => {
                      const grant = e.target.checked;
                      run(async () => {
                        const db = supabase.from("brand_memberships");
                        const { error } = await (grant
                          ? db.insert({ user_id: m.id, brand_id: brand, role: "member" })
                          : db.delete().eq("brand_id", brand).eq("user_id", m.id).eq("role", "member"));
                        if (error) throw error;
                      });
                    }}
                  />{" "}
                  {l("Allow access", "允許查看", "允许查看")} · {selected.name}
                </label>
              )}
            </div>
          ))}
      </div>
    </section>
  );
}
