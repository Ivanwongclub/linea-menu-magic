import { useFinishTrial } from "../editor/store/finishHover";
import { SurfaceImage } from "@/features/editor/components/SurfaceImage";
import { useState } from "react";
import { Check, Search } from "lucide-react";
import { useI18n } from "@/features/i18n/I18nProvider";
import type { PickerFinish } from "../editor/hooks/useFinishOptions";
import { finishMarketingName } from "./finishAxisLine";
import { FinishSwatch } from "./FinishSwatch";

type Props = {
  artworkId?: string;
  indices?: number[];
  finishes: PickerFinish[];
  selectedId: string | null;
  onSelect: (finish: PickerFinish) => void;
};

export function ArtworkFinishPicker({ finishes, selectedId, onSelect, artworkId, indices }: Props) {
  const { language, t } = useI18n();
  const trial = useFinishTrial(indices);
  const [sample,setSample] = useState(false);
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const visible = finishes.filter(f =>
    [f.cyc_code, f.marketing_name, f.marketing_name_zh_hant, f.marketing_name_zh_hans]
      .some(s => s?.toLowerCase().includes(search)));
  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {artworkId && <div className="flex gap-1 rounded-md bg-stone-100 p-1 text-sm">
        {[false,true].map(v=><button key={String(v)} type="button" aria-pressed={sample===v} onClick={()=>setSample(v)}
          className="flex-1 rounded py-2 aria-pressed:bg-white aria-pressed:shadow-sm">
          {v?(language==="en"?"Material sample":"材質樣片"):(language==="en"?"On artwork":"產品效果")+" · #"+artworkId}
        </button>)}
      </div>}
      <label className="flex items-center gap-3 border-b border-border pb-2 focus-within:border-foreground">
        <Search className="h-4 w-4 text-muted-foreground" />
        <input type="search" value={query} onChange={e => setQuery(e.target.value)}
          aria-label={t("editor.finish.searchPlaceholder")} placeholder={t("editor.finish.searchPlaceholder")}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        <span className="text-xs tabular-nums text-muted-foreground">{visible.length} / {finishes.length}</span>
      </label>
      <div className="min-h-0 overflow-y-auto pb-3">
        {!visible.length && <p role="status" className="py-6 text-center text-sm text-muted-foreground">
          {language === "en" ? "No matches. Try another finish name or number." : "找不到相符的表面處理，請試其他名稱或編號。"}
        </p>}
        <div className="grid grid-cols-2 gap-3">
          {visible.map(f => {
            const active = f.id === selectedId;
            return <button key={f.id} data-testid={"artwork-finish-"+f.cyc_code} type="button" {...trial.events(f.id)} aria-pressed={active} onClick={() => {trial.clear();onSelect(f)}}
              className="group relative flex flex-col items-center justify-between border border-border bg-[#f8f8f6] px-2 pb-3 pt-2 text-center transition-colors hover:border-stone-500 focus-visible:outline-offset-[-4px] aria-pressed:border-foreground aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-foreground">
              <span className="absolute left-3 top-3 text-[11px] tabular-nums tracking-widest text-stone-600">{f.cyc_code}</span>
              {active && <span className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-foreground text-background"><Check size={13} /></span>}
              {artworkId && !sample ? <SurfaceImage id={artworkId} code={f.cyc_code} className="h-28 w-28 object-contain md:h-36 md:w-36" /> :
              <FinishSwatch finish={f} className="h-24 w-24 shrink-0 drop-shadow-md transition-transform motion-safe:group-hover:scale-105 md:h-[clamp(86px,11vh,140px)] md:w-[clamp(86px,11vh,140px)]" />}
              <span className="mt-1 text-xs font-medium tracking-wide text-stone-900">{finishMarketingName(f,language)}</span>
              {language !== "en" && <span className="mt-1 text-[10px] tracking-wide text-stone-500">{f.marketing_name}</span>}
            </button>;
          })}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t("editor.finish.swatchDisclaimer")}</p>
    </div>
  );
}
