import * as T from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { parseObjSurfaceParts } from "../../editor/lib/objSurfaceParts.ts";

import {digest,LIMIT} from "./intake.ts";


export async function parseSurface(card:{paths:string[];bytes:number;sha:string}, buffer:ArrayBuffer) {
  if(buffer.byteLength!==card.bytes || buffer.byteLength>LIMIT || await digest(buffer)!==card.sha) throw Error("SHA-256");
  const path=card.paths[0].toLowerCase();
  let root:T.Object3D;
  if(path.endsWith(".stl")){
    if(buffer.byteLength>=84 && (buffer.byteLength-84)%50===0 &&
       new DataView(buffer).getUint32(80,true)!==(buffer.byteLength-84)/50)throw Error("STL");
    root=new T.Mesh(new STLLoader().parse(buffer));
  }else if(path.endsWith(".obj"))root=parseObjSurfaceParts(new TextDecoder().decode(buffer));
  else if(path.endsWith(".glb")){
    const manager=new T.LoadingManager().setURLModifier(url=>{
      if(!/^(blob:|data:)/.test(url))throw Error("External asset");
      return url;
    });
    const gltf=await new GLTFLoader(manager).parseAsync(buffer,"");
    if(gltf.animations.length||gltf.scenes.length!==1)throw Error("Single static GLB scene required");
    root=gltf.scene;
  }else throw Error("Format");
  return root;
}

// Use the editor's 18-float triangle stream. No headers, names, texture paths,
// decimation, coordinate rounding, or source-space normalisation.
export async function convertSurface(root:T.Object3D, store:(blob:Blob)=>Promise<string>){
  root.updateMatrixWorld(true);
  const meshes:T.Mesh[]=[];
  root.traverse(o=>{
    if(o instanceof T.Line || o instanceof T.Points || o instanceof T.SkinnedMesh ||
       o instanceof T.InstancedMesh || (o instanceof T.Mesh && o.morphTargetInfluences?.length))
      throw Error("Static triangle surfaces only");
    if(o instanceof T.Mesh) meshes.push(o);
  });
  const layers:number[]=[], chunks:string[]=[];
  const buffer=new Float32Array(65536*18);
  const bounds=new T.Box3();
  let cursor=0;
  async function flush(){
    const stream=new Blob([buffer.slice(0,cursor)]).stream().pipeThrough(new CompressionStream("gzip"));
    chunks.push(await store(await new Response(stream).blob()));
    cursor=0;
  }
  for(const mesh of meshes){
    const g=mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    const pos=g.getAttribute("position");
    const count=g.index?.count??pos?.count;
    if(!count || count%3)throw Error("Incomplete triangles");
    if(!g.attributes.normal)g.computeVertexNormals();
    const normal=g.attributes.normal;
    const mirrored=mesh.matrixWorld.determinant()<0;
    const vertex=new T.Vector3();
    layers.push(count/3);
    for(let i=0;i<count;i+=3){
      for(let k=0;k<3;k++){
        const ix=i+(mirrored&&k?3-k:k);
        const n=g.index?.getX(ix)??ix;
        vertex.fromBufferAttribute(pos,n).toArray(buffer,cursor+3*k);
        bounds.expandByPoint(vertex);
        vertex.fromBufferAttribute(normal,n).toArray(buffer,cursor+9+3*k);
      }
      cursor+=18;
      if(cursor===buffer.length){
        if(!buffer.every(Number.isFinite))throw Error("Invalid coordinates");
        await flush();
      }
    }
    g.dispose();
  }
  if(!layers.length || !(bounds.getSize(new T.Vector3()).length()>0) ||
     !buffer.subarray(0,cursor).every(Number.isFinite))throw Error("Invalid surface");
  if(cursor)await flush();
  return {layers,chunks};
}

// Count enclosed voids in the editor's front projection, ignoring isolated
// raster pinholes. A projected opening need not be a drilled manufacturing hole.
export function projectedOpenings({owner,size}:{owner:Int32Array;size:number}){
  const seen=new Uint8Array(owner.length);
  const queue=new Int32Array(owner.length);
  let count=0;
  for(let start=0;start<owner.length;start++){
    if(seen[start]||owner[start]>=0)continue;
    let head=0,tail=1,edge=false;
    queue[0]=start;seen[start]=1;
    while(head<tail){
      const i=queue[head++],x=i%size;
      if(!x||x===size-1||i<size||i>=owner.length-size)edge=true;
      for(const j of [i+1,i-1,i+size,i-size]){
        if(j>=0&&j<owner.length&&!seen[j]&&owner[j]<0){seen[j]=1;queue[tail++]=j}
      }
    }
    if(!edge&&tail>=9)count++;
  }
  return count;
}
