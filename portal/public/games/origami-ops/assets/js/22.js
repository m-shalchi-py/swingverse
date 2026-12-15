/* Round duration and same-room post-match controls. No extra server or room. */
(function(){'use strict';
const $=id=>document.getElementById(id);
const box=document.createElement('section');box.id='round-rules';box.style.cssText='margin:12px 0;padding:14px;border:1px solid #998156;border-radius:12px;background:#122630;color:#f3e3c0';
box.innerHTML='<label for="round-duration">زمان هر نبرد</label><select id="round-duration" style="display:block;width:100%;padding:10px;margin-top:8px;background:#10202c;color:white;border:1px solid #b59a66;border-radius:8px"><option value="60">۱ دقیقه</option><option value="120">۲ دقیقه</option><option value="180" selected>۳ دقیقه — پیش‌فرض</option><option value="300">۵ دقیقه</option><option value="600">۱۰ دقیقه</option><option value="900">۱۵ دقیقه</option><option value="1800">۳۰ دقیقه</option></select><small>در همهٔ حالت‌ها، نبرد تا پایان این زمان ادامه دارد؛ امتیاز بیشتر فقط برنده را تعیین می‌کند. در روم آنلاین فقط میزبان زمان را تغییر می‌دهد.</small>';
($('launch-quick-settings')||$('settings-page-room')||$('simple-home')).append(box);
const select=$('round-duration');
select.onchange=()=>{if(RoomLobby.role==='guest'||RoomLobby.running){sync();return;}GameState.matchDuration=validRoundDuration(Number(select.value));if(RoomLobby.role==='host')publishLobbyConfig();sync();};
const settings=document.createElement('button');settings.id='btn-postmatch-settings';settings.type='button';settings.textContent='تنظیمات همین روم و نبرد بعدی';settings.className=$('btn-rematch').className;settings.style.marginTop='10px';$('btn-rematch').after(settings);
const status=document.createElement('p');status.id='postmatch-room-status';status.style.cssText='font-size:12px;color:#dcc69b;line-height:2';settings.after(status);
settings.onclick=()=>{if(RoomLobby.role==='guest')return;RoomLobby.running=false;RoomLobby.roomPhase='lobby';returnToMenu();if(RoomLobby.role==='host'){publishLobbyConfig();$('simple-friends').hidden=false;}$('simple-advanced').open=true;$('settings-tab-room')?.click();box.scrollIntoView({block:'center'});sync();};
function sync(){const locked=RoomLobby.role==='guest'||!!RoomLobby.running;select.disabled=locked;select.value=String(validRoundDuration(GameState.matchDuration));settings.hidden=RoomLobby.role==='guest';$('btn-rematch').textContent=RoomLobby.role==='guest'?'آماده‌ام برای نبرد بعدی':'نبرد مجدد';status.textContent=RoomLobby.role==='guest'?(RoomLobby.ready?'در همین روم آماده‌ای؛ شروع نبرد بعدی با میزبان است.':'برای اعلام آمادگی، «آماده‌ام برای نبرد بعدی» را بزن.'):'نبرد مجدد فوراً با همین تنظیمات شروع می‌شود؛ برای تغییر نقشه، زمان یا حالت، دکمهٔ تنظیمات همین روم را بزن.';}
const prev=refreshLobbyUI;refreshLobbyUI=function(...args){const result=prev.apply(this,args);sync();return result;};sync();
})();
