import { useMemo, useState } from "react";
import { Check, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { randomUUID } from "@/lib/uuid";
import { type PartLibrary, type PartSet } from "../lib/partLibrary";

type Props = {
  en: boolean;
  scope: string;
  changeScope: (key: string) => void;
  sets: PartSet[];
  library: PartLibrary;
  save: (value: PartLibrary) => void;
  selected: number[];
  indices: number[];
  label: (i:number) => string;
};

const icon = "inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-md border px-2 text-xs hover:bg-stone-100 aria-pressed:bg-amber-50 aria-pressed:text-amber-700";
const primary = "rounded-md bg-teal-950 px-3 py-2 text-xs text-white disabled:opacity-40";

export function PartSets({en,scope,changeScope,sets,library,save,selected,indices,label}:Props) {
  const current = sets.find(s=>s.id===scope);
  const [draft,setDraft] = useState<PartSet|null>(null);
  const [query,setQuery] = useState("");
  const [page,setPage] = useState(0);
  const [deleting,setDeleting] = useState(false);
  const [onlyPicked,setOnlyPicked] = useState(false);
  const picked = useMemo(()=>new Set(draft?.indices),[draft]);
  const isAuto = draft?.id.startsWith("auto-");
  const duplicate = !!draft && sets.some(s=>s.id!==draft.id && s.name.toLowerCase()===draft.name.trim().toLowerCase());
  const term = query.trim().toLowerCase();
  const matches = draft && !isAuto ? indices.filter(i=>(!onlyPicked || picked.has(i)) &&
    (!term || (/^#?\d+$/.test(term) ? i+1===Number(term.replace("#","")) : label(i).toLowerCase().includes(term)))) : [];
  const pages = Math.max(1,Math.ceil(matches.length/40));
  const cursor = Math.min(page,pages-1);
  function begin(group?: PartSet) {
    setDraft(group ?? {id:"set-"+randomUUID(),name:"",starred:false,indices:selected.length ? selected :
      current?.indices ?? (scope==="favorites" ? library.favorites : [])});
    setPage(0);setQuery("");setDeleting(false);setOnlyPicked(false);
  }
  function update(item: PartSet) {
    const rest = library.sets.filter(s=>s.id!==item.id);
    save({...library, sets:[item,...rest]});
  }
  function commit() {
    if (!draft || !draft.name.trim() || duplicate || !picked.size) return;
    update({...draft,name:draft.name.trim(),indices:[...picked].sort((a,b)=>a-b)});
    changeScope(draft.id);
    setDraft(null);
  }
  function pick(items: number[], checked: boolean) {
    if (!draft) return;
    const next = new Set(picked);
    for (const i of items) {if (checked) next.add(i);else next.delete(i)}
    setDraft({...draft,indices:[...next]});
  }
  const fav = en?"Favorites":"收藏";
  return <div className="space-y-1.5 py-1 text-xs">
    <div className="flex gap-1">
      <button type="button" data-testid="create-part-set" className={icon+" flex-1"} onClick={()=>begin()}>
        <Plus size={14}/>{en?"New set":"自訂分組"}</button>
      <button type="button" data-testid="show-favorites" className={icon} aria-pressed={scope==="favorites"}
        onClick={()=>changeScope(scope==="favorites"?"":"favorites")}>
        <Star size={13} fill={scope==="favorites"?"currentColor":"none"}/>{fav} · {library.favorites.length}
      </button>
    </div>
    <div className="flex items-center gap-1">
      <select data-testid="component-filter" aria-label={en?"Component":"部件分組"} value={scope}
        className="h-8 min-w-0 flex-1 rounded-md border bg-background px-1" onChange={e=>changeScope(e.target.value)}>
        <option value="">{en?"All layers":"全部圖層"} · {indices.length}</option>
        <option value="favorites">{fav} · {library.favorites.length}</option>
        {sets.map(s=><option key={s.id} value={s.id}>{s.starred?"★ ":""}{s.name} · {s.indices.length}</option>)}
      </select>
      {current && <>
        <button type="button" className={icon} data-testid="star-set" aria-pressed={current.starred}
          aria-label={en?"Favorite set":"收藏分組"} onClick={()=>update({...current,starred:!current.starred})}>
          <Star size={13} fill={current.starred?"currentColor":"none"}/></button>
        <button type="button" className={icon} data-testid="edit-set" aria-label={en?"Edit set":"編輯分組"} onClick={()=>begin(current)}>
          <Pencil size={13}/></button>
      </>}
    </div>
    {scope==="favorites" && sets.some(s=>s.starred) && <div className="flex flex-wrap gap-1">
      {sets.filter(s=>s.starred).map(s=><button key={s.id} className="max-w-full truncate rounded bg-amber-50 px-2 py-1 text-amber-900"
        onClick={()=>changeScope(s.id)}>★ {s.name}</button>)}
    </div>}
    <Dialog open={!!draft} onOpenChange={v=>{if(!v)setDraft(null)}}>
      {draft && <DialogContent data-testid="set-dialog" className="max-h-[93dvh] w-[94vw] gap-3 overflow-auto rounded-lg p-5 sm:max-w-lg"
        onKeyDown={e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="z")e.stopPropagation()}}>
        <DialogTitle>{isAuto?(en?"Name component":"部件命名"):(en?"Custom set":"自訂部件分組")}</DialogTitle>
        <DialogDescription className="text-xs">{en?"Saved in this browser for this artwork.":"儲存在此瀏覽器，僅套用至目前款式。"}</DialogDescription>
        <div className="flex gap-2">
          <input autoFocus maxLength={48} data-testid="set-name" className="min-w-0 flex-1 rounded-md border p-2 text-sm"
            aria-label={en?"Set name":"分組名稱"} placeholder={en?"Set name":"分組名稱"} value={draft.name}
            onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing)commit()}}
            onChange={e=>setDraft({...draft,name:e.target.value})}/>
          <button className={icon+" h-auto"} data-testid="draft-star" aria-pressed={draft.starred} aria-label={en?"Favorite set":"收藏分組"}
            onClick={()=>setDraft({...draft,starred:!draft.starred})}><Star size={16} fill={draft.starred?"currentColor":"none"}/></button>
        </div>
        {duplicate && <span role="alert" className="text-xs text-red-700">{en?"Name already used":"此名稱已使用"}</span>}
        {!isAuto && <>
          <input type="search" value={query} data-testid="set-search" aria-label={en?"Find layer":"搜尋圖層"}
            placeholder={en?"Search name or #":"搜尋名稱或編號"} className="rounded-md border p-2 text-sm"
            onChange={e=>{setQuery(e.target.value);setPage(0)}}/>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button className={icon} aria-pressed={onlyPicked} onClick={()=>{setOnlyPicked(!onlyPicked);setPage(0)}}>
              {en?"Selected":"已選"} · {picked.size}</button>
            <button onClick={()=>pick(matches,true)}>{en?"Add results":"加入搜尋結果"} ({matches.length})</button>
            <button className="ml-auto" onClick={()=>pick([...picked],false)}>{en?"Clear":"清空"}</button>
          </div>
          <div key={cursor+term+onlyPicked} className="max-h-[35dvh] divide-y overflow-auto rounded-md border text-sm">
            {matches.slice(cursor*40,cursor*40+40).map(i=><label key={i} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-teal-50">
              <input type="checkbox" data-index={i} className="accent-teal-900" checked={picked.has(i)} onChange={e=>pick([i],e.target.checked)}/>
              <span className="truncate">{label(i)}</span>
            </label>)}
            {!matches.length && <p className="p-4 text-xs">{en?"No matching layers":"沒有相符圖層"}</p>}
          </div>
          {pages>1 && <div className="flex items-center justify-center gap-4 text-xs">
            <button disabled={!cursor} onClick={()=>setPage(cursor-1)}>{en?"Previous":"上頁"}</button>
            <span>{cursor+1} / {pages}</span>
            <button disabled={cursor+1===pages} onClick={()=>setPage(cursor+1)}>{en?"Next":"下頁"}</button>
          </div>}
        </>}
        <div className="flex items-center gap-2">
          {library.sets.some(s=>s.id===draft.id) && <button className={icon+" text-red-800"} data-testid="remove-set" onClick={()=>{
            if (!deleting) return setDeleting(true);
            save({...library,sets:library.sets.filter(s=>s.id!==draft.id)});
            changeScope("");setDraft(null);
          }}><Trash2 size={14}/>{deleting?(en?"Confirm":"確認"):(isAuto?(en?"Reset":"還原"):(en?"Delete set":"刪除分組"))}</button>}
          <button className={icon+" ml-auto"} onClick={()=>setDraft(null)}>{en?"Cancel":"取消"}</button>
          <button className={primary+" inline-flex items-center gap-1"} data-testid="save-set" disabled={deleting||!picked.size||duplicate||!draft.name.trim()}
            onClick={commit}><Check size={14}/>{en?"Save":"儲存"} · {picked.size}</button>
        </div>
      </DialogContent>}
    </Dialog>
  </div>;
}
