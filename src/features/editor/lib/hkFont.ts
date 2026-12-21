import opentype from "three/examples/jsm/libs/opentype.module.js";
import {FontLoader} from "three/examples/jsm/loaders/FontLoader.js";

// Noto CJK HK, unmodified OFL face from notofonts/noto-cjk, Sans/OTF/TraditionalChineseHK.
// Decode only requested glyphs. CFF exterior contours wind opposite to Three's
// ShapePath convention. Reverse each contour, swapping cubic handles as well.
type Command={type:string;x:number;y:number;x1:number;y1:number;x2:number;y2:number};
function outline(commands:Command[]){
  const path:string[]=[];
  let contour:Command[]=[];
  function close(){
    if(!contour.length)return;
    const last=contour[contour.length-1];
    path.push("m",String(last.x),String(last.y+80));
    for(let i=contour.length-1;i>0;i--){
      const c=contour[i],p=contour[i-1];
      path.push(c.type==="C"?"b":"l",String(p.x),String(p.y+80));
      if(c.type==="C")path.push(String(c.x2),String(c.y2+80),String(c.x1),String(c.y1+80));
    }
    contour=[];
  }
  for(const c of commands){
    if(c.type==="M"||c.type==="Z")close();
    if(c.type!=="Z")contour.push(c);
  }
  close();
  return path.join(" ");
}

export function parseHK(bytes:ArrayBuffer){
  const source=opentype.parse(bytes,{lowMemory:true});
  const glyphs=new Proxy<Record<string,{ha:number;o:string}>>(Object.create(null),{
    get(cache,char){
      if(typeof char!=="string"||Array.from(char).length!==1)return;
      if(cache[char])return cache[char];
      const glyph=source.charToGlyph(char);
      if(!glyph.index)return;
      // Match Latin capitals to the CJK design height in mixed strings.
      // Retain native advances and contours for the ideographs.
      const latin=/[a-zA-Z0-9]/.test(char);
      const scale=latin?920/733:1;
      const commands:Command[]=glyph.path.commands;
      const path=latin?commands.map(c=>({...c,x:c.x*scale,y:c.y*scale-80,
        x1:c.x1*scale,y1:c.y1*scale-80,x2:c.x2*scale,y2:c.y2*scale-80})):commands;
      return cache[char]={ha:glyph.advanceWidth*scale,o:outline(path)};
    }
  });
  return new FontLoader().parse({familyName:"Noto Sans CJK HK",glyphs,resolution:1000,
    capHeight:920,boundingBox:{yMin:-200,yMax:1000},underlineThickness:50});
}
