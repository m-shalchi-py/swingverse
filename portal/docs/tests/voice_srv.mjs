const wait=ms=>new Promise(r=>setTimeout(r,ms));
const mk=()=>new Promise(res=>{const ws=new WebSocket("ws://localhost:8230/voice");ws.binaryType="arraybuffer";const c={ws,json:[],bin:[]};ws.onmessage=e=>{if(typeof e.data==="string")c.json.push(JSON.parse(e.data));else c.bin.push(new Uint8Array(e.data))};ws.onopen=()=>res(c)});
const j=(c,o)=>c.ws.send(JSON.stringify(o));
const a=await mk(),b=await mk(),c=await mk();
j(a,{t:"join",room:"abc12",name:"علی"}); await wait(150);
j(b,{t:"join",room:"ABC12",name:"سارا"}); await wait(150);
console.log("A welcome:",JSON.stringify(a.json.find(m=>m.t==="welcome")));
console.log("B welcome members:",b.json.find(m=>m.t==="welcome").members.map(m=>m.name).join(","),"| A saw joined:",JSON.stringify(a.json.find(m=>m.t==="joined")));
// audio: A -> B (not echoed to A)
const pkt=new Uint8Array(641);pkt[0]=1;for(let i=1;i<641;i++)pkt[i]=i%251;a.ws.send(pkt); await wait(200);
console.log("B got audio:",b.bin.length,"len",b.bin[0]?.length,"hdr",b.bin[0]?.[0],b.bin[0]?.[1],"| A echo:",a.bin.length);
// bad packets ignored
a.ws.send(new Uint8Array([9,1,2,3])); a.ws.send(new Uint8Array(2000).fill(1)); await wait(150); console.log("bad packets forwarded:",b.bin.length-1);
// rate limit: 100 packets in a burst
for(let i=0;i<100;i++)a.ws.send(pkt); await wait(300); console.log("burst forwarded (<=60 expected):",b.bin.length-1);
// non-owner cannot lock/kick
j(b,{t:"lock",v:true}); j(b,{t:"kick",id:1}); await wait(150); console.log("non-owner lock effect:",a.json.some(m=>m.t==="lock"));
// owner locks -> C cannot join
j(a,{t:"lock",v:true}); await wait(150); j(c,{t:"join",room:"ABC12",name:"x"}); await wait(200); console.log("locked join:",JSON.stringify(c.json.at(-1)));
j(a,{t:"lock",v:false}); await wait(100);
j(c,{t:"join",room:"ABC12",name:"نفر سوم"}); await wait(200); console.log("C joined:",c.json.find(m=>m.t==="welcome")?.id);
// owner leaves -> ownership passes
a.ws.close(); await wait(300); console.log("owner handoff:",JSON.stringify(b.json.filter(m=>m.t==="owner")));
// kick by new owner (B is id 2)
j(b,{t:"kick",id:3}); await wait(300); console.log("C kicked:",c.json.some(m=>m.t==="kicked"));
// invalid room / full room
const d=await mk(); j(d,{t:"join",room:"!!",name:"x"}); await wait(150); console.log("invalid room:",JSON.stringify(d.json.at(-1)));
const many=[]; for(let i=0;i<9;i++){const x=await mk(); j(x,{t:"join",room:"FULL1",name:"n"+i}); many.push(x); await wait(60)}
await wait(300); console.log("9th client:",JSON.stringify(many[8].json.at(-1)),"| first 8 welcomed:",many.slice(0,8).every(x=>x.json.some(m=>m.t==="welcome")));
process.exit(0);
