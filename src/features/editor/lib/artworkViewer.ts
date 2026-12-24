import { displayFace } from "./artworkPlacement";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { productRelief } from "./materials/productRelief";
import { compilePreviewFinish } from "./materials/approvedPreview";
import { buildStudioScene,BALANCED_CALIBRATION_STUDIO } from "./studioEnvironment";
import { GL_SETTINGS } from "./renderSettings";

export function viewer(canvas:HTMLCanvasElement,parts:T.BufferGeometry[],litSelection=false){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,stencil:true});
  Object.assign(renderer,GL_SETTINGS);
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  const scene=new T.Scene();
  const camera=new T.OrthographicCamera(-20,20,20,-20,0.1,300);
  camera.position.set(30,21,90);
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false;
  controls.minZoom=.45;controls.maxZoom=4;
  controls.update();controls.saveState();
  const studio=buildStudioScene(BALANCED_CALIBRATION_STUDIO);
  const pmrem=new T.PMREMGenerator(renderer);
  const env=pmrem.fromScene(studio,.02,.1,500);
  scene.environment=env.texture;
  pmrem.dispose();
  studio.traverse(obj=>{
    if(obj instanceof T.Mesh){obj.geometry.dispose();[obj.material].flat().forEach(m=>m.dispose());}
  });
  const render=()=>renderer.render(scene,camera);
  const resize=()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const ratio=w/h;
    camera.right=17*Math.max(1,ratio);camera.left=-camera.right;
    camera.top=17*Math.max(1,1/ratio);camera.bottom=-camera.top;
    camera.updateProjectionMatrix();renderer.setSize(w,h,false);render();
  };
  const observer=new ResizeObserver(resize);
  observer.observe(canvas);
  controls.addEventListener("change",render);
  const relief=productRelief(parts,24);
  let material:ReturnType<typeof compilePreviewFinish>;
  let trial:typeof material|undefined;
  const accent=litSelection?new T.MeshStandardMaterial({color:0x16bfae,roughness:.36,metalness:.52,side:T.DoubleSide}):new T.MeshBasicMaterial({color:0x28d5c2,side:T.DoubleSide});
  const point=new T.PointsMaterial({size:6,color:0xffbb58,depthTest:false});
  const meshes=parts.map(g=>new T.Mesh(g,[accent,accent] as T.Material[]));
  const markers=parts.map(g=>new T.Points(g,[point]));
  const ray=new T.Raycaster();
  const origin=camera.position.clone();
  // Split only at chunk and visibility boundaries. Even 11k layers need a
  // single draw per chunk until the user changes the selection.
  function show(ends:number[],selected:number|ReadonlySet<number>,hidden:Set<number>,solo:boolean,points:boolean){
    let base=0,layer=0;
    const bounds=new T.Box3(),v=new T.Vector3();
    meshes.forEach((mesh,k)=>{
      const g=mesh.geometry,p=g.attributes.position;
      g.clearGroups();
      let start=0;
      while(start<p.count){
        const stop=Math.min(p.count,ends[layer]*3-base);
        const active=typeof selected==="number"?layer===selected:selected.has(layer);
        if(!hidden.has(layer)&&(!solo||active)){
          const index=active&&!solo?1:0;
          const last=g.groups[g.groups.length-1];
          if(last&&last.materialIndex===index&&last.start+last.count===start)last.count+=stop-start;
          else g.addGroup(start,stop-start,index);
          if(solo)for(let j=start;j<stop;j++)bounds.expandByPoint(v.fromBufferAttribute(p,j));
        }
        start=stop;
        if(start+base===ends[layer]*3)layer++;
      }
      base+=p.count;
      mesh.visible=g.groups.length>0;
      markers[k].visible=solo&&mesh.visible&&points;
    });
    if(solo&&!bounds.isEmpty()){
      const target=bounds.getCenter(v);
      camera.position.sub(controls.target).normalize().multiplyScalar(origin.length()).add(target);
      controls.target.copy(target);
      controls.maxZoom=Math.max(4,24/Math.max(.00001,bounds.getSize(new T.Vector3()).length()));
      camera.zoom=controls.maxZoom>4?controls.maxZoom:Math.min(4,24/Math.max(.00001,bounds.getSize(new T.Vector3()).length()));
      camera.updateProjectionMatrix();controls.update();
    }else if(controls.target.lengthSq()>0||controls.maxZoom!==4){
      controls.maxZoom=4;controls.reset();
    }
    render();
  }
  let face:ReturnType<typeof displayFace>|undefined;
  const inkEnabled={value:false};
  const decal={value:null as T.CanvasTexture|null};
  const height={value:null as T.DataTexture|null};
  function bindInk(next:typeof material){
    const compile=next.onBeforeCompile;
    const key=next.customProgramCacheKey();
    next.customProgramCacheKey=()=>key+"-artwork-ink";
    next.onBeforeCompile=(shader,renderer)=>{
      compile.call(next,shader,renderer);
      Object.assign(shader.uniforms,{inkEnabled,artworkInk:decal,frontDepth:height});
      shader.fragmentShader="uniform bool inkEnabled; uniform sampler2D artworkInk, frontDepth;\n"+shader.fragmentShader.replace(
        "#include <opaque_fragment>",`
        vec3 projected = vR5Mm * ${face!.scale.toFixed(8)} + ${((face!.size-1)/2).toFixed(1)};
        vec2 inkUV = (projected.xy + 0.5) / ${face!.size.toFixed(1)};
        if (inkEnabled && abs(texture2D(frontDepth, inkUV).r - projected.z) < 1.5) {
          vec4 pigment = texture2D(artworkInk, inkUV);
          outgoingLight = mix(outgoingLight, pigment.rgb, pigment.a);
        }
        #include <opaque_fragment>`);
    };
  }
  return {
    projectCentres(profile:number[][]){
      camera.updateMatrixWorld();
      const v=new T.Vector3();
      return profile.map(([x,y,z])=>{
        v.set(x,y,z).project(camera);
        return [(1+v.x)/2,(1-v.y)/2];
      });
    },
    face(layers:number[]){
      if(!face){
        face=displayFace(parts,layers);
        height.value=new T.DataTexture(face.depth,face.size,face.size,T.RedFormat,T.FloatType);
        height.value.needsUpdate=true;
        if(material){bindInk(material);material.needsUpdate=true;}
      }
      return face;
    },
    mark(image:HTMLCanvasElement|null){
      decal.value?.dispose();
      inkEnabled.value=!!image;
      decal.value=image?new T.CanvasTexture(image):null;
      if(decal.value)decal.value.colorSpace=T.SRGBColorSpace;
      render();
    },
    show,
    pick(x:number,y:number,ends:number[]){
      ray.setFromCamera(new T.Vector2(x,y),camera);
      const hit=ray.intersectObjects(meshes.filter(m=>m.visible),false)[0];
      if(!hit)return -1;
      let face=hit.faceIndex!;
      for(const m of meshes){
        if(m===hit.object)break;
        face+=m.geometry.attributes.position.count/3;
      }
      return ends.findIndex(n=>n>face);
    },
    testFinish(name?:string){
      trial?.dispose();
      trial=name?compilePreviewFinish(name,relief):undefined;
      if(trial)trial.side=T.DoubleSide;
      for(const mesh of meshes)mesh.material=[material,trial??accent];
      render();
    },
    apply(name:string){
      const next=compilePreviewFinish(name,relief);
      next.side=T.DoubleSide;
      if(face)bindInk(next);
      material?.dispose();material=next;
      meshes.forEach((mesh,i)=>{
        mesh.material=[next,accent];
        if(!mesh.parent){
          mesh.geometry.addGroup(0,mesh.geometry.attributes.position.count,0);
          markers[i].visible=false;
          scene.add(mesh,markers[i]);
        }
      });
      resize();
    },
    snapshot(){
      render();
      const image=document.createElement("canvas");
      image.width=image.height=256;
      const scale=256/Math.max(canvas.width,canvas.height);
      const w=canvas.width*scale,h=canvas.height*scale;
      image.getContext("2d")!.drawImage(canvas,(256-w)/2,(256-h)/2,w,h);
      return new Promise<Blob>((resolve,reject)=>image.toBlob(b=>b?resolve(b):reject(Error("Thumbnail")),"image/webp",.9));
    },
    reset:()=>controls.reset(),
    dispose(){
      observer.disconnect();controls.dispose();material?.dispose();relief.texture.dispose();
      decal.value?.dispose();height.value?.dispose();
      trial?.dispose();accent.dispose();point.dispose();
      parts.forEach(g=>g.dispose());env.dispose();renderer.dispose();
    }
  };
}
