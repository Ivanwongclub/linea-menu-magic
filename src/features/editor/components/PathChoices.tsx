export type PathChoice="straight"|"circle"|"edge"|"rows";

export function PathChoices({en,active,choose,disabled,rows}:{en:boolean;active:PathChoice;choose:(p:PathChoice)=>void;disabled:boolean;rows:boolean}) {
  const paths=[
    ["straight","Straight","直線","M5 24H59"],
    ["circle","Arc","圓弧","M5 28Q32 -7 59 28"],
    ["edge","Contour","沿輪廓","M5 24C18 3 36 38 59 14"],
    ["rows","2 rows","雙行","M9 15H55M9 26H55"],
  ] as const;
  return <div className="mb-2 grid grid-cols-4 gap-1" role="group" aria-label={en?"Text path":"文字路徑"}>
    {paths.map(([id,english,chinese,d])=><button key={id} type="button" data-testid={id==="rows"?"two-row-layout":"path-"+id}
      disabled={disabled || (id==="rows"&&!rows)} onClick={()=>choose(id)} aria-pressed={id===active}
      className="rounded-lg border pb-1.5 text-[11px] hover:border-teal-600 aria-pressed:border-teal-700 aria-pressed:bg-teal-50 aria-pressed:text-teal-900 disabled:opacity-50">
      <svg className="mx-auto w-full max-w-16" viewBox="0 0 64 34" aria-hidden="true">
        <path d={d} stroke="currentColor" strokeWidth="1.5" fill="none"/>
        {(id==="rows"?[[18,12,0],[29,12,0],[40,12,0],[18,23,0],[29,23,0],[40,23,0]]:
          id==="straight"?[[14,21,0],[26,21,0],[38,21,0],[50,21,0]]:
          id==="circle"?[[12,16,-38],[25,9,-12],[39,9,12],[52,16,38]]:
          [[13,15,-15],[25,16,15],[37,20,7],[50,17,-21]]).map(([x,y,r],i)=>
          <text key={i} transform={`translate(${x} ${y}) rotate(${r})`} textAnchor="middle" fontWeight="600" fontSize="9" fill="currentColor">{(id==="rows"?"ABCDEF":"WINC")[i]}</text>)}
      </svg>{en?english:chinese}
    </button>)}
  </div>;
}
