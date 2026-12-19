// Build a separate copy. Never rewrite the deployed web portal.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const out = path.resolve(process.argv[2] || '');
if (!process.argv[2] || !out.startsWith(path.join(root, 'android') + path.sep)) throw Error('Output must be inside android/');
const source = path.join(root, 'portal/public');
fs.rmSync(out, {recursive:true, force:true});
fs.mkdirSync(out, {recursive:true});
// Preserve root-relative asset URLs by putting the portal at the origin root.
for (const name of ['index.html','site.config.js','games.js','css','js','fonts','covers','sdk','licenses']) {
  const p = path.join(source,name);
  if (fs.existsSync(p)) fs.cpSync(p,path.join(out,name),{recursive:true});
}
// Only games marked for phones are bundled. Desktop-only entries remain in the catalogue.
for (const id of ['hormuz-sentinel','air-defense','drone-warfare','uno-game','russian-roulette','origami-ops','_template']) {
  const from=path.join(source,'games',id);
  if (!fs.existsSync(from)) throw Error('Missing mobile game: '+id);
  fs.cpSync(from,path.join(out,'games',id),{recursive:true});
}
// UNO and other users of this SDK use the portal's existing WebSocket relay.
const sdkFile=path.join(out,'sdk/relay-peer.js');
let sdk=fs.readFileSync(sdkFile,'utf8');
const marker='proto + "//" + location.host + "/relay?id="';
if (sdk.split(marker).length !== 3) throw Error('Unexpected relay URL format');
sdk=sdk.split(marker).join('"wss://barkhat.ggff.net/relay?id="');
// The WebView is a secure origin: local cleartext WebSockets go through the
// narrow native bridge, never through mixed-content access in the page.
const socketAdapter = `
  function LocalSocket(id) {
    var self=this; this.readyState=0; this.bufferedAmount=0;
    this.tag=Math.random().toString(36).slice(2)+Date.now().toString(36);
    this.listener=function(e){var d=e.detail;if(!d || d.tag!==self.tag)return;
      if(d.type==='open'){self.readyState=1;if(self.onopen)self.onopen({});}
      if(d.type==='message' && self.onmessage)self.onmessage({data:d.data});
      if(d.type==='error' && self.onerror)self.onerror({});
      if(d.type==='close'){self.readyState=3;window.top.removeEventListener('barkhat-lan',self.listener);if(self.onclose)self.onclose({});}
    };
    window.top.addEventListener('barkhat-lan',this.listener);
    window.BarkhatLan.open(this.tag,id);
  }
  LocalSocket.prototype.send=function(s){window.BarkhatLan.send(this.tag,s);};
  LocalSocket.prototype.close=function(){window.BarkhatLan.close(this.tag);};
  function openSocket(url,id){return window.BarkhatLan && window.BarkhatLan.enabled() ? new LocalSocket(id) : new WebSocket(url);}
`;
sdk=sdk.replace('  function Emitter() {', socketAdapter+'\n  function Emitter() {');
sdk=sdk.replace('try { ws = new WebSocket(url); }', 'try { ws = openSocket(url, id); }');
sdk=sdk.replace('new WebSocket("wss://barkhat.ggff.net/relay?id=" + encodeURIComponent(this.id))', 'openSocket("wss://barkhat.ggff.net/relay?id=" + encodeURIComponent(this.id), this.id)');
if ((sdk.match(/openSocket\(/g)||[]).length !== 3) throw Error('Relay socket hooks changed');
fs.writeFileSync(sdkFile,sdk);
const gameFile = path.join(out,'games.js');
let gameData=fs.readFileSync(gameFile,'utf8');
// Audit: both games have explicit touch UI in the actual bundled source.
for (const id of ['air-defense','drone-warfare']) {
  const game=path.join(source,'games',id,'index.html');
  const html=fs.readFileSync(game,'utf8');
  if (!(id==='air-defense' ? html.includes('id="touch-controls"') : html.includes('touchControls'))) throw Error('Expected mobile controls missing: '+id);
  const pos=gameData.indexOf('"id": "'+id+'"'), end=gameData.indexOf('\n  },',pos);
  if(pos<0 || end<0) throw Error('Game metadata not found: '+id);
  const entry=gameData.slice(pos,end);
  const amended=entry.replace(/("platforms"\s*:\s*\[\s*"desktop")\s*(\])/, '$1, "mobile"$2');
  if(amended===entry) throw Error('Platform metadata changed: '+id);
  gameData=gameData.slice(0,pos)+amended+gameData.slice(end);
}
// Swingverse requires encrypted POST delivery by its server. Do not substitute
// its missing scene with a placeholder or distribute the third-party model raw.
// A built distribution may be added only once local secure delivery is ready.
fs.writeFileSync(gameFile,gameData);
const js = path.join(out,'js/main.js');
let main=fs.readFileSync(js,'utf8');
const old='function launch(id) { location.hash = "#/play/" + id; }';
const replacement=`function launch(id) {
  const g = byId(id);
  if (g && !g.platforms.includes("mobile")) {
    if (confirm("این بازی مخصوص کامپیوتر است. سایت برخط بازی باز شود؟")) location.href = "https://barkhat.ggff.net/#/play/" + encodeURIComponent(id);
    return;
  }
  if (id === "swingverse") { toast("نسخهٔ آفلاین سوینگ‌ورس هنوز آماده نیست."); return; }
  location.hash = "#/play/" + id;
}`;
if (!main.includes(old)) throw Error('Portal launch hook changed');
main=main.replace(old,replacement);
// Deep links and browser history must obey the same mobile-only policy.
const routeOld='if (g && g.status === "live") showPlayer(g);';
const routeNew='if (g && g.status === "live" && g.platforms.includes("mobile") && g.id !== "swingverse") showPlayer(g);';
if (!main.includes(routeOld)) throw Error('Portal route hook changed');
main=main.replace(routeOld,routeNew);
const meta = '<span class="card__meta">${pi(g)}${L[g.players]}</span>';
if (!main.includes(meta)) throw Error('Portal card markup changed');
main=main.replace(meta, meta + '${!g.platforms.includes("mobile") ? `<p>برای کامپیوتر؛ در سایت باز کنید</p>` : ""}');
fs.writeFileSync(js,main);
console.log('Staged Android portal:',out);
