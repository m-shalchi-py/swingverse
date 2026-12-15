'use strict';
// Same validation/room handlers as WebSocket; bounded HTTP long-poll fallback.
const {EventEmitter}=require('node:events');
const {randomBytes}=require('node:crypto');
module.exports=function createHttpRelay(wss,{protocol,instance,consumeProof}){
 const sessions=new Map(),MAX_BODY=262144;
 const reply=(res,status,data)=>{if(res.destroyed||res.writableEnded)return;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.writeHead(status);res.end(JSON.stringify(data));};
 function originOf(req){try{const origin=new URL(req.headers.origin);return ['https:','http:'].includes(origin.protocol)?origin.origin:null;}catch(_){return null;}}
 class HttpPeer extends EventEmitter{
  constructor(origin){super();this.origin=origin;this.readyState=1;this.bufferedAmount=0;this.queue=[];this.poll=null;this.lastPoll=Date.now();this.flushTimer=null;this.closeCode=1000;this.closeReason='';}
  send(raw){if(this.readyState!==1)return;let row;try{row=JSON.parse(raw);}catch(_){return;}if(row.type==='state'){const index=this.queue.findIndex(p=>p.type==='state'&&p.sender===row.sender);if(index>=0){this.bufferedAmount-=JSON.stringify(this.queue[index]).length;this.queue.splice(index,1);}}
   this.queue.push(row);this.bufferedAmount+=raw.length;if(this.queue.length>256||this.bufferedAmount>1048576){this.close(4013,'Slow HTTP connection');return;}this.schedule();}
  schedule(){if(this.poll&&!this.flushTimer)this.flushTimer=setTimeout(()=>{this.flushTimer=null;this.flush();},60);}
  flush(){if(!this.poll)return;const res=this.poll;this.poll=null;clearTimeout(this.pollTimeout);const messages=this.queue.splice(0);this.bufferedAmount=0;reply(res,200,{protocol,instance,messages,closed:this.readyState!==1,code:this.closeCode,reason:this.closeReason});}
  close(code=1000,reason=''){if(this.readyState!==1)return;this.readyState=3;this.closedAt=Date.now();this.closeCode=code;this.closeReason=reason;this.emit('close',code);this.flush();}
  terminate(){this.close(1006,'Connection lost');}
 }
 async function handle(req,res,route){if(!route?.startsWith('/room/http/'))return false;
  res.setHeader('Cache-Control','no-store');const origin=originOf(req),site=req.headers['sec-fetch-site'];if(req.method!=='POST'||req.headers['x-origami-client']!=='1'||!String(req.headers['content-type']||'').startsWith('application/json')||!origin||site&&site!=='same-origin'){req.resume();reply(res,403,{error:'same-origin-request-required'});return true;}
  let raw='';try{for await(const chunk of req){raw+=chunk.toString();if(Buffer.byteLength(raw)>MAX_BODY){reply(res,413,{error:'payload-too-large'});req.destroy();return true;}}}catch(_){return true;}
  let data;try{data=JSON.parse(raw);}catch(_){reply(res,400,{error:'invalid-json'});return true;}if(!data||typeof data!=='object'||Array.isArray(data)){reply(res,400,{error:'invalid-body'});return true;}
  if(route==='/room/http/open'){
   if(sessions.size>=512||wss.clients.size+sessions.size>=384){reply(res,503,{error:'server-full'});return true;}
   if(!consumeProof(data.nonce,origin)){reply(res,403,{error:'invalid-session-proof',instance});return true;}
   const id=randomBytes(24).toString('base64url'),peer=new HttpPeer(origin);sessions.set(id,peer);wss.emit('connection',peer,req);reply(res,200,{protocol,instance,session:id});return true;
  }
  const peer=typeof data.session==='string'&&sessions.get(data.session);if(!peer||peer.origin!==origin){reply(res,403,{error:'session-expired'});return true;}
  const now=Date.now();if(!peer.httpAt||now-peer.httpAt>1000){peer.httpAt=now;peer.httpCount=0;}if(++peer.httpCount>80){peer.close(4008,'HTTP rate limited');reply(res,429,{error:'rate-limited'});return true;}
  if(route==='/room/http/poll'){
   if(peer.poll){reply(res,409,{error:'poll-already-open'});return true;}
   peer.lastPoll=Date.now();peer.poll=res;res.on('close',()=>{if(peer.poll===res){peer.poll=null;clearTimeout(peer.pollTimeout);}});if(peer.queue.length||peer.readyState!==1)peer.flush();else peer.pollTimeout=setTimeout(()=>peer.flush(),8000);return true;
  }
  if(route==='/room/http/send'){
   if(!Array.isArray(data.packets)||data.packets.length>32||data.packets.some(p=>typeof p!=='string'||Buffer.byteLength(p)>65536)){reply(res,400,{error:'invalid-packets'});return true;}
   for(const packet of data.packets){if(peer.readyState!==1)break;peer.emit('message',Buffer.from(packet),false);}
   reply(res,200,{ok:true,closed:peer.readyState!==1,code:peer.closeCode});return true;
  }
  if(route==='/room/http/close'){peer.close(1000,'Client left');reply(res,200,{ok:true});return true;}
  reply(res,404,{error:'not-found'});return true;
 }
 const cleanup=setInterval(()=>{const now=Date.now();for(const[id,p]of sessions){if(p.readyState===1&&now-p.lastPoll>35000)p.close(1006,'HTTP poll timeout');if(p.readyState!==1&&now-p.closedAt>15000){clearTimeout(p.flushTimer);clearTimeout(p.pollTimeout);sessions.delete(id);}}},5000);cleanup.unref();
 function close(){clearInterval(cleanup);for(const peer of sessions.values())peer.close(1001,'Server restarting');sessions.clear();}
 return{handle,close};
};
