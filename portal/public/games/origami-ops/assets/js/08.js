



/* Origami material & lighting upgrade. Visual-only: no collider, damage or network rules changed. */
(()=>{'use strict';
const rank=()=>({fast:0,balanced:1,high:2,ultra:3}[GameState.quality]??1);
const state={quality:'',world:null,map:null,stage:null,contacts:null,environment:null,post:null,frame:0,lastCamera:null,textureSize:0};
const clamp=THREE.MathUtils.clamp,geoCache=new Map();
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296;};}
function canvas(size){const c=document.createElement('canvas');c.width=c.height=size;return c;}
function paperImage(size,index,relief=false){
 const c=canvas(size),g=c.getContext('2d'),random=rng(81023+index*761),image=g.createImageData(size,size);
 const tones=[[239,222,190],[226,229,222],[234,217,187],[217,229,230],[188,201,209],[248,245,234]],base=tones[index]||tones[5];
 for(let i=0;i<image.data.length;i+=4){const n=(random()-.5)*(relief?23:8);for(let k=0;k<3;k++)image.data[i+k]=relief?128+n:base[k]+n;image.data[i+3]=255;}
 g.putImageData(image,0,0);g.lineCap='round';
 for(let i=0;i<size*9;i++){
  const x=random()*size,y=random()*size,len=(1+random()*7)*size/512;
  g.strokeStyle=relief?(i%2?'#88888877':'#73737388'):(i%3?'#fff7e524':'#30271914');g.lineWidth=Math.max(.4,size/1100);
  g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+len*.55,y+.4,x+len,y+(random()-.5)*len*.4);g.stroke();
 }
 if(index===2||index===5||relief){
  for(let n=1;n<=3;n++){
   const y=size*n/4;g.strokeStyle=relief?'#77777760':'#625f4d16';g.lineWidth=1.5*size/512;g.beginPath();g.moveTo(0,y);g.lineTo(size,y+size*.045);g.stroke();
   g.strokeStyle=relief?'#90909066':'#ffffff40';g.lineWidth=size/512;g.beginPath();g.moveTo(0,y+2*size/512);g.lineTo(size,y+size*.045+2*size/512);g.stroke();
  }
 }
 if(index===2&&!relief){g.strokeStyle='#8c76591b';g.lineWidth=size/256;for(let x=10;x<size;x+=size/32){g.beginPath();g.moveTo(x,0);g.lineTo(x,size);g.stroke();}}
 if(index===3&&!relief){g.strokeStyle='#3e758d26';g.lineWidth=size/768;for(let t=0;t<size;t+=size/16){g.beginPath();g.moveTo(t,0);g.lineTo(t,size);g.moveTo(0,t);g.lineTo(size,t);g.stroke();}}
 if(!relief){g.lineWidth=Math.max(.65,size/1100);for(let cell=0;cell<4;cell++){const x=(cell%2)*size/2,y=Math.floor(cell/2)*size/2,s=size/2;g.strokeStyle='#533c241a';g.beginPath();g.moveTo(x,y);g.lineTo(x+s*.52,y+s*.47);g.lineTo(x+s,y);g.moveTo(x,y+s);g.lineTo(x+s*.52,y+s*.47);g.lineTo(x+s,y+s);g.stroke();g.strokeStyle='#fff7dd35';g.beginPath();g.moveTo(x+1,y+1);g.lineTo(x+s*.52+1,y+s*.47+1);g.lineTo(x+s+1,y+1);g.stroke();}}
 return c;
}
function refreshTextures(){
 const r=rank(),size=[128,512,1024,1024][r];if(state.textureSize===size)return;state.textureSize=size;
 Object.values(PaperTextures).forEach((t,i)=>{t.image=paperImage(size,i);t.anisotropy=Math.min([1,4,8,16][r],renderer.capabilities.getMaxAnisotropy());t.needsUpdate=true;});
 PaperRelief.image=paperImage(Math.min(512,size),2,true);PaperRelief.needsUpdate=true;
}
const roughCanvas=paperImage(256,2,true),roughCtx=roughCanvas.getContext('2d');
roughCtx.fillStyle='#e9e9e9c9';roughCtx.fillRect(0,0,256,256);
const roughnessMap=new THREE.CanvasTexture(roughCanvas);roughnessMap.wrapS=roughnessMap.wrapT=THREE.RepeatWrapping;
function tuneMaterial(m){
 if(!m?.isMeshStandardMaterial)return;
 if(!m.userData.origamiPbr){m.userData.origamiPbr={bump:m.bumpMap,rough:m.roughness,metal:m.metalness,env:m.envMapIntensity};}
 const original=m.userData.origamiPbr,r=rank(),coated=original.rough<.46;
 m.bumpMap=r?PaperRelief:null;m.bumpScale=r?(coated?.004:.007):0;
 m.roughness=coated?original.rough:clamp(original.rough,.73,.95);
 m.roughnessMap=r&&!coated?roughnessMap:null;
 m.envMapIntensity=r?(coated?.7:.28):0;
 m.userData.premiumMaterial=true;m.needsUpdate=true;
}
const oldMat=makeOrigamiMat;
makeOrigamiMat=function(color,options){const m=oldMat(color,options);tuneMaterial(m);return m;};
function tuneTree(root){
 const unique=new Set();root.traverse(o=>{for(const m of [o.userData.normalMat,o.material].flat()){if(m&&!unique.has(m)){unique.add(m);tuneMaterial(m);}}});
}
function bevelGeometry(g){
 const p=g.parameters;if(g.type!=='BoxGeometry'&&g.type!=='BoxBufferGeometry')return null;
 const w=p.width,h=p.height,d=p.depth;if(!w||!h||!d||Math.min(w,h,d)<.04||Math.max(w,h,d)>12)return null;
 const b=Math.min(Math.min(w,h,d)*.065,.04),key=[w,h,d,b].join(':');if(geoCache.has(key))return geoCache.get(key);
 const shape=new THREE.Shape();shape.moveTo(-w/2+b,-h/2+b);shape.lineTo(w/2-b,-h/2+b);shape.lineTo(w/2-b,h/2-b);shape.lineTo(-w/2+b,h/2-b);shape.closePath();
 const depth=d-2*b,geometry=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:1,steps:1,curveSegments:1});geometry.translate(0,0,-depth/2);geoCache.set(key,geometry);return geometry;
}
function bevelTree(root,budget){let done=0;root.traverse(o=>{
 if(!o.isMesh||o.isInstancedMesh||o.material===HITBOX_MAT||o.userData.visualOnly)return;
 if(o.userData.unbeveled){o.geometry=rank()>=2?o.userData.beveled:o.userData.unbeveled;return;}
 if(rank()<2||done>=budget)return;
 const g=bevelGeometry(o.geometry);if(g){o.userData.unbeveled=o.geometry;o.userData.beveled=g;o.geometry=g;done++;}
});}
function makeInstances(parent,geometry,material,items,heat='warm'){
 const batch=new THREE.InstancedMesh(geometry,material,items.length),dummy=new THREE.Object3D();
 for(let i=0;i<items.length;i++){const v=items[i];dummy.position.set(...v.p);dummy.rotation.set(...(v.r||[0,0,0]));dummy.scale.set(...v.s);dummy.updateMatrix();batch.setMatrixAt(i,dummy.matrix);}
 batch.instanceMatrix.needsUpdate=true;batch.raycast=NO_RAYCAST;batch.userData.visualOnly=true;batch.castShadow=false;batch.receiveShadow=true;registerThermal(batch,heat);parent.add(batch);return batch;
}
function heroDetails(model,kind){
 if(!model?.root)return;if(model.root.userData.premiumNode){const g=model.root.userData.premiumNode;g.visible=rank()>0;if(g.userData.secondary)g.userData.secondary.visible=g.visible;return;}
 const mat=makeOrigamiMat(0xc4b99d,{map:PaperTextures.kraft}),dark=makeOrigamiMat(0x45505a,{map:PaperTextures.darkSlate,roughness:.68,metalness:.1});
 if(model.materials)model.materials.push(mat,dark);
 const group=new THREE.Group();group.name='folded-equipment-details';group.userData.visualOnly=true;model.root.userData.premiumNode=group;
 if(kind==='soldier'){
  model.upperBody.add(group);const strips=[],pouches=[];
  for(const sign of [-1,1]){
   for(let i=0;i<4;i++)strips.push({p:[sign*.235,.13+i*.085,.215],s:[.042,.012,.025]});
   pouches.push({p:[sign*.17,.14,.22],s:[.12,.16,.08]},{p:[sign*.17,.24,.268],s:[.13,.027,.035]});
   for(let i=0;i<3;i++)strips.push({p:[sign*.1,.04+i*.027,.286],s:[.012,.006,.006]});
  }
  makeInstances(group,new THREE.BoxGeometry(1,1,1),mat,strips,'warm');makeInstances(group,new THREE.BoxGeometry(1,1,1),dark,pouches,'warm');
  const helm=new THREE.Group();model.headGroup.add(helm);group.userData.secondary=helm;const clips=[];
  for(const sign of [-1,1])for(let i=0;i<3;i++)clips.push({p:[sign*.245,.11,.04-i*.055],s:[.025,.032,.034]});
  makeInstances(helm,new THREE.BoxGeometry(1,1,1),dark,clips,'hot');
 }else{
  model.root.add(group);const treads=[],vents=[];
  for(const sign of [-1,1])for(let z=-2.55;z<=2.6;z+=.34)treads.push({p:[sign*2.385,.52,z],s:[.035,.67,.105]});
  for(let i=0;i<10;i++)vents.push({p:[-.75+i*.16,1.81,-1.94],s:[.065,.028,.7]});
  makeInstances(group,new THREE.BoxGeometry(1,1,1),dark,treads,'hot');makeInstances(group,new THREE.BoxGeometry(1,1,1),mat,vents,'warm');
  const turret=new THREE.Group();model.turretGroup.add(turret);group.userData.secondary=turret;
  const plates=[];for(const sign of [-1,1])for(let i=0;i<5;i++)plates.push({p:[sign*1.25,-.02,-.85+i*.38],s:[.13,.27,.22],r:[0,0,sign*.15]});
  makeInstances(turret,new THREE.BoxGeometry(1,1,1),dark,plates,'warm');
 }
 group.visible=rank()>0;if(group.userData.secondary)group.userData.secondary.visible=group.visible;
 bevelTree(model.root,kind==='soldier'?12:22);
}
const oldSoldier=createOrigamiSoldier,oldTank=createOrigamiTank;
createOrigamiSoldier=function(...args){const m=oldSoldier(...args);heroDetails(m,'soldier');return m;};
createOrigamiTank=function(...args){const m=oldTank(...args);heroDetails(m,'tank');return m;};
function environment(){
 if(!rank()){scene.environment=null;return;}
 if(state.environment&&state.map===GameState.mapId){scene.environment=state.environment.texture;return;}
 if(state.environment){state.environment.dispose();state.environment=null;}
 const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d'),def=MAPS[GameState.mapId];
 const grad=g.createLinearGradient(0,0,0,256);grad.addColorStop(0,'#9cbdd2');grad.addColorStop(.45,'#d9e3e0');grad.addColorStop(.52,'#f2dfbf');grad.addColorStop(.65,'#c4b495');grad.addColorStop(1,'#56676e');g.fillStyle=grad;g.fillRect(0,0,512,256);
 const sun=g.createRadialGradient(372,72,2,372,72,42);sun.addColorStop(0,'#fff9e9');sun.addColorStop(.2,'#fff1ce');sun.addColorStop(1,'#f8e9c900');g.fillStyle=sun;g.fillRect(320,20,110,110);
 if(def.indoor){g.fillStyle='#607d8b55';g.fillRect(0,0,512,256);}
 const texture=new THREE.CanvasTexture(c);texture.encoding=THREE.sRGBEncoding;texture.mapping=THREE.EquirectangularReflectionMapping;
 const generator=new THREE.PMREMGenerator(renderer);generator.compileEquirectangularShader();state.environment=generator.fromEquirectangular(texture);texture.dispose();generator.dispose();state.map=GameState.mapId;scene.environment=state.environment.texture;
}
const contactCanvas=canvas(128),cg=contactCanvas.getContext('2d'),gradient=cg.createRadialGradient(64,64,12,64,64,64);gradient.addColorStop(0,'#17252a88');gradient.addColorStop(.45,'#17252a36');gradient.addColorStop(1,'#17252a00');cg.fillStyle=gradient;cg.fillRect(0,0,128,128);const contactMap=new THREE.CanvasTexture(contactCanvas);
const labelCanvas=canvas(256),lg=labelCanvas.getContext('2d');lg.fillStyle='#e5d4ae';lg.fillRect(0,0,256,256);lg.fillStyle='#455754';lg.fillRect(15,15,226,4);lg.font='bold 34px monospace';lg.fillText('FOLD / 26',17,76);lg.font='18px monospace';lg.fillText('PAPER COMPOSITE',17,112);for(let x=19;x<220;x+=7){lg.fillRect(x,155,x%3+2,48);}lg.fillRect(15,223,226,4);const labelMap=new THREE.CanvasTexture(labelCanvas);labelMap.encoding=THREE.sRGBEncoding;
function worldDetails(){
 if(state.stage){disposeTree(state.stage);state.stage=null;pruneThermalRegistry();}
 const group=new THREE.Group();group.name='premium-world-detail';scene.add(group);state.stage=group;
 const edges=[],labels=[],shadows=[];let count=0;
 for(const b of World.colliders){
  const m=b.mesh;if(!m||m.userData.paperCover!==undefined||m.userData.barrelRef||m.userData.oilId!==undefined||m.userData.noPaperDestruction)continue;
  const w=b.maxX-b.minX,h=b.maxY-b.minY,d=b.maxZ-b.minZ;
  if(w<.55||d<.55||w>5||d>5||h<.6||h>3.1||b.minY>.5||count++>26)continue;
  const x=(b.minX+b.maxX)/2,z=(b.minZ+b.maxZ)/2,y=b.minY;
  for(const sign of [-1,1]){edges.push({p:[x+sign*w*.39,y+h*.5,z+d*.5+.012],s:[w*.025,h,.024]});edges.push({p:[x,y+h-.025,z+sign*d*.4],s:[w,.026,.035]});}
  labels.push({p:[x,y+h*.56,z+d*.5+.03],s:[Math.min(w*.43,.6),Math.min(h*.4,.38),1]});
  shadows.push({p:[x,y+.015,z],s:[w*1.45,d*1.45,1],r:[-Math.PI/2,0,0]});
 }
 if(edges.length)makeInstances(group,new THREE.BoxGeometry(1,1,1),makeOrigamiMat(0xd5c5a1,{map:PaperTextures.white}),edges,'cold');
 if(labels.length)makeInstances(group,new THREE.PlaneGeometry(1,1),new THREE.MeshStandardMaterial({map:labelMap,color:0xffffff,roughness:.92,side:THREE.DoubleSide}),labels,'cold');
 if(shadows.length){const m=new THREE.MeshBasicMaterial({map:contactMap,transparent:true,opacity:.44,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});const mesh=makeInstances(group,new THREE.PlaneGeometry(1,1),m,shadows,'cold');state.contacts=mesh;}
 group.visible=rank()>0;
}
function refreshLighting(){
 if(GameState.thermal)return;
 const def=MAPS[GameState.mapId],r=rank();sunLight.color.setHex(def.sun);sunLight.intensity=def.light;hemiLight.intensity=def.hemi*.92;
 sunLight.shadow.camera.left=-(World.bounds+6);sunLight.shadow.camera.right=World.bounds+6;sunLight.shadow.camera.top=World.bounds+6;sunLight.shadow.camera.bottom=-(World.bounds+6);sunLight.shadow.camera.updateProjectionMatrix();
 sunLight.shadow.normalBias=.026;sunLight.shadow.bias=-.00013;sunLight.shadow.radius=r>=2?2.5:1.7;
 renderer.toneMappingExposure=1.04;rimLight.intensity=.36;
}
function ensureWorld(){
 if(state.world!==World.root||state.map!==GameState.mapId){state.world=World.root;worldDetails();environment();refreshLighting();tuneTree(World.root);bevelTree(World.root,24);}
}
// Single screen-space contact pass at High/Ultra; deliberately bypassed on thermal and weak GPUs.
function buildPost(){
 const supported=renderer.capabilities.isWebGL2||!!renderer.extensions.get('WEBGL_depth_texture');if(!supported)return null;
 const target=new THREE.WebGLRenderTarget(8,8,{minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:true,stencilBuffer:false});target.texture.encoding=THREE.sRGBEncoding;target.depthTexture=new THREE.DepthTexture(8,8);target.depthTexture.type=THREE.UnsignedShortType;
 const uniforms={image:{value:target.texture},depth:{value:target.depthTexture},inverseProjection:{value:new THREE.Matrix4()},resolution:{value:new THREE.Vector2(8,8)},strength:{value:.3},sampleCount:{value:8}};
 const material=new THREE.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,toneMapped:false,extensions:{derivatives:true},vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`
 varying vec2 vUv;uniform sampler2D image;uniform sampler2D depth;uniform mat4 inverseProjection;uniform vec2 resolution;uniform float strength;uniform int sampleCount;
 vec3 viewPosition(vec2 uv,float d){vec4 p=inverseProjection*vec4(uv*2.-1.,d*2.-1.,1.);return p.xyz/p.w;}
 float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
 void main(){vec3 col=texture2D(image,vUv).rgb;float d=texture2D(depth,vUv).x;vec2 texel=1./resolution;
 vec3 n=texture2D(image,vUv+vec2(0.,texel.y)).rgb,s=texture2D(image,vUv-vec2(0.,texel.y)).rgb,e=texture2D(image,vUv+vec2(texel.x,0.)).rgb,w=texture2D(image,vUv-vec2(texel.x,0.)).rgb;
 float contrast=max(max(luma(n),luma(s)),max(luma(e),luma(w)))-min(min(luma(n),luma(s)),min(luma(e),luma(w)));col=mix(col,(n+s+e+w)*.25,clamp(contrast-.12,0.,.16));
 if(d<.9999){vec3 p=viewPosition(vUv,d);vec3 normal=normalize(cross(dFdx(p),dFdy(p)));if(normal.z<0.)normal=-normal;float ao=0.;float radius=clamp(.54*resolution.y/max(1.,-p.z),2.,24.);float random=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
 for(int i=0;i<12;i++){if(i>=sampleCount)break;float a=(float(i)+random)*2.399963;vec2 uv=clamp(vUv+vec2(cos(a),sin(a))*texel*radius*(.4+.6*float(i+1)/float(sampleCount)),texel,1.-texel);float sd=texture2D(depth,uv).x;if(sd<.9999){vec3 diff=viewPosition(uv,sd)-p;float distance=length(diff);ao+=max(0.,dot(normal,diff/max(.001,distance))-.16)*(1.-smoothstep(.12,.9,distance));}}
 col*=1.-strength*clamp(ao/float(sampleCount)*2.,0.,.55);}
 vec3 glow=max((n+s+e+w)*.25-vec3(.94),vec3(0.));col+=glow*.13;gl_FragColor=vec4(col,1.);}`});
 const postScene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),material));return{target,uniforms,scene:postScene,camera,width:0,height:0};
}
const oldQuality=applyQualityPreset;
applyQualityPreset=function(){
 oldQuality();refreshTextures();environment();refreshLighting();tuneTree(scene);tuneTree(vmScene);bevelTree(World.root,24);bevelTree(Viewmodels.root,26);
 for(const b of Entities.bots){heroDetails(b.model,'soldier');bevelTree(b.model.root,12);}
 for(const t of Entities.tanks){heroDetails(t.model,'tank');bevelTree(t.model.root,22);}
 if(state.stage)state.stage.visible=rank()>0;state.quality=GameState.quality;updateQualityNote();
};
function updateQualityNote(){document.querySelectorAll('[data-graphics-note]').forEach(el=>el.textContent=({fast:'سبک: بدون سایه و افکت صفحه؛ تکسچر کم‌حجم و جزئیات پایه.',balanced:'متعادل: متریال کاغذ، بازتاب محیط و سایه‌های نرم؛ بدون پردازش سنگین صفحه.',high:'بالا: تکسچر ۱۰۲۴، لبه‌های سه‌بعدی و سایهٔ تماسی صفحه در GPU سازگار.',ultra:'فوق‌بالا: سایهٔ ۴۰۹۶، نمونه‌های بیشتر سایهٔ تماسی و جزئیات کامل. برای GPU قوی.'})[GameState.quality]);}
for(const id of ['quality-select','pause-quality']){const select=document.getElementById(id);if(!select)continue;select.innerHTML='<option value="fast">سبک • سیستم ضعیف</option><option value="balanced">متعادل • پیشنهادی</option><option value="high">بالا • GPU مجزا</option><option value="ultra">فوق‌بالا • GPU قوی</option>';select.value=GameState.quality;const note=document.createElement('p');note.dataset.graphicsNote='';note.style.cssText='font-size:11px;line-height:1.9;color:#aac9cf;margin:8px 0;max-width:550px';select.parentElement.after(note);}
const realRender=renderer.render.bind(renderer),size=new THREE.Vector2();
renderer.render=function(renderScene,camera){
 if(renderScene===scene){
  ensureWorld();state.lastCamera=camera;state.frame++;
  if(state.frame%10===0){for(const b of Entities.bots){const node=b.model?.root.userData.premiumNode;if(node){node.visible=rank()>0&&b.pos.distanceTo(camera.position)<[0,50,80,110][rank()];if(node.userData.secondary)node.userData.secondary.visible=node.visible;}}for(const t of Entities.tanks){const node=t.model?.root.userData.premiumNode;if(node){node.visible=rank()>0;if(node.userData.secondary)node.userData.secondary.visible=node.visible;}}}
  if(state.contacts)state.contacts.visible=!GameState.thermal;
  if(rank()>=2&&!GameState.thermal&&!renderer.getRenderTarget()){
   if(!state.post)state.post=buildPost();
   if(state.post){const p=state.post;renderer.getDrawingBufferSize(size);const scale=rank()===2?.9:1,w=Math.max(2,Math.round(size.x*scale)),h=Math.max(2,Math.round(size.y*scale));if(w!==p.width||h!==p.height){p.width=w;p.height=h;p.target.setSize(w,h);p.uniforms.resolution.value.set(w,h);}p.uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);p.uniforms.strength.value=rank()===3?.4:.28;p.uniforms.sampleCount.value=rank()===3?12:8;
    renderer.setRenderTarget(p.target);renderer.clear();realRender(renderScene,camera);renderer.setRenderTarget(null);realRender(p.scene,p.camera);return;
   }
  }
 }
 return realRender(renderScene,camera);
};
// PMREM and post-process textures contain GPU-only data. Re-uploading their
// width/height placeholders is invalid after context loss; regenerate them.
window.__origamiRestoreGraphicsResources=()=>{
 if(state.environment){state.environment.dispose();state.environment=null;}
 scene.environment=null;
 if(state.post){state.post.target.dispose();state.post.scene.traverse(o=>{o.geometry?.dispose();if(o.material)o.material.dispose();});state.post=null;}
 environment();
};
window.origamiGraphicsStatus=()=>({quality:GameState.quality,textureSize:state.textureSize,environment:!!scene.environment,post:!!state.post,postActive:rank()>=2&&!GameState.thermal&&!!state.post,shadowSize:sunLight.shadow.mapSize.width,extraWorldInstances:state.stage?.children.reduce((n,m)=>n+(m.count||0),0)||0,webgl2:renderer.capabilities.isWebGL2});
try{refreshTextures();ensureWorld();tuneTree(scene);tuneTree(vmScene);applyQualityPreset();for(const b of Entities.bots)heroDetails(b.model,'soldier');for(const t of Entities.tanks)heroDetails(t.model,'tank');}
catch(error){console.warn('Enhanced graphics unavailable; using the base renderer.',error);renderer.render=realRender;}
})();




