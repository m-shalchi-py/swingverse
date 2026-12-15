



/* Paper surface pass: materials only. All model coordinates, rigging and game rules are retained. */
(()=>{'use strict';
const level=()=>({fast:0,balanced:1,high:2,ultra:3}[GameState.quality]??1);
const settings={size:0,frames:0,root:null,materials:0},records=new WeakMap();
const bakedCache=new WeakMap(),bakedSources=new WeakMap();
const fiber=new THREE.CanvasTexture(document.createElement('canvas')),height=new THREE.CanvasTexture(document.createElement('canvas')),rough=new THREE.CanvasTexture(document.createElement('canvas'));
for(const t of[fiber,height,rough]){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;}
fiber.encoding=THREE.sRGBEncoding;
function random(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296;};}
function makeSurface(size,kind){
 const c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d'),r=random(480173+kind*37),image=g.createImageData(size,size);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=(y*size+x)*4,cloud=Math.sin(x*.019+Math.sin(y*.032)*2)*Math.cos(y*.013+x*.006),n=(r()-.5);let value;
  if(kind===0)value=245+cloud*3.4+n*10;else if(kind===1)value=128+cloud*3+n*10;else value=239+cloud*4+n*7;
  image.data[i]=value;image.data[i+1]=value;image.data[i+2]=kind===0?value-2:value;image.data[i+3]=255;
 }
 g.putImageData(image,0,0);g.lineCap='round';
 for(let i=0;i<size*12;i++){
  const x=r()*size,y=r()*size,length=(2+r()*13)*size/512,angle=r()*Math.PI*2,dx=Math.cos(angle)*length,dy=Math.sin(angle)*length*.5;
  g.lineWidth=(.3+r()*.48)*size/512;
  g.strokeStyle=kind===0?(i%4===0?'rgba(102,87,67,.18)':'rgba(255,254,243,.62)'):kind===1?(i%2?'rgba(165,165,165,.55)':'rgba(90,90,90,.45)'):(i%2?'rgba(255,255,255,.45)':'rgba(190,190,190,.24)');
  g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+dx*.4-dy*.12,y+dy*.6+dx*.08,x+dx,y+dy);g.stroke();
 }
 // Very shallow compressed-paper lines. They are not painted cracks or fabric weave.
 for(let i=0;i<7;i++){const x=r()*size,y=r()*size,len=size*(.14+r()*.32),angle=r()*Math.PI;g.save();g.translate(x,y);g.rotate(angle);
  g.lineWidth=Math.max(.5,size/850);g.strokeStyle=kind===0?'rgba(94,79,55,.12)':kind===1?'rgba(100,100,100,.24)':'rgba(208,208,208,.25)';g.beginPath();g.moveTo(-len*.5,0);g.quadraticCurveTo(0,size*.002,len*.5,0);g.stroke();
  g.translate(0,size/650);g.strokeStyle=kind===0?'rgba(255,255,249,.66)':kind===1?'rgba(163,163,163,.32)':'rgba(253,253,253,.3)';g.stroke();g.restore();
 }
 return c;
}
function rebuild(){const size=[256,512,1024,1024][level()];if(settings.size===size)return;settings.size=size;
 for(const [i,t]of[fiber,height,rough].entries()){t.image=makeSurface(size,i);t.anisotropy=Math.min([1,4,8,16][level()],renderer.capabilities.getMaxAnisotropy());t.needsUpdate=true;}

}
function paperMap(source,hero){
 const key=source||fiber,baseImage=source?.image||fiber.image;let cache=bakedCache.get(key);
 if(!cache||cache.image!==baseImage||cache.size!==settings.size){if(cache)for(const t of Object.values(cache.maps))t.dispose();cache={image:baseImage,size:settings.size,maps:{}};bakedCache.set(key,cache);}
 const variant=hero?'hero':'solid';if(cache.maps[variant])return cache.maps[variant];
 const c=document.createElement('canvas'),sw=baseImage.width||settings.size,sh=baseImage.height||settings.size,factor=Math.min(1,settings.size/Math.max(sw,sh));c.width=Math.max(32,Math.round(sw*factor));c.height=Math.max(32,Math.round(sh*factor));const g=c.getContext('2d');
 g.fillStyle='#faf8ef';g.fillRect(0,0,c.width,c.height);g.drawImage(baseImage,0,0,c.width,c.height);
 g.globalCompositeOperation='multiply';g.globalAlpha=hero?.88:.5;const pattern=g.createPattern(fiber.image,'repeat');g.fillStyle=pattern;g.fillRect(0,0,c.width,c.height);g.globalAlpha=1;
 const t=source?source.clone():fiber.clone();t.image=c;t.needsUpdate=true;t.anisotropy=Math.min([1,4,8,16][level()],renderer.capabilities.getMaxAnisotropy());bakedSources.set(t,source);cache.maps[variant]=t;return t;
}
function thermalMaterial(m){return Object.values(ThermalMats).includes(m)||Object.values(SensorHeatMats).includes(m);}
function tune(m,hero=false,force=false){if(m?.userData?.whAtlas)return;
 if(!m||!m.isMaterial||m===HITBOX_MAT||m.visible===false||m.wireframe||m.isShaderMaterial||m.transparent||m.opacity<.99||m.blending!==THREE.NormalBlending||thermalMaterial(m))return;
 if(!(m.isMeshStandardMaterial||m.isMeshPhongMaterial||m.isMeshLambertMaterial||m.isMeshBasicMaterial))return;
 let record=records.get(m);if(record&&!force){if(hero&&!record.hero){record.hero=true;force=true;}else return;}
 if(!record){record={hero,baseMap:bakedSources.has(m.map)?bakedSources.get(m.map):m.map};records.set(m,record);settings.materials++;}
 record.hero=hero||record.hero;m.map=paperMap(record.baseMap,record.hero);
 if(m.isMeshStandardMaterial){
  // Paper dye is diffuse, not metal. Optical lenses retain their original coating.
  const lens=m.roughness<.3;
  if(!lens){m.metalness=0;m.roughness=record.hero?.96:Math.max(m.roughness,.88);m.roughnessMap=level()?rough:null;m.envMapIntensity=record.hero?.1:Math.min(m.envMapIntensity??.2,.2);m.bumpMap=level()?height:null;m.bumpScale=level()?(record.hero?.010:.0045):0;}
 }
 m.needsUpdate=true;
}
function eligible(object,m){
 if(!object.isMesh||!object.geometry?.attributes.position||object.visible===false||!m||m.visible===false||m===HITBOX_MAT)return false;
 if(/muzzle|flash|laser|beam|shockwave|crosshair|glow|blast/i.test(object.name||''))return false;
 // Untextured, light-emitting basic meshes are transient effects, not paper solids.
 if(m.isMeshBasicMaterial&&!m.map&&m.color&&Math.max(m.color.r,m.color.g,m.color.b)>.85)return false;
 return true;
}
function addUv(geo){if(geo.attributes.uv)return;const pos=geo.attributes.position,uv=new Float32Array(pos.count*2);geo.computeBoundingBox();const box=geo.boundingBox,s=new THREE.Vector3();box.getSize(s);let axis=s.x>=s.z?'x':'z';for(let i=0;i<pos.count;i++){uv[i*2]=(axis==='x'?pos.getX(i):pos.getZ(i))*.5;uv[i*2+1]=(s.y>.1?pos.getY(i):pos.getZ(i))*.5;}geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));}
function visit(root,hero=false,force=false){root?.traverse(o=>{for(const m of [o.userData.normalMat||o.material].flat()){if(!eligible(o,m))continue;addUv(o.geometry);tune(m,hero||o.isSkinnedMesh,force);}});}
const previousOrigami=makeOrigamiMat;makeOrigamiMat=function(...args){const m=previousOrigami(...args);tune(m);return m;};
const previousSoldier=createOrigamiSoldier;createOrigamiSoldier=function(...args){const model=previousSoldier(...args);visit(model.root,true);return model;};
const previousTank=createOrigamiTank;createOrigamiTank=function(...args){const model=previousTank(...args);visit(model.root);return model;};
const previousQuality=applyQualityPreset;applyQualityPreset=function(){previousQuality();rebuild();visit(scene,false,true);visit(vmScene,false,true);};
rebuild();visit(scene);visit(vmScene);for(const b of Entities.bots)visit(b.model?.root,true);
const render=renderer.render.bind(renderer);renderer.render=function(s,c){
 const changed=s===scene&&settings.root!==World.root;
 if(s===scene){settings.frames++;if(changed||settings.frames%120===0){visit(scene);visit(vmScene);}}
 const result=render(s,c);
 if(changed){settings.root=World.root;visit(scene,false,true);visit(vmScene,false,true);}
 return result;
};
window.origamiPaperSurfaceStatus=()=>{const solids=[],missing=[];function audit(root){root.traverse(o=>{if(!o.isMesh||!o.visible)return;let ancestor=o.parent;while(ancestor){if(!ancestor.visible)return;ancestor=ancestor.parent;}for(const m of[o.userData.normalMat||o.material].flat()){if(!eligible(o,m))continue;solids.push(o);if(!m.map||!o.geometry.attributes.uv)missing.push(o.name||o.geometry.type);}});}audit(scene);audit(vmScene);return{textureSize:settings.size,texturedSolids:solids.length-missing.length,missingTextureCount:missing.length,missingTextureTypes:missing.slice(0,12),materialCount:settings.materials,modelCoordinatesUnchanged:true};};
})();




