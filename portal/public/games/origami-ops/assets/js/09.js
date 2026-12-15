



/* Sculpted folded-paper silhouettes: visual meshes only. */
(()=>{'use strict';
const C=THREE.Color;
function foldedBox(w,h,d,fold=.05,seed=1){
 const corners=[[-w/2,-h/2,-d/2],[w/2,-h/2,-d/2],[w/2,h/2,-d/2],[-w/2,h/2,-d/2],[-w/2,-h/2,d/2],[w/2,-h/2,d/2],[w/2,h/2,d/2],[-w/2,h/2,d/2]],faces=[[4,5,6,7],[1,0,3,2],[0,4,7,3],[5,1,2,6],[7,6,2,3],[0,1,5,4]],pos=[],uv=[],color=[];
 faces.forEach((f,k)=>{const center=new THREE.Vector3();f.forEach(i=>center.add(new THREE.Vector3(...corners[i])));center.multiplyScalar(.25);const normal=new THREE.Vector3().crossVectors(new THREE.Vector3(...corners[f[1]]).sub(new THREE.Vector3(...corners[f[0]])),new THREE.Vector3(...corners[f[2]]).sub(new THREE.Vector3(...corners[f[0]]))).normalize();center.addScaledVector(normal,fold);const uvs=[[0,0],[1,0],[1,1],[0,1]];
 for(let j=0;j<4;j++){const shade=.87+.13*((j+k+seed)%4)/3;pos.push(...corners[f[j]],...corners[f[(j+1)%4]],...center.toArray());uv.push(...uvs[j],...uvs[(j+1)%4],.46,.54);for(let t=0;t<3;t++)color.push(shade,shade,shade);}});
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));g.computeVertexNormals();return g;
}
function armor(mat,w,h,d,x,y,z,rx=0,ry=0,rz=0,fold=.025){const m=new THREE.Mesh(foldedBox(w,h,d,fold),mat);m.position.set(x,y,z);m.rotation.set(rx,ry,rz);m.castShadow=true;m.receiveShadow=true;m.userData.sculptedPaper=true;return m;}
function paper(color,dark=false){const m=makeOrigamiMat(color,{map:dark?PaperTextures.darkSlate:PaperTextures.white,flatShading:true,roughness:.86,metalness:0});m.vertexColors=true;m.side=THREE.DoubleSide;m.bumpScale=.0035;return m;}
function attach(parent,m,heat='warm'){m.userData.hitPart='body';registerThermal(m,heat);parent.add(m);return m;}
function batchVisuals(root){
 const nodes=[];root.traverse(o=>{if(o.isGroup)nodes.push(o);});
 for(const node of nodes){const byMat=new Map();for(const m of [...node.children]){if(!m.isMesh||!m.userData.sculptedPaper||!m.visible)continue;const key=m.userData.normalMat||m.material;const a=byMat.get(key)||[];a.push(m);byMat.set(key,a);}
 for(const [material,meshes]of byMat){if(meshes.length<2)continue;const out={position:[],normal:[],uv:[],color:[]};for(const mesh of meshes){mesh.updateMatrix();const g=mesh.geometry.clone().applyMatrix4(mesh.matrix);for(const name of Object.keys(out)){const a=g.getAttribute(name);if(a)out[name].push(...a.array);}g.dispose();node.remove(mesh);mesh.geometry.dispose();}
 const g=new THREE.BufferGeometry();for(const [name,array]of Object.entries(out))if(array.length)g.setAttribute(name,new THREE.Float32BufferAttribute(array,name==='uv'?2:3));const mesh=new THREE.Mesh(g,material);mesh.castShadow=true;mesh.receiveShadow=true;mesh.userData.hitPart=meshes[0].userData.hitPart||'body';registerThermal(mesh,meshes[0].userData.thermalHeat||'warm');node.add(mesh);
 }}
}
// A sheet is a polygon folded along explicit ridges, not an inflated cuboid.
function sheet(points,faces,mat,crease=true){
 const pos=[],uv=[],colors=[];faces.forEach((face,index)=>{const tone=[1,.94,.83,.98,.9,1][index%6];for(const id of face){const p=points[id];pos.push(...p);uv.push(p[0]*1.7+.5,p[1]*1.4+.5);colors.push(tone,tone,tone);}});
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();const m=new THREE.Mesh(g,mat);m.userData.sculptedPaper=true;m.castShadow=true;m.receiveShadow=true;
 if(crease){const edges=new THREE.EdgesGeometry(g,25),line=new THREE.LineSegments(edges,new THREE.LineBasicMaterial({color:0x263c3a,transparent:true,opacity:.21}));line.raycast=NO_RAYCAST;line.userData.foldInk=true;line.visible=false;m.add(line);}
 return m;
}
function kite(parent,mat,w,h,ridge,x,y,z,rotation=[0,0,0],heat='hot'){
 const m=sheet([[0,h*.55,0],[-w*.5,h*.11,0],[-w*.31,-h*.25,0],[0,-h*.55,0],[w*.31,-h*.25,0],[w*.5,h*.11,0],[0,h*.04,ridge]],[[0,1,6],[1,2,6],[2,3,6],[3,4,6],[4,5,6],[5,0,6]],mat,false);m.position.set(x,y,z);m.rotation.set(rotation[0]||0,rotation[1]||0,rotation[2]||0);attach(parent,m,heat);return m;
}
function limb(parent,mat,w,len,depth,x,y,z,rotation=[0,0,0],heat='warm'){
 // Diamond cross section with offset elbow ridge and taper; crisp paper seams.
 const vertices=[];for(const [yy,sx,sz]of [[len*.5,.78,.78],[len*.16,1,1],[-len*.5,.66,.66]]){vertices.push([-w*.5*sx,yy,0],[0,yy,depth*.58*sz],[w*.5*sx,yy,0],[0,yy,-depth*.45*sz]);}
 const faces=[];for(let ring=0;ring<2;ring++)for(let k=0;k<4;k++){const a=ring*4+k,b=ring*4+(k+1)%4,c=(ring+1)*4+k,d=(ring+1)*4+(k+1)%4;faces.push([a,b,c],[b,d,c]);}faces.push([0,2,1],[0,3,2],[8,9,10],[8,10,11]);
 const m=sheet(vertices,faces,mat,false);m.position.set(x,y,z);m.rotation.set(rotation[0]||0,rotation[1]||0,rotation[2]||0);attach(parent,m,heat);return m;
}
function triangle(parent,mat,points,heat='hot'){const m=sheet(points,[[0,1,3],[1,2,3],[2,0,3]],mat,false);attach(parent,m,heat);return m;}
// All large forms are closed, continuous skinned lofts. Rest-space landmarks are
// derived from the existing animation rig rather than guessed in unrelated spaces.
function soldier(model,team,appearanceKey=null){
 if(!model?.root||model.root.userData.resculpted)return;model.root.userData.resculpted=true;
 const keep=new Set([model.hitHead,model.hitBody,model.marker,model.muzzleFlash]);
 model.bodyGroup.traverse(o=>{if((o.isMesh||o.isLineSegments||o.isSprite)&&!keep.has(o))o.visible=false;});
 const ally=team==='ally',third=team==='third',pal=model.root.userData.uniformPalette;
 let faceHash=2166136261;const faceKey=String(appearanceKey??(team+':'+(soldier.serial=(soldier.serial||0)+1)));for(let i=0;i<faceKey.length;i++)faceHash=Math.imul(faceHash^faceKey.charCodeAt(i),16777619)>>>0;
 const appearance=faceHash%5,jaw=.96+appearance*.02,cheek=.97+appearance*.015;
 const palette={coat:pal?pal.primary:ally?0x447f84:third?0xc38b3a:0x9f5946,light:pal?pal.accent:ally?0x8bb7ab:third?0xe2bc76:0xe1a47d,pants:pal?pal.secondary:ally?0x45675c:0x725346,dark:0x293e3d,skin:[0xc6a77d,0xc2a580,0xc9ad86,0xbfa280,0xcbb08a][appearance],ivory:0xe3d0a1,sole:0x253735};
 model.headGroup.position.y=.82;
 model.gunGroup.scale.setScalar(.86);model.gunGroup.position.set(-.02,0,-.10);
 const bones=[model.root,model.bodyGroup,model.upperBody,model.headGroup,model.leftLeg,model.leftKnee,model.rightLeg,model.rightKnee,model.weaponPivot,model.leftArm,model.gunGroup];
 model.root.updateWorldMatrix(true,true);const rootInv=new THREE.Matrix4().copy(model.root.matrixWorld).invert();
 const point=(node,x,y,z)=>new THREE.Vector3(x,y,z).applyMatrix4(node.matrixWorld).applyMatrix4(rootInv);
 const bi=node=>bones.indexOf(node),weights=(node,other=null,t=0)=>other?[[bi(node),1-t],[bi(other),t]]:[[bi(node),1]];
 const rings=(node,y,rx,rz,z,color,other=null,t=0)=>({p:point(node,0,y,z),rx:rx*(node===model.headGroup?1.04:1.12),rz:rz*(node===model.headGroup?1.03:1.08),color,weights:weights(node,other,t),axis:new THREE.Vector3(0,1,0)});
 const body={p:[],n:[],uv:[],c:[],idx:[],w:[]},head={p:[],n:[],uv:[],c:[],idx:[],w:[]};
 const shadeCache=new Map();function rgb(color){if(!shadeCache.has(color))shadeCache.set(color,new THREE.Color(color).convertSRGBToLinear());return shadeCache.get(color);}
 function emit(out,v,faceShade=1){out.p.push(...v.p.toArray());out.uv.push(v.u,v.v);const color=rgb(v.color);out.c.push(color.r*faceShade,color.g*faceShade,color.b*faceShade);const ws=v.weights;out.idx.push(ws[0][0],ws[1]?.[0]||0,0,0);out.w.push(ws[0][1],ws[1]?.[1]||0,0,0);}
 function tri(out,a,b,c,f=1){
  const ab=new THREE.Vector3().subVectors(b.p,a.p),ac=new THREE.Vector3().subVectors(c.p,a.p);
  if(ab.cross(ac).lengthSq()<1e-15)return;
  emit(out,a,f);emit(out,b,f);emit(out,c,f);
 }
 function loft(out,path,cap=true){
  const count=8,loop=[];for(let r=0;r<path.length;r++){const ring=path[r];let ex=new THREE.Vector3(1,0,0),ez=new THREE.Vector3(0,0,1);
   if(ring.tangent){const tangent=ring.tangent.clone().normalize();ex.crossVectors(new THREE.Vector3(0,0,1),tangent).normalize();if(ex.lengthSq()<.2)ex.set(1,0,0);ez.crossVectors(tangent,ex).normalize();}
   const row=[];for(let k=0;k<count;k++){const section=[[1,.28],[.58,1],[-.58,1],[-1,.28],[-1,-.4],[-.6,-1],[.6,-1],[1,-.4]],px=section[k][0]*ring.rx,pz=section[k][1]*ring.rz;const lifted=ring.p.clone().addScaledVector(ex,px).addScaledVector(ez,pz);lifted.y+=(ring.skew||0)*px/ring.rx;row.push({p:lifted,color:ring.color,weights:ring.weights,u:k/count,v:r/(path.length-1)});}loop.push(row);
  }
  for(let r=0;r<loop.length-1;r++)for(let k=0;k<count;k++){const j=(k+1)%count,a=loop[r][k],b=loop[r+1][k],c=loop[r+1][j],d=loop[r][j];const f=k%2?.98:1;tri(out,a,b,c,f);tri(out,a,c,d,f);}
  if(cap){for(const [r,flip]of [[0,true],[loop.length-1,false]]){
   if(!flip&&path.capFold){const ring=path[r],center={p:ring.p.clone().add(new THREE.Vector3(0,path.capFold,0)),color:ring.color,weights:ring.weights,u:.5,v:.5};for(let k=0;k<count;k++)tri(out,center,loop[r][k],loop[r][(k+1)%count]);}
   else for(let k=1;k<count-1;k++){if(flip)tri(out,loop[r][0],loop[r][k+1],loop[r][k]);else tri(out,loop[r][0],loop[r][k],loop[r][k+1]);}
  }}
  path.supportLoops=loop;return loop;
 }
 function foldedRelief(out,path,row,sector,color,depth=.015){
  const loop=path.supportLoops,k=(sector+8)%8,j=(k+1)%8,a=loop[row][k],b=loop[row+1][k],c=loop[row+1][j],d=loop[row][j],center=a.p.clone().add(b.p).add(c.p).add(d.p).multiplyScalar(.25);
  const supportCenter=path[row].p.clone().add(path[row+1].p).multiplyScalar(.5),normal=new THREE.Vector3().crossVectors(b.p.clone().sub(a.p),d.p.clone().sub(a.p)).normalize();if(normal.dot(center.clone().sub(supportCenter))<0)normal.negate();center.addScaledVector(normal,depth);
  const weightMap=new Map();for(const v of[a,b,c,d])for(const [i,w]of v.weights)weightMap.set(i,(weightMap.get(i)||0)+w*.25);const ws=[...weightMap].sort((a,b)=>b[1]-a[1]).slice(0,2),sum=ws.reduce((s,v)=>s+v[1],0);ws.forEach(v=>v[1]/=sum);
  const tip={p:center,color,weights:ws,u:(a.u+c.u)*.5,v:(a.v+c.v)*.5},colored=v=>({...v,color});
  tri(out,colored(a),colored(b),tip,1);tri(out,colored(b),colored(c),tip,.97);tri(out,colored(c),colored(d),tip,.93);tri(out,colored(d),colored(a),tip,.99);
 }
 // Folded-over sheets are stitched to the exact support edge. The return edge
 // closes back onto the underlying skin: no independent floating armor plates.
 function foldedFlap(out,path,row,sector,color,depth=.024,rootFirst=false){
  const l=path.supportLoops,k=(sector+8)%8,j=(k+1)%8;
  const a=l[row][k],b=l[row+1][k],c=l[row+1][j],d=l[row][j];
  const rootA=rootFirst?a:b,rootB=rootFirst?d:c,edgeA=rootFirst?b:a,edgeB=rootFirst?c:d;
  const centroid=a.p.clone().add(b.p).add(c.p).add(d.p).multiplyScalar(.25),spine=path[row].p.clone().add(path[row+1].p).multiplyScalar(.5);
  const normal=new THREE.Vector3().crossVectors(b.p.clone().sub(a.p),d.p.clone().sub(a.p)).normalize();if(normal.dot(centroid.clone().sub(spine))<0)normal.negate();
  const tailA={...edgeA,p:edgeA.p.clone().addScaledVector(normal,depth),color},tailB={...edgeB,p:edgeB.p.clone().addScaledVector(normal,depth),color};
  const direction=edgeA.p.clone().add(edgeB.p).sub(rootA.p).sub(rootB.p).normalize();
  const tip={...tailA,p:tailA.p.clone().lerp(tailB.p,.5).addScaledVector(normal,depth*.32).addScaledVector(direction,.023),color};
  tri(out,{...rootA,color},{...rootB,color},tip,1);tri(out,{...rootB,color},tailB,tip,.95);tri(out,tailA,{...rootA,color},tip,.91);tri(out,tip,tailB,tailA,.98);
  // Narrow reverse-paper fold returns, not a thick solid border.
  for(const [u,v,U,V]of [[edgeA,edgeB,tailA,tailB],[rootA,edgeA,rootA,tailA],[edgeB,rootB,tailB,rootB]]){tri(out,{...u,color:palette.ivory},{...v,color:palette.ivory},{...V,color:palette.ivory});tri(out,{...u,color:palette.ivory},{...V,color:palette.ivory},{...U,color:palette.ivory});}
 }
 // One torso-to-neck envelope. The final neck ring is exactly the head's first ring.
 const torsoPath=[rings(model.upperBody,-.07,.168,.118,0,palette.pants),rings(model.upperBody,.035,.188,.134,0,palette.coat),rings(model.upperBody,.21,.205,.153,0,palette.coat),rings(model.upperBody,.43,.247,.162,0,palette.coat),rings(model.upperBody,.585,.244,.134,-.005,palette.coat),rings(model.upperBody,.645,.142,.104,-.005,palette.light),rings(model.upperBody,.66,.076,.069,0,palette.pants,model.headGroup,.25),rings(model.headGroup,-.135,.075,.07,0,palette.pants)];
 loft(body,torsoPath);
 for(const sector of [0,1,2,3])foldedFlap(body,torsoPath,0,sector,sector===0||sector===3?palette.light:palette.coat,.027,false);
 for(const sector of [0,3]){foldedRelief(body,torsoPath,2,sector,palette.coat,.018);foldedRelief(body,torsoPath,3,sector,palette.light,.012);}
 loft(body,[rings(model.bodyGroup,.69,.19,.13,0,palette.pants),rings(model.bodyGroup,.8,.196,.14,0,palette.pants),rings(model.bodyGroup,.88,.174,.13,0,palette.pants)]);
 // Closed backpack volume is seated against the jacket, following the same torso bone.
 loft(body,[rings(model.upperBody,.16,.115,.075,-.18,palette.pants),rings(model.upperBody,.3,.152,.087,-.193,palette.coat),rings(model.upperBody,.47,.15,.085,-.19,palette.coat),rings(model.upperBody,.55,.13,.07,-.18,palette.light),rings(model.upperBody,.57,.105,.055,-.17,palette.coat)]);
 const facePath=[rings(model.headGroup,-.135,.075,.07,0,palette.pants),rings(model.headGroup,-.08,.097*jaw,.095,.014,palette.skin),rings(model.headGroup,.015,.111*cheek,.105,.012,palette.skin),rings(model.headGroup,.095,.108,.106,.002,palette.skin),rings(model.headGroup,.14,.085,.085,-.012,palette.skin)];loft(head,facePath);
 // Helmet shell has a connected doubled rim, faceted crown, and no detached ear fins.
 const hat=[rings(model.headGroup,.045,.166,.177,.025,palette.ivory),rings(model.headGroup,.057,.169,.18,.025,palette.coat),rings(model.headGroup,.079,.143,.134,-.008,palette.coat),rings(model.headGroup,.174,.119,.109,-.018,palette.coat)];hat[3].skew=.016+appearance*.002;hat.capFold=.036;loft(head,hat);
 for(const sector of [0,2])foldedRelief(head,hat,2,sector,sector===1?palette.light:palette.coat,.009);

 // Shared knee ring: there is no separately placed kneecap or disconnected ankle.
 for(const side of [-1,1]){const hip=side<0?model.leftLeg:model.rightLeg,knee=side<0?model.leftKnee:model.rightKnee;
  const legPath=[rings(hip,.07,.102,.101,0,palette.pants,model.bodyGroup,.22),rings(hip,-.1,.111,.106,.005,palette.coat),rings(hip,-.245,.092,.09,0,palette.coat),rings(knee,0,.085,.087,.008,palette.pants,hip,.35),rings(knee,-.07,.085,.092,.013,palette.coat),rings(knee,-.225,.069,.076,.007,palette.coat),rings(knee,-.315,.066,.065,.014,palette.dark),rings(knee,-.342,.087,.132,.06,palette.dark),rings(knee,-.383,.09,.141,.061,palette.dark),rings(knee,-.39,.09,.141,.061,palette.sole)];loft(body,legPath);
  for(const sector of [0,3])foldedFlap(body,legPath,0,sector,sector===0||sector===3?palette.light:palette.coat,.021,true);
  for(const sector of [1,2]){foldedRelief(body,legPath,1,sector,sector===1||sector===2?palette.coat:palette.light,.015);foldedRelief(body,legPath,3,sector,sector===1||sector===2?palette.dark:palette.coat,.014);}
  for(const sector of [1,2])foldedRelief(body,legPath,4,sector,palette.light,.012);
 }
 // Arms use shoulder, elbow and gun-grip landmarks in one coordinate system.
 // Support wrist is weighted to the weapon, so it cannot drift away during aiming.
 for(const side of [-1,1]){
  const right=side>0,control=right?model.weaponPivot:model.leftArm;
  const defs=[{node:model.upperBody,v:[side*.245,.58,0],radius:.121,color:palette.coat},
   {node:control,v:right?[0,.025,.07]:[0,-.015,.065],radius:.114,color:palette.coat,mix:model.upperBody,t:.35},
   {node:control,v:right?[.04,-.16,.075]:[.14,-.12,.24],radius:.081,color:palette.pants},
   {node:model.gunGroup,v:right?[-.027,-.066,.37]:[-.083,-.083,.56],radius:.077,color:palette.coat,mix:control,t:.35},
   {node:model.gunGroup,v:right?[-.025,-.065,.455]:[-.068,-.071,.65],radius:.066,color:palette.dark},
   {node:model.gunGroup,v:right?[-.025,-.05,.505]:[-.057,-.057,.70],radius:.063,color:palette.dark}];
  const path=defs.map(d=>({p:point(d.node,...d.v),rx:d.radius*1.07,rz:d.radius*.94,color:d.color,weights:weights(d.node,d.mix,d.t||0)}));
  for(let i=0;i<path.length;i++)path[i].tangent=path[Math.min(i+1,path.length-1)].p.clone().sub(path[Math.max(0,i-1)].p);
  loft(body,path);
  for(const sector of [0,1,2,7])foldedFlap(body,path,0,sector,sector%3===0?palette.light:palette.coat,.032,true);
  for(const sector of [0,1]){foldedRelief(body,path,1,sector,palette.coat,.012);foldedRelief(body,path,2,sector,palette.light,.009);}
 }
 // Surface details are sampled from the supporting loft (barycentric/parametric placement),
 // with a sub-millimetre normal offset rather than independent floating triangles.
 function surfacePoly(out,path,polygon,color,boneNode=model.upperBody,offset=.0012){
  let emitted=0;const area=polygon.reduce((n,a,i)=>{const b=polygon[(i+1)%polygon.length];return n+a[0]*b[1]-b[0]*a[1];},0),sgn=area>=0?1:-1;
  function clip(subject,a,b){const cross=p=>sgn*((b[0]-a[0])*(p.y-a[1])-(b[1]-a[1])*(p.x-a[0]));const result=[];for(let i=0;i<subject.length;i++){const p=subject[i],q=subject[(i+1)%subject.length],dp=cross(p),dq=cross(q),inp=dp>=-1e-9,inq=dq>=-1e-9;if(inp)result.push(p);if(inp!==inq){const t=dp/(dp-dq);result.push(p.clone().lerp(q,t));}}return result;}
  const loops=path.supportLoops;
  for(let r=0;r<loops.length-1;r++)for(let k=0;k<4;k++){
   const a=loops[r][k].p,b=loops[r+1][k].p,c=loops[r+1][k+1].p,d=loops[r][k+1].p;
   for(const support of [[a,b,c],[a,c,d]]){let vertices=support.map(v=>v.clone());for(let e=0;e<polygon.length&&vertices.length;e++)vertices=clip(vertices,polygon[e],polygon[(e+1)%polygon.length]);
    const convert=p=>({p:p.clone().add(new THREE.Vector3(0,0,offset)),color,weights:weights(boneNode),u:p.x*3+.5,v:p.y*2});
    for(let i=1;i<vertices.length-1;i++){tri(out,convert(vertices[0]),convert(vertices[i]),convert(vertices[i+1]));emitted++;}
   }
  }
  if(!emitted)throw new Error('Empty surface-conforming paper panel');
 }
 function surfacePanel(out,path,ya,yb,xa,xb,color,boneNode=model.upperBody,offset=.0012){surfacePoly(out,path,[[xa,ya],[xb,ya],[xb,yb],[xa,yb]],color,boneNode,offset);}

 const torsoY=y=>point(model.upperBody,0,y,0).y;
 // Lapels/straps are on the jacket itself; no breastplate geometry can intersect an arm.
 surfacePanel(body,torsoPath,torsoY(.2),torsoY(.56),-.173,-.133,palette.light);
 surfacePanel(body,torsoPath,torsoY(.2),torsoY(.56),.133,.173,palette.light);
 surfacePanel(body,torsoPath,torsoY(.035),torsoY(.088),-.167,.167,palette.dark);
 surfacePanel(body,torsoPath,torsoY(.042),torsoY(.081),-.035,.035,palette.ivory,model.upperBody,.002);
 for(const sign of [-1,1]){const x=sign*.087;surfacePanel(body,torsoPath,torsoY(.16),torsoY(.285),x-.043,x+.043,palette.pants);surfacePanel(body,torsoPath,torsoY(.261),torsoY(.287),x-.044,x+.044,palette.light,model.upperBody,.002);}
 // Geometric lapels and fold returns lie on clipped supporting triangles, with no open seams.
 for(const side of [-1,1]){
  surfacePoly(body,torsoPath,[[side*.023,torsoY(.22)],[side*.171,torsoY(.235)],[side*.181,torsoY(.46)],[side*.053,torsoY(.555)]],palette.light);
  surfacePoly(body,torsoPath,[[side*.025,torsoY(.11)],[side*.19,torsoY(.19)],[side*.158,torsoY(.33)]],palette.pants);
 }
 // Narrow goggles conform to the face's octagonal cross section.
 const headY=y=>point(model.headGroup,0,y,0).y,visorWidth=.09+appearance*.0015;
 if(appearance===1||appearance===4){for(const sign of[-1,1]){const lo=sign<0?-visorWidth:.007,hi=sign<0?-.007:visorWidth;surfacePanel(head,facePath,headY(.003),headY(.051+appearance*.001),lo,hi,palette.dark,model.headGroup,.0012);}}
 else surfacePanel(head,facePath,headY(.002),headY(.052+appearance*.001),-visorWidth,visorWidth,palette.dark,model.headGroup,.0012);
 foldedRelief(head,facePath,1,1,palette.skin,.005+appearance*.001);

 function skinned(out,heat,name){
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(out.p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(out.uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(out.c,3));g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(out.idx,4));g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(out.w,4));g.computeVertexNormals();g.computeBoundingSphere();
  const mat=paper(0xffffff);mat.skinning=true;mat.side=THREE.DoubleSide;mat.bumpScale=.0028;model.materials.push(mat);
  const mesh=new THREE.SkinnedMesh(g,mat);mesh.name=name;mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.userData.hitPart=heat==='searing'?'head':'body';model.root.add(mesh);const skeleton=new THREE.Skeleton(bones);mesh.bind(skeleton,model.root.matrixWorld);registerThermal(mesh,heat);return mesh;
 }
 for(const key of ['hot','searing']){ThermalMats[key].skinning=true;ThermalMats[key].needsUpdate=true;}
 const bodyMesh=skinned(body,'hot','continuous-paper-uniform'),headMesh=skinned(head,'searing','continuous-paper-head');
 // Approved weapon design and muzzle location are unchanged.
 const black=paper(0x263a39,true),olive=paper(0x536e55);model.materials.push(black,olive);
 const put=(mat,dim,p,rot=[0,0,0])=>attach(model.gunGroup,armor(mat,...dim,...p,...rot,.003),'warm');
 put(black,[.105,.135,.59],[-.04,-.015,.48]);put(olive,[.12,.11,.32],[-.04,.005,.77]);put(black,[.045,.045,.25],[-.04,.01,1.01]);put(black,[.075,.21,.12],[-.04,-.17,.44],[.16,0,0]);put(black,[.085,.07,.12],[-.04,.1,.47]);batchVisuals(model.gunGroup);
 model.root.userData.assembly={bodyMesh,headMesh,bones,torsoPath,facePath,bodyVertices:body.p.length/3,headVertices:head.p.length/3,appearanceVariant:appearance,appearanceKey:faceKey,widthScale:1.12};
}

const disposeBeforeSkinning=disposeTree;
disposeTree=function(root){root?.traverse(o=>{if(o.isSkinnedMesh&&o.skeleton){if(typeof o.skeleton.dispose==='function')o.skeleton.dispose();else o.skeleton.boneTexture?.dispose();}});return disposeBeforeSkinning(root);};
const priorSoldier=createOrigamiSoldier;createOrigamiSoldier=function(faction,team=getTeamForFaction(faction),appearanceKey=null){const m=priorSoldier(faction,team,appearanceKey||faction);soldier(m,team,appearanceKey);return m;};
for(const b of Entities.bots)soldier(b.model,b.team);
for(const child of [...Viewmodels.fpvNose.children]){Viewmodels.fpvNose.remove(child);}
const pilotPaperPlane=createPaperFPVModel(GameState.playerFaction);pilotPaperPlane.scale.setScalar(.44);pilotPaperPlane.rotation.y=Math.PI;pilotPaperPlane.position.set(0,-.37,-.58);Viewmodels.fpvNose.add(pilotPaperPlane);
const launchBeforePaperView=launchPlayerPaperFPV;
launchPlayerPaperFPV=function(...args){const wasActive=GameState.fpvActive,result=launchBeforePaperView(...args);if(!wasActive&&GameState.fpvActive){for(const child of [...Viewmodels.fpvNose.children])disposeTree(child);const plane=createPaperFPVModel(GameState.playerFaction);plane.scale.setScalar(.44);plane.rotation.y=Math.PI;plane.position.set(0,-.37,-.58);Viewmodels.fpvNose.add(plane);}return result;};


function weapon(group,type){
 if(!group||group.userData.newPaperArms)return;group.userData.newPaperArms=true;
 const olive=paper(0x809052),light=paper(0xa5ac76),black=paper(0x202f31,true),glove=paper(0x45523c),sleeve=paper(0x657d52),cuff=paper(0x657d52);sleeve.userData.avatarRole='sleeve';cuff.userData.avatarRole='cuff';glove.userData.avatarRole='glove';
 // Surface-mounted angular receiver panels keep weapon-specific outlines and existing fire points intact.
 const add=(mat,dim,p,r=[0,0,0])=>{const m=armor(mat,...dim,...p,...r,.006);m.raycast=NO_RAYCAST;group.add(m);return m;};
 const long=type==='sniper';
 add(olive,[.128,.13,long?.65:.49],[0,.0,long?-.3:-.22]);add(light,[.018,.075,.42],[.073,.008,-.24],[0,.03,0]);
 if(!long){
  add(black,[.075,.016,.65],[0,.1,-.37]);
  for(let i=0;i<13;i++)add(black,[.11,.019,.014],[0,.117,-.09-i*.044]);
  // Open folded reflex frame, not an opaque block over the aiming line.
  for(const sign of [-1,1])add(black,[.017,.116,.035],[sign*.055,.19,-.1],[0,0,sign*-.1]);add(black,[.115,.019,.035],[0,.253,-.1]);
  for(let i=0;i<6;i++)add(black,[.007,.026,.032],[.066,.015,-.48-i*.028]);
  add(black,[.08,.22,.13],[0,-.19,-.26],[.19,0,0]);
  for(let i=0;i<5;i++)add(light,[.084,.009,.1],[0,-.13-i*.034,-.26],[.19,0,0]);
 }
 // Two articulated-looking folded sleeves fill foreground; wrist folds, glove and fingers wrap the weapon.
 const left=add(sleeve,[.145,.14,.63],[-.21,-.245,-.14],[-.27,-.32,-.3]);
 add(cuff,[.157,.145,.25],[-.115,-.145,-.36],[-.2,-.22,-.28]);add(glove,[.105,.12,.17],[-.08,-.095,-.47],[-.2,0,-.15]);
 add(sleeve,[.16,.16,.6],[.15,-.27,.27],[-.36,.12,.05]);add(cuff,[.16,.145,.19],[.08,-.16,.055],[-.3,0,0]);add(glove,[.11,.12,.15],[.035,-.12,-.035],[-.3,0,0]);
 for(let i=0;i<4;i++){add(glove,[.027,.038,.075],[-.109+i*.026,-.06,-.5],[.3,0,0]);add(glove,[.032,.032,.07],[.068,-.08-i*.024,-.1],[.1,0,0]);}
 group.traverse(o=>{if(o.isLineSegments)o.visible=false;if(type==='ar'&&o.geometry?.parameters){const p=o.geometry.parameters;if(p.width===.012&&p.height===.075||p.radius===.011)o.visible=false;}});batchVisuals(group);
}
for(const key of ['ar','sniper'])weapon(Viewmodels[key],key);
for(const [key,g] of Object.entries(Viewmodels.extra||{}))weapon(g,({4:'smg',5:'lmg',6:'shotgun'})[key]||key);
// Make the environment visibly folded, without moving floors or changing collision bounds.
let lastRoot=null;
const artPalettes={desert:[0xe9ac53,0xdf7741,0xf7ddb0,0x388f98],harbor:[0x29a7b6,0xe77651,0xedd4a2,0x327788],alpine:[0xc1e0e7,0x619caf,0xf4ecda,0x327a75],city:[0xd56b45,0xe5b264,0xf6dcb3,0x3a8090],whitehouse:[0xf4e9cb,0xd4bb85,0xe3daca,0x328e87],kharg:[0xf1b34c,0xd96e43,0xf5dfb7,0x309eaa]};
function environmentSculpt(){
 if(lastRoot===World.root)return;lastRoot=World.root;if(GameState.mapId==='whitehouse'){World.root.traverse(o=>{if(o.isLineSegments)o.visible=false});return;}
 const palette=artPalettes[GameState.mapId]||artPalettes.desert,lines=[],rootInverse=new THREE.Matrix4();World.root.updateWorldMatrix(true,true);rootInverse.copy(World.root.matrixWorld).invert();let count=0,peak=0;
 World.root.traverse(o=>{
  if(o.isLineSegments){if(!o.userData.foldInk)o.material.opacity=Math.min(o.material.opacity,.18);return;}
  if(!o.isMesh||o.isInstancedMesh||!o.geometry||o.userData.visualOnly)return;
  const old=o.userData.unbeveled||o.geometry,p=old.parameters;let envelope=false;
  if((old.type==='BoxGeometry'||old.type==='BoxBufferGeometry')&&p&&p.height>.35&&p.width>.4&&p.depth>.35&&Math.max(p.width,p.height,p.depth)<45&&count++<220){
   o.geometry=foldedBox(p.width,p.height,p.depth,Math.min(.095,Math.min(p.width,p.height,p.depth)*.055),count);delete o.userData.unbeveled;delete o.userData.beveled;o.userData.sculptedPaper=true;envelope=true;
  }else if((old.type==='SphereGeometry'||old.type==='SphereBufferGeometry')&&p?.radius){o.geometry=new THREE.IcosahedronGeometry(p.radius,1);}
  else if((old.type==='CylinderGeometry'||old.type==='CylinderBufferGeometry')&&p&&p.radialSegments>8){o.geometry=new THREE.CylinderGeometry(p.radiusTop,p.radiusBottom,p.height,8,1,p.openEnded);}
  const tallPeak=old.type.includes('Cone')&&p?.height>9;
  if(o.material?.isMeshStandardMaterial){
   o.material=o.material.clone();o.material.flatShading=true;o.material.metalness=0;o.material.roughness=.86;o.material.envMapIntensity=.14;o.material.bumpScale=.0035;
   if(envelope)o.material.vertexColors=true;
   const hsl={};o.material.color.getHSL(hsl);
   if(tallPeak){o.material.color.setHex(palette[(peak++)%3]);o.material.color.convertSRGBToLinear();}
   else if(envelope&&hsl.s<.24&&hsl.l>.21&&GameState.mapId!=='whitehouse'){o.material.color.setHex(palette[(count%5===0)?3:count%3]);o.material.color.convertSRGBToLinear();}
   else{o.material.color.setHSL(hsl.h,Math.min(.8,hsl.s*1.25+.025),hsl.l);}
   o.material.needsUpdate=true;if(o.userData.normalMat)o.userData.normalMat=o.material;
  }
  if(envelope&&count<165){const edge=new THREE.EdgesGeometry(o.geometry,17),a=edge.getAttribute('position'),matrix=new THREE.Matrix4().multiplyMatrices(rootInverse,o.matrixWorld),v=new THREE.Vector3();for(let i=0;i<a.count;i++){v.fromBufferAttribute(a,i).applyMatrix4(matrix);lines.push(v.x,v.y,v.z);}edge.dispose();}
 });
 if(lines.length){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));const ink=new THREE.LineSegments(g,new THREE.LineBasicMaterial({color:0x674b35,transparent:true,opacity:.18,depthWrite:false}));ink.name='fine-paper-fold-lines';ink.userData.foldInk=true;ink.raycast=NO_RAYCAST;registerThermal(ink,'edgeCold');World.root.add(ink);}
 sunLight.position.set(85,82,55);hemiLight.color.setHex(0xa3dff1);hemiLight.groundColor.setHex(0x987451);sunLight.shadow.normalBias=.02;
 // Dust is subordinate to the paper silhouettes, not a layer of luminous snow.
 for(const a of World.animations)if(a.kind==='motes'){a.mesh.material.size=.19;a.mesh.material.opacity=.3;}
}
// Vehicles keep the same footprint, gun pivots, seats and damage model; only their shell is folded.
function foldTank(model){if(!model?.root||model.root.userData.paperVehicle)return;model.root.userData.paperVehicle=true;
 model.root.traverse(o=>{const g=o.userData.unbeveled||o.geometry,p=g?.parameters;if(!o.isMesh||!p)return;
 if((g.type==='BoxGeometry'||g.type==='BoxBufferGeometry')&&p.width>.12&&p.height>.14&&p.depth>.2){o.geometry=foldedBox(p.width,p.height,p.depth,Math.min(.025,Math.min(p.width,p.height,p.depth)*.08));delete o.userData.unbeveled;delete o.userData.beveled;if(o.material?.isMeshStandardMaterial){o.material=o.material.clone();o.material.vertexColors=true;o.material.flatShading=true;o.material.metalness=0;o.userData.normalMat=o.material;model.materials.push(o.material);}}
 });

}
const previousTank=createOrigamiTank;createOrigamiTank=function(...a){const m=previousTank(...a);foldTank(m);return m;};for(const t of Entities.tanks)foldTank(t.model);
const skyCanvas=document.createElement('canvas');skyCanvas.width=1024;skyCanvas.height=512;const skyContext=skyCanvas.getContext('2d'),skyGradient=skyContext.createLinearGradient(0,0,0,512);skyGradient.addColorStop(0,'#146e9e');skyGradient.addColorStop(.42,'#55b8d2');skyGradient.addColorStop(.57,'#e9dcb8');skyGradient.addColorStop(1,'#e4c99d');skyContext.fillStyle=skyGradient;skyContext.fillRect(0,0,1024,512);
let seed=771;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
for(let i=0;i<32;i++){const x=rand()*1024,y=95+rand()*140,w=24+rand()*65;const cloud=skyContext.createRadialGradient(x,y,1,x,y,w);cloud.addColorStop(0,'#fff5dc85');cloud.addColorStop(.5,'#fff5dc38');cloud.addColorStop(1,'#fff5dc00');skyContext.fillStyle=cloud;skyContext.save();skyContext.translate(0,y);skyContext.scale(1,.28);skyContext.translate(0,-y);skyContext.fillRect(x-w,y-w,2*w,2*w);skyContext.restore();}
const artSky=new THREE.CanvasTexture(skyCanvas);artSky.mapping=THREE.EquirectangularReflectionMapping;artSky.encoding=THREE.sRGBEncoding;
const render=renderer.render.bind(renderer);renderer.render=function(s,c){if(s===scene){environmentSculpt();if(!GameState.thermal){sunLight.color.setHex(GameState.mapId==='alpine'?0xffefd2:0xffd19b);sunLight.intensity=MAPS[GameState.mapId].light*1.24;hemiLight.intensity=MAPS[GameState.mapId].hemi*.51;rimLight.intensity=.46;renderer.toneMappingExposure=1.01;scene.fog.density=MAPS[GameState.mapId].density*.76;if(!MAPS[GameState.mapId].indoor){scene.background=artSky;scene.fog.color.setHex(GameState.mapId==='alpine'?0xdbe6dc:0xdcc9a6);}}}
if(s===vmScene&&GameState.phase!=='menu'&&!GameState.fpvActive&&!GameState.agmActive&&[0,1,4,5,6].includes(GameState.player.weaponIdx)){const p=Viewmodels.root.position,saved=p.clone(),f=1-(GameState.player.adsLerp||0);p.x-=.1*f;p.z-=.28*f;p.y+=.015*f;try{return render(s,c);}finally{p.copy(saved);}}
return render(s,c);};environmentSculpt();
window.origamiArtStatus=()=>({sculptedSoldiers:Entities.bots.filter(b=>b.model?.root.userData.resculpted).length,firstPersonArms:!!Viewmodels.ar.userData.newPaperArms,foldedEnvironment:!!lastRoot});
})();




