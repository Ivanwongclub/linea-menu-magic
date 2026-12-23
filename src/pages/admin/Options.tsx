import { useState } from "react";
import { useFlatCrudTable } from "@/features/admin/hooks/useFlatCrudTable";
import { useLabels } from "./Library";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
export default function Options() {
  const l = useLabels(),
    options = useFlatCrudTable("catalogue_options", { orderBy: "sort_order" });
  const empty = { id: "", kind: "origin", name: "", name_zh_hant: "", name_zh_hans: "", sort_order: 0 };
  const [row, set] = useState(empty);
  const action = async (task: Promise<unknown>) => {
    try {
      await task;
      set({ ...empty, kind: row.kind });
    } catch {
      toast.error(l("Check duplicates and references", "請檢查是否重複或使用中", "请检查是否重复或使用中"));
    }
  };
  const { id, ...values } = row;
  return (
    <div className="text-sm space-y-3">
      <div className="flex flex-wrap gap-2">
        <select className="border" value={row.kind} onChange={(e) => set({ ...empty, kind: e.target.value })}>
          <option value="origin">{l("Country of origin", "原產地", "原产地")}</option>
          <option value="unit">{l("Units", "單位", "单位")}</option>
        </select>
        {(["name", "name_zh_hant", "name_zh_hans"] as const).map((key, i) => (
          <input
            className="border p-2 w-36"
            key={key}
            placeholder={[l("English", "英文"), l("Traditional", "繁體", "繁体"), l("Simplified", "簡體", "简体")][i]}
            value={row[key]}
            onChange={(e) => set({ ...row, [key]: e.target.value })}
          />
        ))}
        <input
          type="number"
          className="w-16 border"
          aria-label={l("Order", "次序")}
          value={row.sort_order}
          onChange={(e) => set({ ...row, sort_order: +e.target.value })}
        />
        <Button
          disabled={![row.name, row.name_zh_hant, row.name_zh_hans].every((s) => s.trim())}
          onClick={() => action(id ? options.update.mutateAsync({ id, values }) : options.create.mutateAsync(values))}
        >
          {id ? l("Save", "儲存", "保存") : l("Add", "新增")}
        </Button>
      </div>
      {options.query.data
        ?.filter((o) => o.kind === row.kind)
        .map((o) => (
          <div key={o.id} className="flex gap-4 p-2 border-b">
            <span className="mr-auto">{l(o.name, o.name_zh_hant, o.name_zh_hans)}</span>
            <button onClick={() => set(o)}>{l("Edit", "修改")}</button>
            <button onClick={() => action(options.setActive.mutateAsync({ id: o.id, isActive: !o.is_active }))}>
              {o.is_active ? l("Disable", "停用") : l("Enable", "啟用", "启用")}
            </button>
            <button
              onClick={() => {
                if (confirm(l("Delete unused option?", "刪除未使用的選項？", "删除未使用的选项？")))
                  action(options.remove.mutateAsync(o.id));
              }}
            >
              {l("Delete", "刪除", "删除")}
            </button>
          </div>
        ))}
    </div>
  );
}
