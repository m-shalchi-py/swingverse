'use strict';
const crypto=require('node:crypto');
const token=()=>crypto.randomBytes(24).toString('base64url');
const digest=s=>crypto.createHash('sha256').update(String(s)).digest('hex');
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
const validToken=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{32,96}$/.test(s);
const cleanText=(s,n=32)=>String(s||'').replace(/[\x00-\x1f\x7f<>]/g,'').slice(0,n);
function sane(value,depth=0){if(depth>10)return false;if(typeof value==='number')return Number.isFinite(value);if(typeof value==='string')return value.length<=4096;if(Array.isArray(value))return value.length<=128&&value.every(v=>sane(v,depth+1));if(value&&typeof value==='object'){const entries=Object.entries(value);return entries.length<=80&&entries.every(([k,v])=>!['__proto__','constructor','prototype'].includes(k)&&sane(v,depth+1));}return value===null||typeof value==='boolean';}
const finite=(o,keys,max=2000)=>keys.every(k=>Number.isFinite(o[k])&&Math.abs(o[k])<=max);
function budget(ws,key,limit,span=1000){const now=Date.now();let b=ws.budgets.get(key);if(!b||now-b.at>=span){b={at:now,n:0};ws.budgets.set(key,b);}return ++b.n<=limit;}
function validate(p,ws,room){if(!sane(p))return false;const host=ws.playerId===room.hostId;
 if(!Number.isSafeInteger(p.serial)||p.serial<=ws.serial)return false;
 ws.serial=p.serial;
 if(p.type==='lobby'){const a=p.action;if(!a||a.host!==room.hostId||!budget(ws,'lobby',a.op==='scout'?50:30))return false;
  if(['botAir','botQuadShot','botAirHealth'].includes(a.op)&&!host)return false;
  if(['botAir','botQuadShot','botAirHealth','botAirHit'].includes(a.op)){
   if(typeof a.id!=='string'||a.id.length>120||typeof a.map!=='string'||a.map.length>32||a.round!==null&&(typeof a.round!=='string'||a.round.length>120))return false;
   const vector=v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=500);
   if(a.op==='botAir'&&(!['fpv','quad','agm','swarm','bomber','jammer','grenade'].includes(a.kind)||!['iran','usa','israel'].includes(a.faction)||!vector(a.start)||!vector(a.target)||!budget(ws,'bot-air-launch',8)))return false;
   if(a.op==='botQuadShot'&&(!vector(a.from)||!vector(a.target)||!['iran','usa','israel'].includes(a.faction)||!budget(ws,'bot-quad-shot',20)))return false;
   if(a.op==='botAirHealth'&&(!Number.isFinite(a.hp)||a.hp>200||a.hp< -150))return false;
   if(a.op==='botAirHit'&&(!Number.isFinite(a.damage)||a.damage<=0||a.damage>150||!budget(ws,'bot-air-hit',25)))return false;
  }
  if(a.op==='scout'){if(a.source!==ws.playerId||!['state','hit','health','shell'].includes(a.kind))return false;if(a.kind==='state'&&!finite(a,['x','y','z','yaw','hp','life']))return false;}
  if(a.op==='hi'||a.op==='ready')a.name=cleanText(a.name,24);
  if(a.op==='orderRequest'&&!budget(ws,'orders',2,8000))return false;
  if(a.op==='config'&&host){if(!a.config||a.config.r!==room.name.slice(8)||!Array.isArray(a.members)||a.members.length>16||!Number.isSafeInteger(a.revision)||a.revision<0)return false;}
 }
 if(['state','helloAck'].includes(p.type)){if((p.type==='state'&&(!finite(p,['x','y','z'])||Math.abs(p.y)>250))||!['iran','usa','israel'].includes(p.faction))return false;
  if(p.type==='state'&&(!finite(p,['yaw','pitch'],100)||!budget(ws,'state',30)))return false;
  p.name=cleanText(p.name);p.kills=Math.max(0,Math.min(10000,Math.floor(Number(p.kills)||0)));p.deaths=Math.max(0,Math.min(10000,Math.floor(Number(p.deaths)||0)));
  if(!host){p.tankSeats=null;p.facilityRemaining=0;}if(p.type==='state')ws.lastStateAt=Date.now();
 }
 if(p.type==='shot'){if(!finite(p,['fx','fy','fz'])||!finite(p,['dx','dy','dz'],1.01)||!budget(ws,'shot',35))return false;const len=Math.hypot(p.dx,p.dy,p.dz);if(len<.9||len>1.1)return false;}
 if(p.type==='hit'){if(!Number.isFinite(p.dmg)||p.dmg<=0||p.dmg>300||!room.peers.has(p.targetId)||p.targetId===ws.playerId||typeof p.hitId!=='string'||!p.hitId.startsWith(ws.playerId+':hit:')||p.hitId.length>100)return false;
  const old=room.hits.get(p.hitId);if(old){if(old.target!==p.targetId||old.damage!==p.dmg)return false;}else{if(!budget(ws,'hits',48))return false;let b=ws.damage;if(!b||Date.now()-b.at>1000)b=ws.damage={at:Date.now(),sum:0};if((b.sum+=p.dmg)>3600)return false;room.hits.set(p.hitId,{target:p.targetId,damage:p.dmg,at:Date.now()});if(room.hits.size>2048)room.hits.delete(room.hits.keys().next().value);}
  p.attackerName=cleanText(p.attackerName);p.weaponName=cleanText(p.weaponName,80);
 }
 if(p.type==='hitAck'){const hit=room.hits.get(p.hitId);if(!hit||hit.target!==ws.playerId||!p.hitId.startsWith(p.targetSender+':hit:'))return false;}
 if(['facilityHit','oilHit'].includes(p.type)&&(!Number.isFinite(p.damage)||p.damage<=0||p.damage>1000||!budget(ws,'environment',50)))return false;
 if(p.type==='worldAction'){const a=p.action;if(!a||!['repair','cover'].includes(a.kind)||!budget(ws,'world',50))return false;if(a.kind==='cover'&&(!Number.isFinite(a.damage)||a.damage<=0||a.damage>1000))return false;}
 if(p.type==='explosion'){if(!finite(p,['x','y','z'])||!Number.isFinite(p.scale)||p.scale<=0||p.scale>12||!budget(ws,'explosion',24))return false;if(p.pressure&&(!Number.isFinite(p.pressure.radius)||p.pressure.radius<0||p.pressure.radius>10||!Number.isFinite(p.pressure.damage)||p.pressure.damage<0||p.pressure.damage>210))return false;}
 if(p.type==='fpv'&&(!finite(p,['x','y','z'])||!finite(p,['dx','dy','dz'],1.01)||!budget(ws,'fpv',4)))return false;
 if(p.type==='tankRide'){const a=p.action;if(!a||!['request','seat','release','denied','drive','hit','health','shell'].includes(a.op)||!budget(ws,'tank',60))return false;room.seats||=new Map();
  if(['seat','denied'].includes(a.op)&&!host)return false;
  if(a.op==='seat'){if(a.owner!==null&&!room.peers.has(a.owner))return false;room.seats.set(a.id,a.owner);}
  if(['drive','health','shell','release'].includes(a.op)&&room.seats.get(a.id)!==ws.playerId)return false;
  if(a.op==='hit'&&(!Number.isFinite(a.damage)||a.damage<=0||a.damage>200))return false;
  if(a.op==='health'&&(!Number.isFinite(a.hp)||a.hp<0||a.hp>10000))return false;
  if(['drive','shell'].includes(a.op)&&(!Array.isArray(a.pos)||a.pos.length!==3||!a.pos.every(v=>Number.isFinite(v)&&Math.abs(v)<2000)))return false;
  if(a.op==='shell'&&(!Array.isArray(a.dir)||a.dir.length!==3||!a.dir.every(v=>Number.isFinite(v)&&Math.abs(v)<=1.01)||!budget(ws,'tank-shell',1,3500)))return false;
 }
 if(['ping','pong','hello','helloAck'].includes(p.type)&&!budget(ws,'handshake',15))return false;
 return true;
}
module.exports={token,digest,equal,validToken,validate};
