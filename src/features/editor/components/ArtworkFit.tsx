import { usePreviewLanguage } from "@/features/i18n/I18nProvider";
import type { DisplayModel } from "../lib/displayGeometry";

export function ArtworkFit({model,en}:{model:DisplayModel;en:boolean}) {
  const row=model.trial;
  if (!row) return <small className="mt-2 block text-stone-600">{en?"Pending · Open to try":"待分析 · 開啟試排"}</small>;
  return <TrialBadges row={row} en={en}/>;
}

export function TrialBadges({row,en}:{row:import("../lib/surfaceTrial").SurfaceTrial;en:boolean}){
  const cn = usePreviewLanguage() === "zh-Hans";
  const faces: Record<string,string> = en
    ? {front:"Front",back:"Back",left:"Left",right:"Right",top:"Top",bottom:"Bottom"}
    : cn ? {front:"正面",back:"背面",left:"左侧",right:"右侧",top:"顶面",bottom:"底面"} : {front:"正面",back:"背面",left:"左側",right:"右側",top:"頂面",bottom:"底面"};
  const label=row.size===row.extent ? faces[row.face]??(en?"Tilt 5°":"斜面 5°")
    : row.size ? (en?"Try ":"試 ")+row.size+(en?" mm":"毫米") : en?"Review":"覆核";
  const chip=(fits:boolean)=>"rounded px-1.5 py-1 "+(fits?"bg-teal-50 text-teal-900":"bg-orange-50 text-orange-900");
  return <span className="mt-2 flex flex-wrap gap-1 text-[11px]" data-testid="trial-badges">
    <span className={chip(row.size===row.extent)}>{row.extent} {en?"mm":"毫米"} · {en?"Aa":"文字"} · {label}</span>
    <span className={chip(row.logo===row.extent)}>{en?"Front":"正面"} {en?"Logo":cn?"标志":"標誌"} {row.logo===row.extent?"✓":row.logo?"· "+row.logo+(en?" mm":"毫米"):en?"· Review":"· 覆核"}</span>
    {row.multiFaces&&<span className={chip(true)}>{en?"Aa":"文字"} · {faces[row.multiFaces.split("/")[0]]} ／ {en?"Logo":cn?"标志":"標誌"} · {faces[row.multiFaces.split("/")[1]]}</span>}
    {!row.combined&&!row.multiFaces&&!!row.pairSize&&<span className={chip(false)}>{en?"Pair":cn?"图文":"圖文"} · {row.pairSize} {en?"mm":"毫米"}</span>}
    {row.combined&&<span className={chip(true)}>{en?"Together":cn?"正面图文":"正面圖文"}</span>}
  </span>;
}
