import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { catalogue } from "@/features/editor/lib/displayGeometry";
import { SurfaceImage } from "@/features/editor/components/SurfaceImage";

export default function ModelPreview() {
  const {data, isError, refetch} = useQuery({
    queryKey:["published-trims"],refetchInterval:30000,queryFn:({signal})=>catalogue(signal,true)
  });
  return <main className="max-w-6xl mx-auto p-8">
    <Link to="/designer-studio/trim-library">← Trim Library</Link>
    <h1 className="text-3xl font-medium my-6">3D Model Preview</h1>
    {isError && <button onClick={()=>refetch()}>Retry</button>}
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {data?.map(m=><Link className="border p-4" key={m.key} to={"/designer-studio/editor/new?artwork="+m.id}>
        <SurfaceImage id={m.id} code="04" className="w-full aspect-square object-contain"/>
        #{m.id} · {m.category}
      </Link>)}
    </div>
  </main>;
}
