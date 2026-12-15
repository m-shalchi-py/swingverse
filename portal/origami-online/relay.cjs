'use strict';
// Same-origin static hosting + room relay. All dependencies are vendored; no runtime network services.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const Security=require('./security.cjs');
const {WebSocketServer,WebSocket}=require('./vendor/ws');
const ROOT=__dirname,PORT=Number(process.env.PORT)||3000,rooms=new Map(),shortRooms=new Map();
const PROTOCOL='origami-room-v4',INSTANCE=Security.token().slice(0,12),nonces=new Map();
function apiPath(url){try{const pathname=new URL(url,'http://local').pathname,match=pathname.match(/\/room(?:\/(?:session|healthz|http\/(?:open|send|poll|close)))?\/?$/);return match?match[0].replace(/\/$/,''):null;}catch(_){return null;}}
function consumeProof(proof,origin){if(!Security.validToken(proof))return false;const key=Security.digest(proof),row=nonces.get(key);nonces.delete(key);return !!row&&row.expires>=Date.now()&&row.origin===origin;}
let BUILD='portal-integration-v1';try{BUILD=JSON.parse(fs.readFileSync(path.join(ROOT,'offline-manifest.json'),'utf8')).build;}catch(_){}
const attempts=new Map();
function attempt(ip){const now=Date.now();let b=attempts.get(ip);if(!b||now-b.at>60000){b={at:now,n:0};attempts.set(ip,b);}if(attempts.size>4096)for(const[k,v]of attempts)if(now-v.at>60000)attempts.delete(k);return ++b.n<=90;}
const MAX_PLAYERS=16,MAX_PACKET=65536,MAX_ROOMS=128;
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.mp3':'audio/mpeg','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8'};
const server=http.createServer((req,res)=>{
 res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
 const route=apiPath(req.url);if(route?.startsWith('/room/http/')){httpRelay.handle(req,res,route).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end();});return;}
 if(route==='/room/session'){
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
  if(req.method!=='POST'||req.headers['x-origami-client']!=='1'||!String(req.headers['content-type']||'').startsWith('application/json')){res.writeHead(403).end(JSON.stringify({error:'same-origin-request-required'}));return;}
  let origin;try{origin=new URL(req.headers.origin);if(!['http:','https:'].includes(origin.protocol)||origin.username||origin.password)throw Error('origin');}catch(_){res.writeHead(403).end(JSON.stringify({error:'origin-required'}));return;}
  const site=req.headers['sec-fetch-site'];if(site&&site!=='same-origin'){res.writeHead(403).end(JSON.stringify({error:'same-origin-required'}));return;}
  if(process.env.PUBLIC_ORIGIN){try{if(origin.origin!==new URL(process.env.PUBLIC_ORIGIN).origin)throw Error('origin');}catch(_){res.writeHead(403).end(JSON.stringify({error:'public-origin-mismatch'}));return;}}
  if(!attempt(req.socket.remoteAddress)){res.writeHead(429).end(JSON.stringify({error:'rate-limited'}));return;}
  const now=Date.now();for(const[k,v]of nonces)if(v.expires<now)nonces.delete(k);if(nonces.size>=2048){res.writeHead(503).end(JSON.stringify({error:'busy'}));return;}
  let bytes=0;req.on('data',chunk=>{bytes+=chunk.length;if(bytes>256)req.destroy();});req.resume();
  const nonce=Security.token();nonces.set(Security.digest(nonce),{origin:origin.origin,expires:now+45000});res.end(JSON.stringify({service:'origami-room-server',protocol:PROTOCOL,nonce,websocket:'/room',instance:INSTANCE}));return;
 }
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
 let name;try{name=decodeURIComponent(new URL(req.url,'http://local').pathname);}catch(_){res.writeHead(400).end();return;}
 if(name==='/healthz'||route==='/room/healthz'){res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify({ok:true,service:'origami-room-server',protocol:PROTOCOL,build:BUILD,instance:INSTANCE,rooms:rooms.size,transport:'same-origin-websocket',websocket:'/room'}));return;}
 if(route==='/room'){res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.writeHead(426).end(JSON.stringify({service:'origami-room-server',error:'websocket-upgrade-required',guide:'https://docs.runflare.com/general/enable-socketio/'}));return;}
 if(name==='/')name='/index.html';
 if(name.includes('\0')||name.split('/').some(part=>part.startsWith('.'))||name.startsWith('/vendor/')||name.startsWith('/Development/')||/\.(?:cjs|py|md)$/.test(name)||/^(?:\/package(?:-lock)?\.json)$/.test(name)){res.writeHead(404).end();return;}
 const filename=path.resolve(ROOT,'.'+name),type=mime[path.extname(filename)];
 if(!filename.startsWith(ROOT+path.sep)||!type){res.writeHead(404).end();return;}
 fs.stat(filename,(error,stat)=>{if(error||!stat.isFile()){res.writeHead(404).end();return;}
  res.setHeader('Content-Type',type);res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control',name.endsWith('sw.js')||name.endsWith('.html')||name.endsWith('offline-manifest.json')?'no-cache':'public, max-age=86400');res.setHeader('Content-Length',stat.size);if(name.endsWith('/sw.js')||name==='/sw.js')res.setHeader('Service-Worker-Allowed','/');
  if(req.method==='HEAD'){res.end();return;}const stream=fs.createReadStream(filename);stream.on('error',()=>res.destroy());stream.pipe(res);
 });
});
const wss=new WebSocketServer({noServer:true,maxPayload:MAX_PACKET,perMessageDeflate:false});
const httpRelay=require('./http-relay.cjs')(wss,{protocol:PROTOCOL,instance:INSTANCE,consumeProof});
function send(ws,data){if(ws.readyState===WebSocket.OPEN&&ws.bufferedAmount<1024*1024)ws.send(JSON.stringify(data));}
function makeShortCode(){const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let code;do{code=Array.from(require('node:crypto').randomBytes(8),n=>alphabet[n%32]).join('');}while(shortRooms.has(code));return code;}
function roster(room){return{shortCode:room.shortCode,relay:'members',room:room.name,hostId:room.hostId,members:[...room.peers.keys()]};}
function publish(room){const message=roster(room);for(const ws of room.peers.values())send(ws,message);}
function expire(room){if(rooms.get(room.name)!==room)return;clearTimeout(room.expiry);rooms.delete(room.name);shortRooms.delete(room.shortCode);for(const peer of room.peers.values()){peer.room=null;send(peer,{relay:'host-left'});peer.close(4001,'Host left');}room.peers.clear();}
function remove(ws){const room=ws.room;if(!room)return;ws.room=null;if(room.peers.get(ws.playerId)!==ws)return;room.peers.delete(ws.playerId);
 if(ws.playerId===room.hostId){for(const peer of room.peers.values())send(peer,{relay:'host-away',seconds:20});room.expiry=setTimeout(()=>expire(room),20000);room.expiry.unref();}else publish(room);
}
server.on('upgrade',(req,socket,head)=>{let pathname;try{pathname=new URL(req.url,'http://local').pathname;}catch(_){socket.destroy();return;}
 if(wss.clients.size>=384||!attempt(req.socket.remoteAddress)){socket.end('HTTP/1.1 429 Too Many Requests\r\n\r\n');return;}
 if(apiPath(req.url)!=='/room'){socket.end('HTTP/1.1 404 Not Found\r\n\r\n');return;}
 // A short-lived, one-use nonce obtained by a same-origin custom-header POST proves
 // browser origin even when an ingress rewrites Host. Never trust arbitrary forwarded headers.
 const protocols=String(req.headers['sec-websocket-protocol']||'').split(',').map(v=>v.trim()),proof=protocols.find(v=>v.startsWith('auth.'))?.slice(5);
 let accepted=false;
 try{const origin=new URL(req.headers.origin);if(proof){accepted=consumeProof(proof,origin.origin);}
 else{const host=String(process.env.TRUST_PROXY==='1'?req.headers['x-forwarded-host']||req.headers.host:req.headers.host||'').split(',')[0].trim();accepted=process.env.PUBLIC_ORIGIN?origin.origin===new URL(process.env.PUBLIC_ORIGIN).origin:origin.host===host;}
 }catch(_){}
 if(!accepted){console.warn('[room] WebSocket upgrade rejected: origin/session check');socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;}
 wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
});
const allowed=new Set(['lobby','state','shot','fpv','explosion','worldAction','facilityHit','oilHit','tankRide','hit','hitAck','hello','helloAck','ping','pong']);
const guestLobby=new Set(['botAirHit','hi','ready','orderRequest','scout']);
wss.on('connection',ws=>{
 ws.budgets=new Map();ws.serial=-1;ws.alive=true;ws.rateAt=Date.now();ws.rateCount=0;ws.rateBytes=0;ws.joinDeadline=setTimeout(()=>{if(!ws.room)ws.close(4000,'Join timeout');},8000);ws.on('pong',()=>ws.alive=true);
 ws.on('message',(raw,binary)=>{if(binary){ws.close(1003,'Text JSON only');return;}const now=Date.now();if(now-ws.rateAt>1000){ws.rateAt=now;ws.rateCount=ws.rateBytes=0;}if(++ws.rateCount>240||(ws.rateBytes+=raw.length)>512*1024){ws.close(4008,'Rate limited');return;}
  let message;try{message=JSON.parse(raw.toString());}catch(_){ws.close(4002,'Invalid JSON');return;}if(!message||typeof message!=='object'||Array.isArray(message))return;
  if(!ws.room&&message.op==='probe'){send(ws,{relay:'probe-ok',service:'origami-room-server',protocol:PROTOCOL,instance:INSTANCE,build:BUILD});return;}
  let shortAuthorised=false;
  if(!ws.room&&message.op==='join-short'){
   const code=String(message.code||'').toUpperCase().replace(/[-\s]/g,'');const found=/^[A-HJ-NP-Z2-9]{8}$/.test(code)&&shortRooms.get(code);
   if(!found){send(ws,{relay:'error',code:'access-denied'});ws.close(4003,'Access denied');return;}
   shortAuthorised=true;message={...message,op:'join',room:found.name,role:'guest',host:found.hostId,invite:'x'.repeat(48)};
  }
  if(!ws.room){if(message.op!=='join'||!Security.validToken(message.invite)||typeof message.password!=='string'||message.password.length>64||!/^host-v2-[-A-Z0-9_]{1,18}$/.test(message.room)||!/^P_[a-z0-9]{4,32}$/.test(message.id)||!['host','guest'].includes(message.role)){ws.close(4002,'Invalid join');return;}
   let room=rooms.get(message.room);
   const isHost=message.role==='host';
   if(!room){if(!isHost){send(ws,{relay:'error',code:'access-denied'});ws.close(4004,'Unavailable');return;}if(rooms.size>=MAX_ROOMS){ws.close(4010,'Server full');return;}
    const salt=Security.token(),shortCode=makeShortCode();room={shortCode,salt,name:message.room,hostId:message.id,invite:Security.digest(message.invite),password:Security.digest(salt+':'+message.password),locked:false,peers:new Map(),sessions:new Map(),banned:new Set(),hits:new Map()};rooms.set(room.name,room);shortRooms.set(room.shortCode,room);
   }else{
    const session=room.sessions.get(message.id),resume=session&&Security.validToken(message.resume)&&Security.equal(session.resumeHash,Security.digest(message.resume));
    if(!shortAuthorised&&!Security.equal(room.invite,Security.digest(message.invite))||!Security.equal(room.password,Security.digest(room.salt+':'+message.password))||room.banned.has(message.id)||isHost&&(room.hostId!==message.id||!resume)||!isHost&&(message.host!==room.hostId||room.locked&&!resume)){
     send(ws,{relay:'error',code:'access-denied'});ws.close(4003,'Access denied');return;}
    if(session&&!resume){ws.close(4003,'Resume required');return;}
   }
   if(room.peers.size>=MAX_PLAYERS&&!room.peers.has(message.id)||room.sessions.size>=128&&!room.sessions.has(message.id)){ws.close(4009,'Room full');return;}
   const prev=room.peers.get(message.id);if(prev){prev.room=null;prev.close(4014,'Connection replaced');}
   let session=room.sessions.get(message.id);const resume=message.resume&&session?message.resume:Security.token();if(!session){session={resumeHash:Security.digest(resume)};room.sessions.set(message.id,session);}
   clearTimeout(ws.joinDeadline);ws.playerId=message.id;ws.room=room;room.peers.set(message.id,ws);if(isHost){clearTimeout(room.expiry);room.expiry=null;}
   send(ws,{...roster(room),relay:'joined',resume,locked:room.locked});publish(room);
   if(room.lastConfig&&!isHost)send(ws,room.lastConfig);
   if(!room.peers.has(room.hostId))send(ws,{relay:'host-away',seconds:20});return;
  }
  const room=ws.room;
  if(message.op==='moderate'){
   if(ws.playerId!==room.hostId||!Security.validate({...message,type:'ping',serial:message.serial},ws,room))return;
   if(typeof message.locked==='boolean'){room.locked=message.locked;for(const peer of room.peers.values())send(peer,{relay:'locked',locked:room.locked});}
   if(typeof message.kick==='string'&&message.kick!==room.hostId&&room.sessions.has(message.kick)){room.banned.add(message.kick);const victim=room.peers.get(message.kick);if(victim){send(victim,{relay:'error',code:'removed'});victim.close(4003,'Removed');}}
   return;
  }
  if(!allowed.has(message.type)||message.scope!==room.name||message.sender!==ws.playerId)return;
  if(!Security.validate(message,ws,room))return;
  if(message.type==='ping'){send(ws,{type:'pong',sender:'relay',scope:room.name,targetId:ws.playerId,sentAt:message.sentAt});return;}
  const isHost=ws.playerId===room.hostId;
  if(message.type==='lobby'){
   const a=message.action;if(!a||typeof a!=='object')return;if(a.host!==room.hostId)return;
   if(!isHost&&!guestLobby.has(a.op))return;
   if(isHost&&a.op==='config')room.lastConfig={...message};
  }
  if(message.type==='state'&&(![message.x,message.y,message.z,message.yaw,message.pitch].every(Number.isFinite)||Math.abs(message.x)>1000||Math.abs(message.z)>1000||Math.abs(message.y)>250))return;
  if(message.type==='hit'&&(!Number.isFinite(message.dmg)||message.dmg<=0||message.dmg>300))return;
  if(!room.peers.has(room.hostId))return;
  const outgoing=JSON.stringify({...message,sender:ws.playerId,scope:room.name});
  for(const peer of room.peers.values()){if(peer===ws||message.type==='hit'&&peer.playerId!==message.targetId||message.type==='hitAck'&&peer.playerId!==message.targetSender||peer.readyState!==WebSocket.OPEN)continue;if(peer.bufferedAmount>131072&&message.type==='state')continue;if(peer.bufferedAmount>1024*1024){peer.close(4013,'Slow connection');continue;}peer.send(outgoing);}
 });
 ws.on('close',()=>{clearTimeout(ws.joinDeadline);remove(ws);});ws.on('error',()=>{});
});
const beat=setInterval(()=>{for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue;}ws.alive=false;ws.ping();}},20000);beat.unref();
// Embedded relay: never listens on another port and never serves static files.
module.exports={
 matches(url){try{const p=new URL(url,'http://local').pathname;return (p.startsWith('/room')||p.startsWith('/games/origami-ops/room'))&&apiPath(url)!==null;}catch(_){return false;}},
 request(req,res){server.emit('request',req,res);},
 upgrade(req,socket,head){server.emit('upgrade',req,socket,head||Buffer.alloc(0));}
};
