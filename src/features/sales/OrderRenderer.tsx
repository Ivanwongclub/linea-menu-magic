import {Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode} from "react";
import {Canvas} from "@react-three/fiber";
import type {Group} from "three";
import type {OrbitControls} from "three-stdlib";
import {EditorModel} from "../editor/components/EditorModel";
import type {TextSceneReport} from "../editor/components/branding/BrandingMeshes";
import {useEditorStore} from "../editor/store/useEditorStore";
import {normalizeRecipe} from "../editor/lib/recipe";
import {displayFinishes} from "../editor/lib/displayProduct";
import {useLogoSources} from "../editor/hooks/useLogoAssets";
import {useLayerMaterials} from "../editor/hooks/useLayerMaterials";
import {zoneStyleFor} from "../editor/lib/finishMaterial";
import {scaleContour} from "../editor/lib/zones";
import {exportDesign} from "../editor/lib/exportScene";
import {exportPro} from "../editor/lib/exportPro";

type Props={raw:unknown;format:"glb"|"obj"|"stl";finish:(file?:Blob)=>void};
class Boundary extends Component<{children:ReactNode;fail:()=>void}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true}}
 componentDidCatch(){this.props.fail()}
 render(){return this.state.failed?null:this.props.children}
}
export default function OrderRenderer(props:Props){
 return <Boundary fail={()=>props.finish()}><Render {...props}/></Boundary>
}
function Render({raw,format,finish}:Props){
 const recipe=useMemo(()=>normalizeRecipe(raw),[raw]);
 const size=Number(recipe.size_variant_id);
 const material=displayFinishes.find(f=>f.id===recipe.finish_id);
 const root=useRef<Group>(null),controls=useRef<OrbitControls>(null);
 const [ready,setReady]=useState(false),[drawn,setDrawn]=useState(false);
 const [report,update]=useState<TextSceneReport>();
 const [occlusion,setOcclusion]=useState("idle");
 const logos=useLogoSources(recipe.layers),materials=useLayerMaterials(recipe.layers,displayFinishes);
 const base=recipe.base_colour_hex??recipe.base_colour?.hex;
 const styles=useMemo(()=>{
 const byId=new Map(displayFinishes.map(f=>[f.id,f]));
 return recipe.zones?.map(zone=>({...zoneStyleFor(zone.appearance,byId,base,recipe.base_gradient)??{colorHex:"#FFFFFF",metalness:0,roughness:1,preserveMaterial:true,preserveColour:true},
 ...(zone.method==="paint"&&zone.contour?{contour:scaleContour(zone.contour,size)}:{}),
 ...(zone.method==="plane"&&zone.plane?{plane:zone.plane,reliefPreview:zone.reliefPreview}:{})}));
 },[recipe,size,base]);
 const started=useRef(false),active=useRef(false);
 useEffect(()=>{
 if(!material||!recipe.artwork_key||!(size>0)||recipe.layers.length!==(raw as {layers?:unknown[]}).layers?.length){finish();return}
 const store=useEditorStore.getState();
 const key="order:"+crypto.randomUUID();
 store.initialize(recipe,key);
 active.current=true;
 setReady(true);
 const timeout=setTimeout(()=>{if(!started.current)finish()},120000);
 return ()=>{active.current=false;clearTimeout(timeout);if(useEditorStore.getState().hydratedFor===key)useEditorStore.setState(store,true)}
 },[recipe,material,size,raw,finish]);
 const complete=recipe.layers.every(l=>l.visible===false||l.opacity===0||recipe.hidden_groups?.includes(l.placement.targetPart??-1)||report?.layerBoxes.has(l.id));
 useEffect(()=>{
 if(!drawn||!complete||occlusion==="pending"||started.current)return;
 const timer=setTimeout(async()=>{
 if(!root.current||started.current)return;
 started.current=true;
 try{
 const result=format==="glb"?await exportPro(root.current):await exportDesign(root.current,format,"order");
 if(active.current)finish(result.blob);
 }catch{if(active.current)finish()}
 },300);
 return ()=>clearTimeout(timer)
 },[drawn,complete,occlusion,format,finish]);
 if(!ready||!material)return null;
 return <div aria-hidden style={{position:"fixed",left:-2000,top:0,width:320,height:320,pointerEvents:"none"}}>
 <Canvas><Suspense fallback={null}>
 <EditorModel multiFace approvedFinish={material.id} url={"display:"+recipe.artwork_key}
 scaleFactor={size/24} variantScale={1} sizePrimaryMm={size} isMetal finish={material} colour={null}
 baseColourHex={base} baseOpacity={recipe.base_opacity??1} sourceMaterials={false} controlsRef={controls}
 exportContentRef={root} markedGroupIndices={[]} hideMarked hiddenGroups={recipe.hidden_groups}
 zones={recipe.zones} zoneStyles={styles} showRegionTools={false} showEditingGuides={false}
 layers={recipe.layers} logoSources={logos} layerMaterials={materials} onMeshCount={n=>setDrawn(n>0)}
 onTextReport={update} onOcclusionState={setOcclusion}/>
 </Suspense></Canvas></div>
}
