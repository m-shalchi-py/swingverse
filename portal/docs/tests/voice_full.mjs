const wait=ms=>new Promise(r=>setTimeout(r,ms));
const mk=()=>new Promise(res=>{const ws=new WebSocket("ws://localhost:8231/voice");const c={ws,json:[]};ws.onmessage=e=>{if(typeof e.data==="string")c.json.push(JSON.parse(e.data))};ws.onopen=()=>res(c)});
const many=[];for(let i=0;i<9;i++){const x=await mk();x.ws.send(JSON.stringify({t:"join",room:"FULL1",name:"n"+i}));many.push(x);await wait(60)}
await wait(300);
console.log("welcomed:",many.filter(x=>x.json.some(m=>m.t==="welcome")).length,"| 9th:",JSON.stringify(many[8].json.at(-1)));
process.exit(0);
