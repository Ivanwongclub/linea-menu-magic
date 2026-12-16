import { ExtrudeGeometry, Path, Shape } from "three";
import type { DisplayModel } from "./displayGeometry";

// Synthetic references only. These are not factory artwork or production SKUs.
function make(id:string) {
  const shape=new Shape();
  function hole(x:number,y:number,r:number) {
    const path=new Path();
    path.absarc(x,y,r,0,2*Math.PI,true);
    shape.holes.push(path);
  }
  if(id==="button"){
    shape.absarc(0,0,12,0,2*Math.PI,false);
    for(const x of [-2.6,2.6])for(const y of [-2.6,2.6])hole(x,y,1.28);
  }else if(id==="plate"){
    shape.moveTo(-11,-5);
    shape.lineTo(11,-5);shape.quadraticCurveTo(12,-5,12,-4);
    shape.lineTo(12,4);shape.quadraticCurveTo(12,5,11,5);
    shape.lineTo(-11,5);shape.quadraticCurveTo(-12,5,-12,4);
    shape.lineTo(-12,-4);shape.quadraticCurveTo(-12,-5,-11,-5);
    hole(-10,0,.8);hole(10,0,.8);
  }else{
    shape.moveTo(-12,0);
    shape.bezierCurveTo(-12,-5,-8,-5,-4,-3);
    shape.bezierCurveTo(1,-1,12,-9,12,-1);
    shape.bezierCurveTo(12,7,3,2,-4,3);
    shape.bezierCurveTo(-8,5,-12,5,-12,0);
    hole(-8,0,2.2);
  }
  const g=new ExtrudeGeometry(shape,{depth:1.6,bevelEnabled:false,curveSegments:48});
  g.center();
  g.setAttribute("g1ProductMm",g.attributes.position);
  g.setAttribute("g1ProductNormal",g.attributes.normal);
  return g;
}
export const examples:DisplayModel[]=["button","plate","pull"].map((id,i)=>{
  const g=make(id),faces=g.attributes.position.count/3;
  g.dispose();
  return {id,key:"example-"+id,category:["四孔鈕","長方形金屬牌","不規則拉片"][i]+" · 示範",kind:"stl",
    missing:0,layers:[faces],faces,points:[],chunks:[],parents:[]};
});
export function exampleGeometry(model:DisplayModel) {
  return examples.includes(model)?make(model.id):null;
}
