const ROOMS=Number(process.env.ROOMS||10), PER=Number(process.env.PER||4), SECS=Number(process.env.SECS||12);
const mk=(room,i)=>new Promise(res=>{const ws=new WebSocket("ws://localhost:8260/voice");ws.binaryType="arraybuffer";const c={ws,recv:0,sent:0};ws.onmessage=e=>{if(typeof e.data!=="string")c.recv++};ws.onopen=()=>{ws.send(JSON.stringify({t:"join",room,name:"u"+i}));setTimeout(()=>res(c),50)}});
const clients=[];for(let r=0;r<ROOMS;r++)for(let i=0;i<PER;i++)clients.push(await mk("LOAD"+r,i));
await new Promise(r=>setTimeout(r,500));
const pkt=new Uint8Array(641);pkt[0]=1;
const t0=Date.now();
const timer=setInterval(()=>{for(const c of clients){c.ws.send(pkt);c.sent++}},40);   // everybody "speaking" at 25 pkt/s (worst case)
await new Promise(r=>setTimeout(r,SECS*1000));clearInterval(timer);
await new Promise(r=>setTimeout(r,500));
const sent=clients.reduce((a,c)=>a+c.sent,0),recv=clients.reduce((a,c)=>a+c.recv,0);
console.log(`clients=${clients.length} sent=${sent} received=${recv} expected=${sent*(PER-1)} delivered=${(100*recv/(sent*(PER-1))).toFixed(1)}%`);
process.exit(0);
