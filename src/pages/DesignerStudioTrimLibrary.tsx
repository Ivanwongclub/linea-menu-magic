import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowUpRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { catalogue } from "@/features/editor/lib/displayGeometry";
import { SurfaceImage } from "@/features/editor/components/SurfaceImage";
import { useAuth } from "@/features/auth/AuthProvider";
import { useI18n } from "@/features/i18n/I18nProvider";

export default function DesignerStudioTrimLibrary() {
  const { language, t } = useI18n();
  const { session } = useAuth();
  const en = language === "en";
  const [query, search] = useState("");
  const [category, filter] = useState("");
  const [finish, choose] = useState("");
  const list = useQuery({
    queryKey: ["published-trims"],refetchInterval:30000,
    queryFn: ({signal}) => catalogue(signal, true),
    refetchOnMount: "always",
  });
  const models = list.data ?? [];
  const visible = models.filter(m => (!category || m.category === category) &&
    ("#" + m.id + " " + m.category).toLowerCase().includes(query.trim().toLowerCase()));
  const categories = ["", ...new Set(models.map(m => m.category))];
  const preview = (m: typeof models[number]) => finish || m.cardFinish || "07";
  const title = (s:string) => s ? en ? s.replace(/^\S+\s+/,"") : s.split(" ")[0] : en ? "All" : "全部";
  return <section className="max-w-7xl mx-auto px-6 py-4 lg:px-10">
    <div className="flex flex-wrap justify-between gap-2 items-center mb-3">
      <div><p className="text-xs uppercase tracking-widest text-muted-foreground mb-2">{t("studio.title")}{"\u3000/\u3000"}3D</p>
        <h1 className="text-xl font-semibold">{en ? "Trim Library" : "3D 配件圖鑑"} <span className="text-base font-normal text-muted-foreground">{visible.length}</span></h1>
      </div>
      <Button asChild variant="outline"><Link to={session?"/designer-studio/workspace?tab=library":"/contact"}>{t(session?"studio.myWorkspace":"studio.requestAccess")}</Link></Button>
    </div>
    <div className="flex flex-wrap items-center gap-4 justify-between">
      <label className="relative w-full sm:w-72"><Search className="absolute left-3 top-3 w-4 h-4"/>
        <Input className="pl-9" placeholder={en?"Search number or category":"搜尋款號或分類"} value={query} onChange={e=>search(e.target.value)}/>
      </label>
      <div className="flex gap-2 items-center flex-wrap"><button className="border p-2 text-xs aria-pressed:bg-secondary" aria-pressed={!finish} onClick={()=>choose("")}>{en?"Defaults":language==="zh-Hant"?"各款預設":"各款默认"}</button>
        {Array.from({length:10},(_,i)=>String(i+1).padStart(2,"0")).map(code=>
          <button key={code} onClick={()=>choose(code)} aria-pressed={code===finish} className="rounded-full overflow-hidden ring-offset-2 aria-pressed:ring-2 ring-foreground">
            <img className="w-7 h-7 object-cover" src={"/finish-previews/"+code+".webp?v=g"} alt={"Finish "+code}/>
          </button>)}
      </div>
    </div>
    <div className="flex overflow-x-auto whitespace-nowrap gap-2 my-3">
      {categories.map(c=><button key={c} aria-pressed={category===c} onClick={()=>filter(c)}
        className="border py-2 px-3 text-xs hover:border-foreground aria-pressed:bg-foreground aria-pressed:text-background">{title(c)}</button>)}
    </div>
    {list.isLoading ? <p role="status">{en?"Loading…":"載入中…"}</p> : list.isError ?
      <Button onClick={()=>list.refetch()}>{en?"Reload catalogue":"重新載入圖鑑"}</Button> : !visible.length ?
      <p>{en?"No matching artwork":"找不到符合的模型"}</p> :
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
        {visible.map(m=><Link key={m.key} to={"/designer-studio/editor/new?artwork="+m.id+"&finish="+preview(m)}
          className="group border hover:border-foreground transition-colors">
          <div className="aspect-square bg-[#f6f5f2] overflow-hidden">
            <SurfaceImage id={m.id} code={preview(m)} className="h-full w-full object-contain transition-transform"/>
          </div>
          <div className="flex items-center justify-between p-4"><div><span className="text-xs text-muted-foreground">{title(m.category)}</span>
            <p className="font-semibold">#{m.id}</p></div><ArrowUpRight size={18}/></div>
        </Link>)}
      </div>}
  </section>;
}
