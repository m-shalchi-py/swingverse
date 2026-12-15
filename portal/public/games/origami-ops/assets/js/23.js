/* Human+bot totals, without changing a player's chosen faction. */
(function(){const el=document.createElement('div');el.id='team-balance-summary';el.style.cssText='margin:8px 0;font-size:12px;line-height:2;color:#d5c599';document.getElementById('room-overview').append(el);function sync(){if(GameState.mode==='ffa'){el.textContent='نبرد آزاد: تیم‌بندی ندارد.';return;}const plan=balancedRosterPlan();el.textContent=activeFactions().map(f=>{const humans=plan.humans[f]||0,bots=GameState.phase==='menu'||GameState.phase==='ended'?plan.roster.filter(v=>v===f).length:Entities.bots.filter(b=>b.faction===f).length;return FACTIONS[f].name+': '+(humans+bots)+' نفر ('+humans+' بازیکن + '+bots+' ربات)';}).join(' • ')+(plan.valid?'':' — '+plan.reason);}const before=refreshLobbyUI;refreshLobbyUI=function(...args){const r=before.apply(this,args);sync();return r;};sync();})();

/* Fit the entire desktop HUD (including H details) to short/narrow viewports.
   Scale its coordinate space too, preserving screen-edge anchors and center aim. */
(()=>{
 const style=document.createElement('style');style.id='responsive-hud-fit';style.textContent=`
 #hud{right:auto!important;bottom:auto!important;left:0!important;top:0!important;width:calc(100vw / var(--hud-fit,1))!important;height:calc(100dvh / var(--hud-fit,1))!important;transform:scale(var(--hud-fit,1));transform-origin:top left;}
 #hud #game-help{width:min(450px,calc(100vw / var(--hud-fit,1) - 36px));max-height:calc(100dvh / var(--hud-fit,1) - 155px);box-sizing:border-box;}
 #hud #hud-clean-hint{max-width:90%;text-align:center;}
 `;document.head.appendChild(style);
 function fit(){const scale=Math.min(1,innerWidth/1280,innerHeight/800);document.documentElement.style.setProperty('--hud-fit',String(Math.max(.2,scale)));}
 fit();window.addEventListener('resize',fit,{passive:true});window.visualViewport?.addEventListener('resize',fit,{passive:true});
})();
