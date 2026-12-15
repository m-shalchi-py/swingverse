'use strict';
/* Shared bot arsenal: every faction has the same specifications and support budget. */
const BOT_WEAPON_SPECS={
 ar:{name:'تفنگ هجومی',sound:'ar',mag:30,reload:1.85,interval:.16,damage:14,head:26,pellets:1,range:120,spread:0},
 smg:{name:'مسلسل سبک',sound:'smg',mag:32,reload:1.65,interval:.115,damage:10,head:18,pellets:1,range:65,spread:.006},
 shotgun:{name:'شاتگان',sound:'shotgun',mag:6,reload:2.5,interval:.95,damage:6,head:8,pellets:7,range:30,spread:.065},
 sniper:{name:'اسنایپر',sound:'sniper',mag:5,reload:2.8,interval:2.05,damage:45,head:72,pellets:1,range:165,spread:0},
 lmg:{name:'تیربار',sound:'lmg',mag:55,reload:3.2,interval:.19,damage:14,head:24,pellets:1,range:125,spread:.004}
};
const BOT_DIFFICULTY_RULES={
 relaxed:{switchTime:.9,weaponHold:5,cadence:1.22,reload:1.12,burstPause:.65,sniperAt:60,shotgunAt:10,smgAt:21,first:1.5,cooldown:1.6,teamGap:29,globalGap:8,cap:4,swarm:2,flight:1.2,grenade:55,quadCadence:1.5,defenseCadence:.85,commandGap:26000},
 standard:{switchTime:.65,weaponHold:4,cadence:1,reload:1,burstPause:.45,sniperAt:48,shotgunAt:12,smgAt:23,first:1,cooldown:1,teamGap:18,globalGap:5,cap:7,swarm:3,flight:1,grenade:36,quadCadence:1.15,defenseCadence:.65,commandGap:20000},
 veteran:{switchTime:.5,weaponHold:3,cadence:.92,reload:.95,burstPause:.32,sniperAt:44,shotgunAt:13,smgAt:25,first:.8,cooldown:.8,teamGap:15,globalGap:4,cap:7,swarm:3,flight:.9,grenade:30,quadCadence:1,defenseCadence:.55,commandGap:14000}
};
function botDifficultyRules(){return BOT_DIFFICULTY_RULES[GameState.difficulty]||BOT_DIFFICULTY_RULES.standard;}
function botWeaponSpec(bot){const w=BOT_WEAPON_SPECS[bot.weaponKind]||BOT_WEAPON_SPECS.ar;return {...w,reload:w.reload*botDifficultyRules().reload};}
function setBotGunAppearance(bot,kind){
 const g=bot.model?.gunGroup;if(!g)return;
 if(!bot.weaponAttachments){
  const attachments={};
  function part(key,geometry,x,y,z,color=0x253543){const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.7}));mesh.position.set(x,y,z);mesh.raycast=NO_RAYCAST;g.add(mesh);attachments[key]=mesh;return mesh;}
  const scope=part('scope',new THREE.CylinderGeometry(.055,.055,.32,8),-.04,.17,.42);scope.rotation.x=Math.PI/2;
  part('drum',new THREE.BoxGeometry(.18,.25,.23),-.04,-.21,.35);
  part('pump',new THREE.BoxGeometry(.13,.11,.32),-.04,-.10,.74,0x81654c);
  part('smg',new THREE.BoxGeometry(.13,.04,.16),-.04,.11,.48);
  bot.weaponAttachments=attachments;
 }
 for(const [key,mesh]of Object.entries(bot.weaponAttachments))mesh.visible=(kind==='sniper'&&key==='scope')||(kind==='lmg'&&key==='drum')||(kind==='shotgun'&&key==='pump')||(kind==='smg'&&key==='smg');
 g.scale.set(1,1,kind==='sniper'?1.32:kind==='smg'?.74:kind==='shotgun'?.9:1);g.userData.weaponKind=kind;
}
function selectBotWeapon(bot,dt){
 bot.weaponSwitchCd=Math.max(0,(bot.weaponSwitchCd||0)-dt);bot.weaponLock=Math.max(0,(bot.weaponLock||0)-dt);
 if(!bot.weaponKind){bot.weaponKind='ar';bot.mag=30;bot.weaponAmmo={ar:30};setBotGunAppearance(bot,'ar');}
 bot.mag=THREE.MathUtils.clamp(bot.mag,0,botWeaponSpec(bot).mag);if(bot.reloading||bot.weaponLock>0)return;
 const cfg=botDifficultyRules(),dist=bot.canSee?bot.targetDist:Infinity;
 // Every bot can use every firearm; distance wins over preference, no faction damage bonus.
 const phase=Math.floor((GameState.matchDuration-GameState.matchTime)/18)%3;
 const desired=dist<cfg.shotgunAt?'shotgun':dist<cfg.smgAt?'smg':dist>cfg.sniperAt&&dist<165?'sniper':dist<Infinity?(phase===1?'lmg':'ar'):'ar';
 if(desired===bot.weaponKind)return;
 bot.weaponAmmo[bot.weaponKind]=bot.mag;
 bot.weaponKind=desired;bot.mag=bot.weaponAmmo[desired]??BOT_WEAPON_SPECS[desired].mag;
 bot.weaponLock=cfg.weaponHold;bot.weaponSwitchCd=cfg.switchTime;bot.fireCd=Math.max(bot.fireCd,cfg.switchTime);bot.burst=0;setBotGunAppearance(bot,desired);
}
const botArsenalOriginalShoot=botShoot;
botShoot=function(bot,muzzle,direction){
 if(bot.weaponSwitchCd>0||bot.reloading||!(bot.mag>0))return;const w=botWeaponSpec(bot),cfg=botDifficultyRules();
 bot.mag=Math.max(0,bot.mag-1);bot.weaponAmmo&&(bot.weaponAmmo[bot.weaponKind]=bot.mag);
 bot.fireCd=w.interval*cfg.cadence;bot.burst=(bot.burst||0)+1;
 if(['ar','smg','lmg'].includes(bot.weaponKind)&&bot.burst>=(bot.weaponKind==='lmg'?8:5)){bot.fireCd+=cfg.burstPause;bot.burst=0;}
 bot.recoilVis=Math.min(1,(bot.recoilVis||0)+.5);bot.model.muzzleFlash.visible=true;scheduleMatchEvent(.05,()=>{bot.model.muzzleFlash.visible=false;});
 if(bot.pos.distanceTo(playerCamera.position)<85)SoundFX.playRifle(false,.11,w.sound,bot.pos);
 let playerDamage=0;for(let pellet=0;pellet<w.pellets;pellet++){
  const dir=direction.clone();if(w.spread)dir.add(new THREE.Vector3((Math.random()-.5)*w.spread,(Math.random()-.5)*w.spread,(Math.random()-.5)*w.spread)).normalize();
  const wall=blockDistance(muzzle,dir,w.range),limit=wall===null?w.range:wall;
  let hit=null,best=limit;const candidates=[...Entities.bots,...Entities.remotePlayers.values()];
  if(GameState.phase==='playing'&&!isPlayerProtected())candidates.push({id:'local-human',pos:GameState.player.pos,team:'ally',alive:true,localHuman:true,crouching:GameState.player.crouching});
  for(const actor of candidates){if(actor===bot||!actor.alive||actor.spawnProtection>0)continue;
   const chest=actor.pos.clone().add(new THREE.Vector3(0,actor.crouching?.85:1.2,0));
   const bodyHit=raySphereDistance(muzzle,dir,chest,.5),headHit=raySphereDistance(muzzle,dir,actor.pos.clone().add(new THREE.Vector3(0,actor.crouching?1.28:1.82,0)),.23);
   const head=headHit!==null&&(bodyHit===null||headHit<bodyHit),distance=head?headHit:bodyHit;
   if(distance!==null&&distance<best){best=distance;hit={actor,head};}
  }
  spawnTracer(muzzle,muzzle.clone().addScaledVector(dir,Math.min(best,90)),FACTIONS[bot.faction].accent,.04);
  if(pellet===0)SoundFX.bulletPass(muzzle,dir,Math.min(limit,best),bot.targetKind==='player');
  if(!hit||!isHostileTeam(bot.team,hit.actor.team))continue;
  const falloff=bot.weaponKind==='shotgun'?Math.max(.12,1-best/34):Math.max(.65,1-Math.max(0,best-35)/240);
  const damage=(hit.head?w.head:w.damage)*falloff;
  if(hit.actor.localHuman)playerDamage+=damage;
  else if(Entities.remotePlayers.has(hit.actor.id)){
   // Remote humans simulate local bot gunfire already. Never send a second damage packet.
  }else damageBot(hit.actor,damage,{team:bot.team,name:bot.name,weaponLabel:w.name,botRef:bot,pos:bot.pos.clone()},hit.head);
 }
 if(playerDamage>0)damagePlayer(playerDamage,bot.pos,bot.name,'bullet',bot.team);
};

/* Faction-neutral grenades: ordinary gunfire remains the main attack. */
function updateBotFieldGear(bot,dt){
 bot.craneCd=Math.max(0,(bot.craneCd||0)-dt);
 if(RoomLobby.role==='guest'||!bot.canSee||!bot.targetRef||bot.targetDist<19||bot.targetDist>42||bot.reloading||bot.weaponSwitchCd>0||bot.craneCd>0)return;
 const mates=Entities.bots.filter(b=>b.alive&&b.team===bot.team&&b!==bot);
 if(mates.some(b=>b.pos.distanceTo(bot.targetPos)<11)||bot.team==='ally'&&GameState.player.pos.distanceTo(bot.targetPos)<11)return;
 if(GameState.phase==='playing'&&bot.targetKind==='player'&&isPlayerProtected())return;
 bot.craneCd=botDifficultyRules().grenade;const packet={op:'botAir',host:RoomLobby.hostId,round:GameState.commandRound||null,map:GameState.mapId,id:'grenade-'+GameState.matchEpoch+'-'+bot.id+'-'+(++BotAir.serial),kind:'grenade',faction:bot.faction,start:bot.pos.clone().add(EYE_OFFSET).toArray(),target:bot.targetPos.toArray(),name:bot.name};
 spawnBotAirEvent(packet);if(RoomLobby.role==='host')NetSync.roomSend(packet);
}
const BOT_AIR_RULES={fpv:{first:28,cool:70,life:7},quad:{first:38,cool:90,life:24},agm:{first:60,cool:100,life:5},swarm:{first:80,cool:115,life:7},bomber:{first:105,cool:140,life:8},jammer:{first:48,cool:80,life:12}};
const BotAir={epoch:-1,clock:0,serial:0,units:[],teams:new Map(),seen:new Set(),scan:0,globalNext:0,turn:0};
function resetBotAir(){for(const u of BotAir.units)disposeTree(u.mesh);BotAir.units=[];BotAir.teams.clear();BotAir.seen.clear();BotAir.clock=0;BotAir.scan=0;BotAir.globalNext=0;BotAir.turn=0;BotAir.epoch=GameState.matchEpoch;}
function botAirTarget(bot,max=90){
 let target=null,best=Math.min(max,balance().viewRange);
 const list=[...Entities.bots,...Entities.remotePlayers.values()];
 if(GameState.phase==='playing'&&!isPlayerProtected())list.push({pos:GameState.player.pos,team:'ally',alive:true});
 for(const actor of list){if(!actor.alive||actor.spawnProtection>0||!isHostileTeam(bot.team,actor.team))continue;const d=actor.pos.distanceTo(bot.pos);if(d<best&&hasLineOfSight(bot.pos.clone().add(EYE_OFFSET),actor.pos.clone().add(EYE_OFFSET))){target=actor;best=d;}}
 return target;
}
function botAirOwner(packet){return {team:getTeamForFaction(packet.faction),faction:packet.faction,name:packet.name||'پشتیبانی ربات',weaponLabel:{agm:'موشک AGM ربات',quad:'کوادکوپتر ربات',bomber:'بمب‌افکن ربات',fpv:'پهپاد FPV ربات',swarm:'دسته پهپاد ربات',grenade:'نارنجک ربات'}[packet.kind]||'پشتیبانی ربات',isPlayer:false,botSupport:true};}
function spawnBotAirEvent(packet){
 if(BotAir.epoch!==GameState.matchEpoch)resetBotAir();
 if(!['playing','dead'].includes(GameState.phase)||!GameState.botsEnabled||!activeFactions().includes(packet.faction)||!['grenade',...Object.keys(BOT_AIR_RULES)].includes(packet.kind)||!Array.isArray(packet.target)||packet.target.length!==3||!packet.target.every(Number.isFinite)||!Array.isArray(packet.start)||packet.start.length!==3||!packet.start.every(Number.isFinite)||[...packet.target,...packet.start].some(n=>Math.abs(n)>500)||BotAir.seen.has(packet.id))return false;
 BotAir.seen.add(packet.id);if(BotAir.seen.size>256)BotAir.seen.delete(BotAir.seen.values().next().value);
 const owner=botAirOwner(packet),target=new THREE.Vector3(...packet.target),start=new THREE.Vector3(...packet.start);
 if(packet.kind==='jammer'){spawnJammer(start,owner.team,12,12);return true;}
 const cfg=botDifficultyRules(),count=packet.kind==='swarm'?(Number.isInteger(packet.count)?THREE.MathUtils.clamp(packet.count,1,3):cfg.swarm):1;
 for(let i=0;i<count;i++){
  let mesh,from=start.clone();const aim=target.clone();
  if(packet.kind==='bomber'){mesh=createOrigamiBomberModel(packet.faction);from.set(-World.bounds-12,34,target.z);}
  else if(packet.kind==='quad'){mesh=createScoutQuad(packet.faction);from.y=Math.max(from.y+8,10);}
  else if(packet.kind==='grenade'){mesh=createOrigamiCraneModel();}
  else{mesh=packet.kind==='agm'?createAGMMissileModel(packet.faction):createPaperFPVModel(packet.faction);if(packet.kind==='agm')from.set(start.x,44,start.z);else from.y=Math.max(6,start.y+5+i*2);aim.x+=(i-1)*(count>1?4:0);}
  mesh.position.copy(from);scene.add(mesh);
  const travel=(packet.kind==='agm'?4.5:packet.kind==='grenade'?1.8:THREE.MathUtils.clamp(from.distanceTo(aim)/24,1.8,7))*cfg.flight;
  BotAir.units.push({id:packet.id+'-'+i,kind:packet.kind,packet,owner,mesh,from,pos:from.clone(),target:aim,age:-i*.3,travel,life:packet.kind==='quad'?24:packet.kind==='bomber'?8:travel+1,hp:packet.kind==='quad'?60:packet.kind==='bomber'?180:28,alive:true,team:owner.team,faction:packet.faction,shotCd:1.5,drop:0});
 }
 if(isHostileTeam('ally',owner.team)&&['agm','bomber','swarm'].includes(packet.kind)){
  pushCenterPopup(packet.kind==='bomber'?'هشدار: بمب‌افکن دشمن در راه است؛ از منطقه فاصله بگیرید!':packet.kind==='agm'?'هشدار: شلیک AGM دشمن؛ جابه‌جا شوید یا پناه بگیرید!':'هشدار: دستهٔ پهپاد دشمن در راه است!','text-amber-300');SoundFX.playRadioBeep(false);
 }
 return true;
}
function botSupportBlast(pos,radius,damage,owner,scale=1){
 // One local hit per client, no rebroadcast of replicated explosions.
 createExplosion(pos.clone(),radius,0,owner,scale,false);
 if(GameState.phase==='playing'&&isHostileTeam(owner.team,'ally')&&!isPlayerProtected()){
  const dist=pos.distanceTo(GameState.player.pos);if(dist<radius){const exposure=explosiveDamageExposure(pos,GameState.player.pos.clone().add(EYE_OFFSET));damagePlayer(damage*(1-dist/radius)*exposure,pos,owner.name,'explosion',owner.team);}
 }
 if(RoomLobby.role!=='guest'){
  for(const bot of Entities.bots){if(!bot.alive||bot.spawnProtection>0||!isHostileTeam(owner.team,bot.team))continue;const d=pos.distanceTo(bot.pos);if(d<radius)damageBot(bot,damage*(1-d/radius)*explosiveDamageExposure(pos,bot.pos.clone().add(EYE_OFFSET)),owner);}
  for(const tank of Entities.tanks){if(!tank.alive||!isHostileTeam(owner.team,tank.team))continue;const d=pos.distanceTo(tank.pos);if(d<radius+2)damageTank(tank,damage*(1-d/(radius+2)),owner);}
 }
}
function hitBotAircraft(unit,amount){if(!unit?.alive||!Number.isFinite(amount)||amount<=0)return;unit.hp-=Math.min(150,amount);if(RoomLobby.role==='host')NetSync.roomSend({op:'botAirHealth',host:RoomLobby.hostId,round:GameState.commandRound||null,map:GameState.mapId,id:unit.id,hp:unit.hp});if(unit.hp<=0){unit.alive=false;spawnPaperBurst(unit.pos.clone(),[0xf0e6cb,0x666666],12,5,true);}}
function updateBotAirUnits(dt){
 for(const u of BotAir.units){if(!u.alive)continue;u.age+=dt;if(u.age<0)continue;u.life-=dt;if(u.life<=0){u.alive=false;continue;}
  if(['quad','fpv','swarm','agm'].includes(u.kind)&&getHostileJammer(u.pos,u.team)){u.alive=false;spawnPaperBurst(u.pos.clone(),[0xc9d2bb],10,4,true);continue;}
  if(u.kind==='quad'){
   const orbit=u.age*.55;u.pos.set(u.target.x+Math.cos(orbit)*8,Math.max(9,u.target.y+10),u.target.z+Math.sin(orbit)*8);u.mesh.position.copy(u.pos);u.mesh.rotation.y=-orbit;for(const rotor of u.mesh.userData.rotors||[])rotor.rotation.y+=dt*37;
   u.shotCd-=dt;if(u.shotCd<=0&&RoomLobby.role!=='guest'){
    u.shotCd=botDifficultyRules().quadCadence;const fake={pos:u.pos,team:u.team};const victim=botAirTarget(fake,45);if(victim){const action={op:'botQuadShot',host:RoomLobby.hostId,round:GameState.commandRound||null,map:GameState.mapId,id:u.id,from:u.pos.toArray(),target:victim.pos.clone().add(new THREE.Vector3(0,1.1,0)).toArray(),faction:u.faction};applyBotQuadShot(action);if(RoomLobby.role==='host')NetSync.roomSend(action);}
   }
  }else if(u.kind==='bomber'){
   u.pos.set(-World.bounds-12+u.age*(World.bounds*2+24)/8,34,u.target.z);u.mesh.position.copy(u.pos);u.mesh.rotation.y=Math.PI/2;
   // Five distinct, telegraphed impact points centred on the observed target; no tracking through cover.
   while(u.drop<5&&u.age>=2.4+u.drop*.6){const index=u.drop++;const point=u.target.clone().add(new THREE.Vector3((index-2)*9,0,(index%2?1:-1)*4));point.y=getAgmSurfaceY(point.x,point.z)+.2;const bomb=new THREE.Mesh(new THREE.OctahedronGeometry(.4,0),new THREE.MeshStandardMaterial({color:0x775244}));bomb.position.copy(u.pos);scene.add(bomb);BotAir.units.push({id:u.id+'-bomb-'+index,kind:'bomb',owner:u.owner,mesh:bomb,from:u.pos.clone(),pos:u.pos.clone(),target:point,age:0,travel:1.35,life:3,hp:12,alive:true,team:u.team,faction:u.faction});}
  }else{
   const before=u.pos.clone(),t=THREE.MathUtils.clamp(u.age/u.travel,0,1);u.pos.copy(u.from).lerp(u.target,t);if(u.kind==='grenade')u.pos.y+=Math.sin(t*Math.PI)*6;
   const collision=sweepWorld(before,u.pos);if(collision)u.pos.copy(collision);u.mesh.position.copy(u.pos);u.mesh.lookAt(u.target);
   if(u.kind==='grenade'){for(const wing of ['leftWing','rightWing'])if(u.mesh.userData[wing])u.mesh.userData[wing].rotation.y=Math.sin(u.age*24)*.6;}
   if(t>=1||collision){u.alive=false;botSupportBlast(u.pos,u.kind==='agm'?7:u.kind==='grenade'?5:6,u.kind==='agm'?90:u.kind==='grenade'?55:u.kind==='bomb'?70:65,u.owner,u.kind==='agm'?1.25:.8);}
  }
  if(!u.alive)continue;
  // Any ordinary firearm can intercept the new paper aircraft, on both teams.
  for(const bot of RoomLobby.role==='guest'?[]:Entities.bots){if(!bot.alive||bot.reloading||!isHostileTeam(bot.team,u.team)||bot.pos.distanceTo(u.pos)>55||!hasLineOfSight(bot.pos.clone().add(EYE_OFFSET),u.pos))continue;u.defenseCd=(u.defenseCd||0)-dt;if(u.defenseCd<=0){u.defenseCd=botDifficultyRules().defenseCadence;spawnTracer(bot.pos.clone().add(EYE_OFFSET),u.pos,FACTIONS[bot.faction].accent,.035);hitBotAircraft(u,8);}break;}
 }
 BotAir.units=BotAir.units.filter(u=>{if(u.alive)return true;disposeTree(u.mesh);return false;});
}
function applyBotQuadShot(a){
 if(!Array.isArray(a.from)||!Array.isArray(a.target)||a.from.length!==3||a.target.length!==3||![...a.from,...a.target].every(Number.isFinite)||!activeFactions().includes(a.faction))return;
 const from=new THREE.Vector3(...a.from),to=new THREE.Vector3(...a.target),dir=to.clone().sub(from).normalize(),length=from.distanceTo(to)+1;
 if(length>50)return;spawnTracer(from,to,FACTIONS[a.faction].accent,.04);SoundFX.playRifle(false,.07,'smg',from);
 const owner={team:getTeamForFaction(a.faction),name:'کوادکوپتر ربات',weaponLabel:'کوادکوپتر ربات'};
 const wall=blockDistance(from,dir,length);const limit=wall===null?length:wall;
 function hit(actor){const distance=raySphereDistance(from,dir,actor.pos.clone().add(new THREE.Vector3(0,1.1,0)),.65);return distance!==null&&distance<limit;}
 if(GameState.phase==='playing'&&!isPlayerProtected()&&isHostileTeam(owner.team,'ally')&&hit(GameState.player))damagePlayer(8,from,owner.name,'bullet',owner.team);
 if(RoomLobby.role!=='guest')for(const bot of Entities.bots)if(bot.alive&&isHostileTeam(owner.team,bot.team)&&hit(bot)){damageBot(bot,8,owner);break;}
}
function scheduleBotAir(dt){
 if(BotAir.epoch!==GameState.matchEpoch)resetBotAir();
 if(!['playing','dead'].includes(GameState.phase)||!GameState.botsEnabled)return;
 BotAir.clock+=dt;updateBotAirUnits(dt);if(RoomLobby.role==='guest')return;
 const cfg=botDifficultyRules();BotAir.scan-=dt;if(BotAir.scan>0||BotAir.clock<BotAir.globalNext||BotAir.units.length>=cfg.cap)return;BotAir.scan=.5;
 const factions=activeFactions();for(let j=0;j<factions.length;j++){
  const index=(BotAir.turn+j)%factions.length,faction=factions[index],team=getTeamForFaction(faction);
  let budget=BotAir.teams.get(faction);if(!budget){budget={next:0,ready:Object.fromEntries(Object.entries(BOT_AIR_RULES).map(([k,r])=>[k,r.first*cfg.first]))};BotAir.teams.set(faction,budget);}
  if(BotAir.clock<budget.next||BotAir.units.some(u=>u.alive&&u.faction===faction&&u.kind!=='grenade'))continue;
  const candidates=Entities.bots.filter(b=>b.alive&&b.spawnProtection<=0&&b.faction===faction);let operator,target;
  for(const bot of candidates){const seen=botAirTarget(bot);if(seen){operator=bot;target=seen;break;}}
  if(!operator||!target)continue;
  // Rotate through equipment when each common cooldown expires. Every faction uses identical times/caps.
  const hostileAir=BotAir.units.some(u=>u.alive&&isHostileTeam(team,u.team))||GameState.fpvActive||GameState.agmActive;const kind=Object.keys(BOT_AIR_RULES).filter(k=>BotAir.clock>=budget.ready[k]&&(k!=='jammer'||hostileAir)).sort((a,b)=>budget.ready[a]-budget.ready[b])[0];
  if(!kind||facilityActive('link')&&kind!=='jammer'||BotAir.units.length+(kind==='swarm'?cfg.swarm:kind==='jammer'?0:1)>cfg.cap)continue;
  if(kind==='jammer'&&!BotAir.units.some(u=>u.alive&&isHostileTeam(team,u.team))&&!GameState.fpvActive&&!GameState.agmActive)continue;
  const event={op:'botAir',host:RoomLobby.hostId,round:GameState.commandRound||null,map:GameState.mapId,id:'air-'+GameState.matchEpoch+'-'+(++BotAir.serial),kind,count:kind==='swarm'?cfg.swarm:1,faction,start:operator.pos.toArray(),target:target.pos.clone().add(new THREE.Vector3(0,.6,0)).toArray(),name:operator.name};
  if(spawnBotAirEvent(event)){budget.ready[kind]=BotAir.clock+BOT_AIR_RULES[kind].cool*cfg.cooldown;budget.next=BotAir.clock+cfg.teamGap;BotAir.globalNext=BotAir.clock+cfg.globalGap;BotAir.turn=(index+1)%factions.length;if(RoomLobby.role==='host')NetSync.roomSend(event);}break;
 }
}
const arsenalBaseExpansion=updateCommandExpansion;updateCommandExpansion=function(dt,elapsed){arsenalBaseExpansion(dt,elapsed);scheduleBotAir(dt);};
const arsenalLobbyPacket=handleLobbyPacket;handleLobbyPacket=function(a,sender){
 if(['botAir','botQuadShot','botAirHit'].includes(a?.op)){
  if(a.map!==GameState.mapId||a.round!==(GameState.commandRound||null)||!['playing','dead'].includes(GameState.phase))return;
  if(a.op==='botAirHit'){
   if(RoomLobby.role==='host'&&RoomLobby.members.get(sender)?.ready&&Number.isFinite(a.damage)){
    const u=BotAir.units.find(u=>u.id===a.id&&u.alive),rp=Entities.remotePlayers.get(sender);if(u&&rp&&isHostileTeam(rp.team,u.team)&&rp.pos.distanceTo(u.pos)<180){hitBotAircraft(u,Math.min(80,a.damage));}
   }return;
  }
  if(RoomLobby.role!=='guest'||sender!==RoomLobby.hostId||a.host!==RoomLobby.hostId)return;
  if(a.op==='botAir')spawnBotAirEvent(a);else applyBotQuadShot(a);return;
 }
 if(a?.op==='botAirHealth'){
  if(RoomLobby.role==='guest'&&sender===RoomLobby.hostId&&a.host===RoomLobby.hostId&&a.map===GameState.mapId&&a.round===(GameState.commandRound||null)&&Number.isFinite(a.hp)){
   const u=BotAir.units.find(u=>u.id===a.id);if(u){u.hp=Math.min(u.hp,a.hp);if(u.hp<=0)u.alive=false;}
  }return;
 }
 arsenalLobbyPacket(a,sender);
};
// Reuse the existing shootable-scout path for interception; no extra camera or HUD buttons.
const arsenalAllScouts=allScouts;allScouts=function(){return [...arsenalAllScouts(),...BotAir.units.filter(u=>u.alive&&u.kind!=='grenade').map(u=>u)];};
const arsenalDamageScout=damageScout;damageScout=function(d,amount){
 if(BotAir.units.includes(d)){
  if(!isHostileTeam('ally',d.team))return;
  if(RoomLobby.role==='guest')NetSync.roomSend({op:'botAirHit',host:RoomLobby.hostId,round:GameState.commandRound||null,map:GameState.mapId,id:d.id,damage:amount});
  else hitBotAircraft(d,amount);
  return;
 }
 arsenalDamageScout(d,amount);
};

const arsenalClear=clearMatchEntities;clearMatchEntities=function(){resetBotAir();return arsenalClear();};
