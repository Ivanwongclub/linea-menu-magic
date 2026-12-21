import {faceAngle,facePitch,type LayoutFace} from "./layoutFaces.ts";
import { batchBakeDraws, readbackRows } from "./exportDraws.ts";
import { dilateRows, hasAtlasPixels, waitForDraw } from "./exportRows.ts";
import { checkpoint, type ExportJob } from "./exportJob.ts";
import { pngEncoder } from "./exportPng.ts";
import { writeProGlb, type BakedImage } from "./exportGlb.ts";
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { atlasSteps } from "./exportAtlas.ts";
import { createGlbExportScene, createSelectedExportScene, EXPORT_PART_ID_USER_DATA_KEY,
  type DesignExportResult, type DesignExportSelection } from "./exportScene.ts";

// A GLB has no stencil buffer contract. Project the editor's existing opening
// triangles into the product atlas as alpha cutouts so its actual recess walls
// and floors are visible. Product vertices remain untouched.
function openings(root:T.Group) {
  const sides=new Set<LayoutFace>();
  root.traverseVisible(o=>{
    if(o instanceof T.Mesh&&o.material instanceof T.MeshBasicMaterial&&!o.material.colorWrite&&o.material.stencilWrite)
      sides.add(o.parent?.userData.face??"front");
  });
  const cuts=[...sides].map(side=>openingFor(root,side)).filter(c=>!!c);
  return cuts.length?cuts:null;
}
function openingFor(root:T.Group,side:LayoutFace) {
  root.updateWorldMatrix(true,true);
  const inverse=root.parent ? root.parent.matrixWorld.clone().invert() : new T.Matrix4();
  const rotation=new T.Matrix4().makeRotationX(-facePitch(side)).multiply(new T.Matrix4().makeRotationY(-faceAngle(side)));
  inverse.premultiply(rotation);
  const bounds=new T.Box3();
  const masks:{geometry:T.BufferGeometry;matrix:T.Matrix4}[]=[];
  let floor=Infinity;
  root.traverseVisible(o=>{
    if(!(o instanceof T.Mesh) || !o.parent || (o.parent.userData.face??"front")!==side || !(o.material instanceof T.MeshBasicMaterial)
      || o.material.colorWrite || !o.material.stencilWrite) return;
    const matrix=inverse.clone().multiply(o.matrixWorld);
    masks.push({geometry:o.geometry,matrix});
    const box=new T.Box3().setFromBufferAttribute(o.geometry.attributes.position).applyMatrix4(matrix);
    bounds.union(box);
    for(const child of o.parent.children) {
      if(child instanceof T.Mesh && child.material.stencilFunc===T.EqualStencilFunc) {
        const layer=new T.Box3().setFromBufferAttribute(child.geometry.attributes.position);
        floor=Math.min(floor,layer.applyMatrix4(inverse.clone().multiply(child.matrixWorld)).min.z);
      }
    }
  });
  if(!masks.length || !Number.isFinite(floor)) return null;
  bounds.expandByScalar(.15);
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=2048;
  const ctx=canvas.getContext("2d")!;
  const {min,max}=bounds;
  const pos=new T.Vector3();
  ctx.beginPath();
  for(const {geometry,matrix} of masks) {
    const attr=geometry.attributes.position;
    for(let i=0;i<(geometry.index?.count??attr.count);i++){
      pos.fromBufferAttribute(attr,geometry.index?.getX(i)??i).applyMatrix4(matrix);
      const x=2048*(pos.x-min.x)/(max.x-min.x),y=2048*(pos.y-min.y)/(max.y-min.y);
      if(i%3===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
      if(i%3===2) ctx.closePath();
    }
  }
  ctx.fill();
  const texture=new T.CanvasTexture(canvas);
  texture.flipY=false;
  return {texture,rotation,box:new T.Vector4(min.x,min.y,max.x-min.x,max.y-min.y),floor};
}

// Render the editor's own material program into UV space before lighting.
// This retains calibrated finish and zone uniforms without freezing a camera,
// an HDR reflection or a particular studio exposure into the colour map.
function bakeMaterial(source:T.MeshStandardMaterial, pass:{value:number}, size:number, cut:ReturnType<typeof openings>, separate:boolean) {
  const mat=source.clone();
  mat.side=T.DoubleSide;
  mat.transparent=false;
  mat.blending=T.NoBlending;
  mat.depthTest=mat.depthWrite=false;
  mat.stencilWrite=false;
  mat.customProgramCacheKey=()=>source.uuid+"-export"+(cut?.length??0)+separate;
  mat.onBeforeCompile=(shader,renderer)=>{
    source.onBeforeCompile(shader,renderer);
    shader.uniforms.exportPass=pass;
    if(cut) {
      cut.forEach((c,i)=>{
        shader.uniforms["wincOpening"+i]={value:c.texture};
        shader.uniforms["wincBounds"+i]={value:c.box};
        shader.uniforms["wincFloor"+i]={value:c.floor};
        shader.uniforms["wincRotation"+i]={value:c.rotation};
      });
      shader.vertexShader="varying vec3 wincBakePos;\n"+shader.vertexShader.replace("#include <project_vertex>",
        "#include <project_vertex>\nwincBakePos=(modelMatrix*vec4(transformed,1.)).xyz;");
      shader.fragmentShader="varying vec3 wincBakePos;"+cut.map((_,i)=>
        `uniform sampler2D wincOpening${i};uniform vec4 wincBounds${i};uniform float wincFloor${i};uniform mat4 wincRotation${i};`).join("\n")+"\n"+shader.fragmentShader;
    }
    const input=separate ? "attribute vec2 exportUV; attribute float exportSide;" : "attribute vec3 exportUV;";
    const width=separate ? "exportSide" : "exportUV.z";
    shader.vertexShader=input+" varying vec3 tile;\n"+shader.vertexShader.replace(/}\s*$/, `
      if(${width}==0.) {
        tile=vec3(0.,0.,1.);
        gl_Position=vec4(exportUV.xy*2.-1.,0.,1.);
        return;
      }
      float width=${width};
      float pad=width>=8. ? 1.5 : 0.5;
      vec2 corner=vec2(gl_VertexID % 3 == 1 ? 1. : 0.,gl_VertexID % 3 == 2 ? 1. : 0.);
      vec2 origin=exportUV.xy*${size}. - pad - corner*(width-2.*pad);
      // Extend the sampling triangle to cover its tile, including the gutter.
      tile=vec3(corner*width*2.,width);
      gl_Position=vec4((origin+tile.xy)*2./${size}.-1.,0.,1.);
    }`);
    shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_begin>",T.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0","1.0"));
    // Padded islands cover twice the tile width. Sample the finish and its
    // derivatives at the actual product coordinates, just like the opening.
    // Leave the planar path and the source material program untouched.
    if(shader.uniforms.r5BrushMode && shader.fragmentShader.includes("vR5Mm")){
      shader.fragmentShader=shader.fragmentShader.replace(/void main\s*\(\s*\)\s*\{/, `
        void main() {
        float inset=tile.z>=8. ? 1.5 : .5;
        vec2 offset=tile.z>1. ? (tile.xy-inset)*(2.*tile.z/max(1.,tile.z-2.*inset))-tile.xy : vec2(0.);
        vec3 productPoint=vR5Mm+dFdx(vR5Mm)*offset.x+dFdy(vR5Mm)*offset.y;
        vec3 productDirection=vR5BrushAcrossView+dFdx(vR5BrushAcrossView)*offset.x+dFdy(vR5BrushAcrossView)*offset.y;
        vec3 bakeEye=vViewPosition+dFdx(vViewPosition)*offset.x+dFdy(vViewPosition)*offset.y;
        vec3 bakeNormal=vR5Normal+dFdx(vR5Normal)*offset.x+dFdy(vR5Normal)*offset.y;
        #ifndef FLAT_SHADED
          vec3 bakeViewNormal=vNormal+dFdx(vNormal)*offset.x+dFdy(vNormal)*offset.y;
          #define vNormal bakeViewNormal
        #endif
        #define vViewPosition bakeEye
        #define vR5Normal bakeNormal
        #define vR5Mm productPoint
        #define vR5BrushAcrossView productDirection
      `);
    }
    const stop=shader.fragmentShader.indexOf("#include <lights_fragment_begin>");
    if(stop<0) throw new Error("Cannot bake this shader.");
    shader.fragmentShader="varying vec3 tile; uniform int exportPass;\n"+shader.fragmentShader.slice(0,stop)+`
      vec3 n=normalize(nonPerturbedNormal);
      vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition);
      vec3 t=normalize(dx-n*dot(n,dx));
      vec3 b=cross(n,t);
      if(dot(dy,b)<0.) b=-b;
      if (max(tile.x,tile.y)>=tile.z) discard;
      float m=clamp(metalnessFactor,0.,1.);
      vec3 base=diffuseColor.rgb;
      #ifdef USE_ANISOTROPY
        vec2 dir=vec2(dot(material.anisotropyT,t),dot(material.anisotropyT,b));
        // KHR_materials_anisotropy uses the same perceptual roughness and
        // directional strength convention as the studio. Do not narrow both.
        float strength=clamp(material.anisotropy,0.,1.);
        vec3 direction=vec3(dir/max(length(dir),1e-6)*.5+.5,strength);
      #else
        vec3 direction=vec3(1.,.5,0.);
      #endif
      ${shader.fragmentShader.includes("float r5Mix") ? `
        // Oxide replaces a fraction of the exposed metal.
        float oxide=clamp(r5Mix,0.,1.);
        base=mix(base,g1Oxide,oxide);
        // Keep the Lab's residual metallic response in aged areas.
        m*=1.-oxide*(1.-clamp(r5ReflectanceRetention,0.,1.));
        ${shader.uniforms.recessShadow ? "base*=visibility;" : ""}
      ` : ""}
      vec3 tangentNormal=vec3(dot(normal,t),dot(normal,b),dot(normal,n));
      if(!(dot(tangentNormal,tangentNormal)>.01)) tangentNormal=vec3(0.,0.,1.);
      ${cut ? `
        // Non-planar islands draw a double-size triangle for gutter coverage.
        // Restore the true position at the exported UV before sampling a cut.
        vec3 cutPosition=wincBakePos;
        if(tile.x!=0. || tile.y!=0.) {
          float inset=tile.z>=8. ? 1.5 : .5;
          vec2 shift=(tile.xy-inset)*(2.*tile.z/(tile.z-2.*inset))-tile.xy;
          cutPosition+=dFdx(wincBakePos)*shift.x+dFdy(wincBakePos)*shift.y;
        }` : ""}
      ${cut?.map((_,i)=>`{ vec3 p=(wincRotation${i}*vec4(cutPosition,1.)).xyz;
        vec2 uvCut=(p.xy-wincBounds${i}.xy)/wincBounds${i}.zw;
        if(p.z>wincFloor${i} && all(greaterThan(uvCut,vec2(0.))) && all(lessThan(uvCut,vec2(1.))))
          diffuseColor.a*=1.-texture2D(wincOpening${i},uvCut).a; }`).join("\n")??""}
      if(exportPass==0) gl_FragColor=sRGBTransferOETF(vec4(base,diffuseColor.a));
      else if(exportPass==1) gl_FragColor=vec4(1.,material.roughness,m,1.);
      else if(exportPass==2) gl_FragColor=vec4(.5+.5*tangentNormal,1.);
      else gl_FragColor=vec4(direction,1.);
    }`;
  };
  return mat;
}

type Item={mesh:T.Mesh; source:T.MeshStandardMaterial; geometry:T.BufferGeometry};

async function bake(items:Item[], cut:ReturnType<typeof openings>, owned:Set<{dispose():void}>, png:Map<T.Texture,BakedImage>, job?:ExportJob) {
  await checkpoint(job,"layout",6);
  for(const item of items) item.geometry.computeBoundingBox();
  const regions=cut?items.map(({mesh})=>typeof mesh.userData[EXPORT_PART_ID_USER_DATA_KEY]==="number"?
    cut.map(({rotation,box,floor})=>({matrix:rotation.clone().multiply(mesh.matrixWorld),
      x:box.x,y:box.y,right:box.x+box.z,top:box.y+box.w,floor})):[]):undefined;
  const steps=atlasSteps(items.map(i=>i.geometry),regions);
  let step=steps.next();
  while(step.done===false) {
    await checkpoint(job,"layout",step.value);
    step=steps.next();
  }
  const {size,islands,planar}=step.value;
  await checkpoint(job,"layout",20);
  const renderer=new T.WebGLRenderer({antialias:false});
  const target=new T.WebGLRenderTarget(size,size,{depthBuffer:false});
  const camera=new T.Camera(), scene=new T.Scene(), pass={value:0};
  const mats=new Map<T.MeshStandardMaterial,T.MeshStandardMaterial>();
  const anisotropy=new Map<T.Material,T.Texture>();
  try {
    if(size>renderer.capabilities.maxTextureSize) throw new Error("Export fewer parts on this device.");
    renderer.debug.onShaderError=(gl,program,vs,fs)=>{
      console.error(gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs),gl.getProgramInfoLog(program));
      throw new Error("Surface bake failed. Please use standard GLB.");
    };
    // Under high atlas pressure, reuse the original float UV pairs and
    // store only the integral tile side (0 or powers of two up to 1024).
    // Keep tiny draws float-only so they remain eligible for batching.
    const separate=size===8192 && (items.length>=512 || planar.length*36>256*1024*1024);
    let triangle=0;
    for(const [i,{mesh,source,geometry}] of items.entries()){
      const uv=islands[i];
      const attr=separate
        ? (uv.length>768 ? new Uint16Array(uv.length/2) : new Float32Array(uv.length/2))
        : new Float32Array(uv.length*1.5);
      for(let j=0,k=0;j<uv.length;j+=6) {
        if (triangle && triangle%500000===0) await checkpoint(job,"layout",20+5*triangle/planar.length);
        const extent=Math.round((uv[j+2]-uv[j])*size);
        const side=planar[triangle++] ? 0 : extent+(extent>=5?3:1);
        for(let n=0;n<6;n+=2) {
          if(!separate) { attr[k++]=uv[j+n]; attr[k++]=uv[j+n+1]; }
          attr[k++]=side;
        }
      }
      if(separate) {
        geometry.setAttribute("exportUV",new T.BufferAttribute(uv,2));
        geometry.setAttribute("exportSide",new T.BufferAttribute(attr,1));
      } else geometry.setAttribute("exportUV",new T.BufferAttribute(attr,3));
      let mat=mats.get(source);
      if(!mat) {
        mat=bakeMaterial(source,pass,size,typeof mesh.userData[EXPORT_PART_ID_USER_DATA_KEY]==="number"?cut:null,separate);
        mats.set(source,mat);
        owned.add(mat);
      }
      const proxy=new T.Mesh(geometry,mat);
      proxy.matrixAutoUpdate=false;
      proxy.matrix.copy(mesh.matrixWorld);
      proxy.frustumCulled=false;
      scene.add(proxy);
    }
    const batchBytes=batchBakeDraws(scene,owned);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0,0);
    const directional=items.some(i=>(i.source as T.MeshPhysicalMaterial).anisotropy>0);
    const channels=directional?4:3;
    const rows=readbackRows(size,batchBytes);
    const pad=planar.includes(1);
    const stride=size*4;
    let buffer=new ArrayBuffer(stride*(rows+(pad && rows<size ? 2 : 0)));
    const encoder=pngEncoder(job?.signal);
    owned.add(encoder);
    async function read(channel:number) {
      await checkpoint(job,"finish",25+52*channel/channels);
      if(channel===0) renderer.render(scene,camera);
      const gl=renderer.getContext();
      await waitForDraw(gl,job?.signal);
      let nonempty=false;
      let blob:BakedImage|undefined;
      for(let y=0;y<size;y+=rows) {
        const first=pad && y ? y-1 : y;
        const last=pad && y+rows<size ? y+rows+1 : y+rows;
        const bytes=new Uint8Array(buffer,0,stride*(last-first));
        renderer.readRenderTargetPixels(target,0,first,size,last-first,bytes);
        if(gl.isContextLost()) throw new Error("GPU bake failed. Export smaller selections.");
        const words=new Uint32Array(buffer,0,bytes.length/4);
        nonempty ||= hasAtlasPixels(words);
        if(pad) dilateRows(words,size,first,size);
        const pixels=new Uint8ClampedArray(buffer,stride*(y-first),stride*rows);
        const final=y+rows===size;
        if(final) await checkpoint(job,"finish",25+52*(channel+.5)/channels);
        const encoding=encoder.encode(new ImageData(pixels,size,rows),y,size);
        // Draw ahead only after every row has been read from this target.
        if(final && channel+1<channels) {
          pass.value=channel+1;
          try {
            renderer.render(scene,camera);
            gl.flush();
          } catch(error) {
            void encoding.catch(()=>{});
            throw error;
          }
        }
        // The final readback has no consumer for the returned buffer.
        // Let GLTFExporter scan geometry while the worker compresses it.
        if(final && channel+1===channels && !separate) {
          const pending=encoding.then(result=>{
            if(!result.blob) throw new Error("Incomplete texture");
            return result.blob;
          }).finally(()=>encoder.dispose());
          // Cancellation or writer failure can end the job before it awaits
          // the map. The writer still receives the original rejection.
          void pending.catch(()=>{});
          blob=pending;
          break;
        }
        const result=await encoding;
        job?.signal.throwIfAborted();
        buffer=result.data.data.buffer;
        blob=result.blob;
      }
      if(!nonempty || !blob) throw new Error("GPU bake failed. Export smaller selections.");
      // GLTFExporter still generates the sampler and material references.
      // Only the full PNG is included in the assembled file.
      const texture=new T.DataTexture(new Uint8Array(4),1,1);
      png.set(texture,blob);
      texture.colorSpace=channel===0?T.SRGBColorSpace:T.NoColorSpace;
      texture.magFilter=texture.minFilter=T.LinearFilter;
      texture.needsUpdate=true;
      owned.add(texture);
      return texture;
    }
    const maps:T.DataTexture[]=[];
    for(let channel=0;channel<channels;channel++) maps.push(await read(channel));
    // Free the 8K encoding canvas before building the GLB in this path.
    if(separate) encoder.dispose();
    const [base,orm,normal,direction]=maps;
    const outputs=new Map<T.Material,T.MeshStandardMaterial>();
    items.forEach(({mesh,source,geometry},i)=>{
      const clean=new T.BufferGeometry();
      for(const name of ["position","normal"]) if(geometry.attributes[name]) clean.setAttribute(name,geometry.attributes[name]);
      clean.setAttribute("uv",new T.BufferAttribute(islands[i],2));
      mesh.geometry=clean;
      owned.add(clean);
      let output=outputs.get(source);
      if(!output) {
        output=new T.MeshStandardMaterial({name:"WINC Finish",map:base,normalMap:normal,
          roughness:1,metalness:1,roughnessMap:orm,metalnessMap:orm,side:source.side,transparent:source.transparent,
          alphaTest:cut && typeof mesh.userData[EXPORT_PART_ID_USER_DATA_KEY]==="number" ? .5 : source.alphaTest});
        outputs.set(source,output);
        if(direction && (source as T.MeshPhysicalMaterial).anisotropy>0) anisotropy.set(output,direction);
        owned.add(output);
      }
      mesh.material=output;
    });
    return anisotropy;
  } finally {
    target.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

export async function exportPro(root:T.Group,selection?:readonly DesignExportSelection[],job?:ExportJob):Promise<DesignExportResult> {
  const owned=new Set<{dispose():void}>();
  try {
    await checkpoint(job,"prepare",3);
    const model=createGlbExportScene(selection ? createSelectedExportScene(root,selection) : root);
    // Bake in editor millimetres. The final GLB root converts to metres once.
    model.scale.multiplyScalar(1000);
    model.updateMatrixWorld(true);
    const items:Item[]=[];
    model.traverseVisible(object=>{
      const part=object.userData[EXPORT_PART_ID_USER_DATA_KEY];
      if(object.userData.layerId) object.name="Text";
      if(object.userData.logo) object.name="Logo";
      if(!(object instanceof T.Mesh)) return;
      if(typeof part==="number") object.name="Part "+(part+1);
      const source=object.material;
      // glTF has no polygon offset. Separate printed ink by one micron.
      if(source.polygonOffset && typeof part!=="number") object.position.z+=.001;
      if(!(source instanceof T.MeshStandardMaterial) || source.map ||
        (typeof part!=="number" && !source.userData.shaderPatch)) return;
      // Borrow immutable source attributes, never attach exportUV to the editor.
      const geometry=object.geometry.index ? object.geometry.toNonIndexed() : new T.BufferGeometry();
      if(!object.geometry.index) {
        for(const key of Object.keys(object.geometry.attributes)) geometry.setAttribute(key,object.geometry.getAttribute(key));
      }
      owned.add(geometry);
      items.push({mesh:object,geometry,source});
    });
    const cut=selection ? null : openings(root);
    cut?.forEach(c=>owned.add(c.texture));
    const png=new Map<T.Texture,BakedImage>();
    const directions=items.length ? await bake(items,cut,owned,png,job) : new Map<T.Material,T.Texture>();
    for(const {geometry} of items) {
      geometry.dispose();
      geometry.deleteAttribute("exportUV");
      geometry.deleteAttribute("exportSide");
      owned.delete(geometry);
    }
    items.length=0;
    await checkpoint(job,"pack",78);
    model.traverse(o=>{o.userData={};});
    model.scale.multiplyScalar(.001);
    const exporter=new GLTFExporter();
    // Three r162 reads anisotropy but does not write the glTF extension.
    if(directions.size) exporter.register(writer=>({
      writeMaterial(material,def) {
        const texture=directions.get(material);
        if(!texture) return;
        const api=writer as unknown as {processTexture:(map:T.Texture)=>number;extensionsUsed:Record<string,boolean>};
        const name="KHR_materials_anisotropy";
        api.extensionsUsed[name]=true;
        (def.extensions??={})[name]={anisotropyStrength:1,anisotropyTexture:{index:api.processTexture(texture)}};
      }
    }));
    const blob=await writeProGlb(exporter,model,png,job);
    return {blob,filename:"WINC-Export-Pro.glb",warnings:[]};
  } finally {
    owned.forEach(o=>o.dispose());
  }
}
