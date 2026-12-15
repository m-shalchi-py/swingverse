/* Origami Ops interface v4
   - واضح‌سازی مرحلهٔ تصرف نقاط (تابلوی اهداف، برچسب روی زمین، راهنمای داخل نقطه)
   - اصلاح انتخاب فرمانده در لابی + جانشین خودکار ربات
   - ویرایش نام نمایشی در لابی و تنظیمات جدید
   - حذف تنظیمات قدیمی و انتقال موارد لازم به تنظیمات جدید
   Window-global patch only; no new dependency, works offline. */
(function () {
  'use strict';
  var byId = function (id) { return document.getElementById(id); };
  if (!window.THREE || !byId('hud-zones') || !byId('room-overview')) return;

  var fa = function (value) { return String(value).replace(/[0-9]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[+d]; }); };
  var TEAM_COLOR = { ally: '#34d399', enemy: '#fb7185', third: '#38bdf8', neutral: '#cbd5e1' };
  var NAME_KEY = 'origami-display-name-v4';

  function teamKeyOf(faction) { try { return orderTeam(faction); } catch (_) { return null; } }
  function myTeam() { return teamKeyOf(GameState.playerFaction); }
  /* zones speak "ally/enemy/third"; commanders speak faction ids ("iran"/"usa") */
  function scoreTeamOf(faction) { try { return getTeamForFaction(faction); } catch (_) { return 'ally'; } }
  function myScoreTeam() { return scoreTeamOf(GameState.playerFaction); }
  function factionName(faction) {
    try { if (window.FACTIONS && FACTIONS[faction]) return FACTIONS[faction].name; } catch (_) {}
    return faction;
  }
  function factionColor(faction) {
    try { if (window.FACTIONS && FACTIONS[faction] && FACTIONS[faction].uiColor) return FACTIONS[faction].uiColor; } catch (_) {}
    return '#cbd5e1';
  }
  function teamName(team) {
    if (!team || team === 'neutral') return 'بی‌طرف';
    if (GameState.mode === 'ffa') return 'نبرد آزاد';
    try {
      var faction = activeFactions().find(function (f) { return getTeamForFaction(f) === team; });
      if (faction && window.FACTIONS && FACTIONS[faction]) return FACTIONS[faction].name;
    } catch (_) {}
    return team === 'ally' ? 'جبههٔ شما' : team === 'enemy' ? 'جبههٔ مقابل' : 'جبههٔ سوم';
  }
  function teamColor(team) { return TEAM_COLOR[team] || TEAM_COLOR.neutral; }
  function zonesReady() {
    return GameState.mode === 'domination' && Array.isArray(World.zones) && World.zones.length > 0;
  }
  function metres(zone) {
    var p = GameState.player && GameState.player.pos;
    return p && zone && zone.pos ? Math.round(p.distanceTo(zone.pos)) : 0;
  }
  function insideZone(zone) {
    try { return GameState.phase === 'playing' && typeof isInsideCaptureZone === 'function' && isInsideCaptureZone(GameState.player.pos, zone); }
    catch (_) { return false; }
  }
  function zoneCounts(zone) {
    var counts = { ally: 0, enemy: 0, third: 0 };
    if (insideZone(zone)) counts.ally++;
    try {
      for (var i = 0; i < Entities.bots.length; i++) {
        var bot = Entities.bots[i];
        if (bot && bot.alive && typeof isInsideCaptureZone === 'function' && isInsideCaptureZone(bot.pos, zone)) counts[bot.team] = (counts[bot.team] || 0) + 1;
      }
      Entities.remotePlayers.forEach(function (remote) {
        if (remote && remote.alive && typeof isInsideCaptureZone === 'function' && isInsideCaptureZone(remote.pos, zone)) counts[remote.team] = (counts[remote.team] || 0) + 1;
      });
    } catch (_) {}
    return counts;
  }

  /* ---------------------------------------------------------------- styles */
  var style = document.createElement('style');
  style.id = 'interface-v4-style';
  style.textContent = [
    '#zone-board{direction:rtl;font-family:Tahoma,"Segoe UI",sans-serif;background:#0b1f29ee;border:1px solid #52707a;border-radius:10px;padding:7px 9px;width:min(430px,94vw);color:#eaf6f8;box-shadow:0 10px 26px #0006}',
    '#zone-board .zb-head{display:flex;justify-content:space-between;align-items:baseline;font-size:12px;font-weight:800;color:#ffe0a4;margin-bottom:6px}',
    '#zone-board .zb-head span{font-size:10px;font-weight:600;color:#b9ccd2}',
    '#zone-board .zb-toggle{background:#1d3d49;border:1px solid #6d8b93;color:#eaf6f8;border-radius:5px;font:700 10px Tahoma,sans-serif;padding:2px 7px;cursor:pointer;margin-right:6px}',
    '#zone-board .zb-row{display:grid;grid-template-columns:20px 76px minmax(72px,1fr) 52px 34px 30px;align-items:center;gap:8px;padding:4px 0;border-top:1px solid #2c4653}',
    '#zone-board .zb-row:first-of-type{border-top:0}',
    '#zone-board .zb-letter{width:20px;height:20px;display:grid;place-items:center;border-radius:5px;background:#1d3d49;color:#ffe0a4;font-weight:900;font-size:11px}',
    '#zone-board .zb-name{font-size:11px;font-weight:700;color:#dceaf0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#zone-board .zb-state{font-size:10px;font-weight:700;color:#c3d6dc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:right}',
    '#zone-board .zb-track{height:7px;border-radius:4px;background:#24404c;overflow:hidden;position:relative}',
    '#zone-board .zb-track i{display:block;height:100%;border-radius:4px;transition:width .18s linear}',
    '#zone-board .zb-pct{font-size:10px;font-weight:800;text-align:center;color:#e9f6f8}',
    '#zone-board .zb-dist{font-size:10px;color:#a9c0c7;text-align:center}',
    '#zone-board .zb-hint{font-size:9.5px;line-height:1.6;color:#b7cdd4;margin-top:6px;border-top:1px dashed #3a5561;padding-top:5px}',
    '#zone-board[data-phase="off"]{display:none}',
    '#zone-board[data-collapsed="1"] .zb-hint,#zone-board[data-collapsed="1"] .zb-head>span:first-child{display:none}',
    '#capture-progress-wrap{min-width:290px!important;border-width:2px!important}',
    '#capture-progress-label{font-size:12.5px!important;line-height:1.6}',
    '#capture-progress-hint{font-size:11px;line-height:1.6;color:#ffe6b8;margin-top:4px}',
    '#capture-progress-counts{font-size:10.5px;color:#bfe6ea;margin-top:2px}',
    '#zone-markers{position:fixed;inset:0;pointer-events:none;z-index:24;overflow:hidden}',
    '#zone-markers .zm{position:absolute;transform:translate(-50%,-50%);direction:rtl;font-family:Tahoma,sans-serif;background:#0b1f29e0;border:2px solid #64748b;border-radius:9px;padding:4px 8px;min-width:96px;text-align:center;transition:opacity .12s linear;will-change:transform,left,top}',
    '#zone-markers .zm b{display:inline-block;font-size:11px;color:#ffe0a4;margin-left:4px}',
    '#zone-markers .zm .zm-name{font-size:10.5px;font-weight:700;color:#eaf6f8}',
    '#zone-markers .zm .zm-own{display:block;font-size:10px;font-weight:800;margin-top:1px}',
    '#zone-markers .zm .zm-bar{height:5px;border-radius:3px;background:#223c47;margin-top:3px;overflow:hidden}',
    '#zone-markers .zm .zm-bar i{display:block;height:100%}',
    '#zone-markers .zm .zm-dist{font-size:9.5px;color:#a9c0c7;margin-top:1px}',
    '#zone-markers .zm[data-contested="1"]{box-shadow:0 0 0 2px #fb718599}',
    '#commander-card{direction:rtl;font-family:Tahoma,sans-serif;margin:12px 0;padding:12px;border:1px solid #b08f52;border-radius:11px;background:#122d38;color:#eaf6f8}',
    '#commander-card h3{margin:0 0 4px;font-size:14px;color:#ffe0a4}',
    '#commander-card .cc-note{font-size:11px;line-height:1.7;color:#c3d6dc;margin:0 0 8px}',
    '#commander-card .cc-team{padding:8px 0;border-top:1px solid #3a5561}',
    '#commander-card .cc-team:first-of-type{border-top:0}',
    '#commander-card .cc-team-name{font-size:12.5px;font-weight:800}',
    '#commander-card .cc-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 4px}',
    '#commander-card .cc-chip{min-height:36px;padding:7px 11px;border-radius:7px;border:1px solid #6d8b93;background:#1d3d49;color:#eaf6f8;font:700 11.5px Tahoma,sans-serif;cursor:pointer}',
    '#commander-card .cc-chip[aria-pressed="true"]{background:#d2b478;border-color:#ffe0a4;color:#10232d}',
    '#commander-card .cc-chip:disabled{cursor:not-allowed;opacity:.62}',
    '#commander-card .cc-state{font-size:11px;color:#ffe6b8;margin:2px 0 0}',
    '#settings-player-card{direction:rtl;font-family:Tahoma,sans-serif;margin:0 0 14px;padding:13px;border:1px solid #638c89;border-radius:12px;background:#122d38;color:#f2f8f4}',
    '#settings-player-card h3{margin:0 0 8px;font-size:14px;color:#ffe0a4}',
    '#settings-player-card label{display:block;font-size:12px;font-weight:700;margin:0 0 9px;color:#cfe2e6}',
    '#settings-player-card input,#settings-player-card select{display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:10px;border-radius:8px;border:1px solid #7a9a97;background:#071c26;color:#fff;font:600 13px Tahoma,sans-serif}',
    '#settings-player-card p{font-size:11px;line-height:1.7;color:#b7cdd4;margin:4px 0 0}',
    '#home-settings-bar{display:flex;justify-content:flex-end;margin:0 0 10px}',
    '#home-open-settings{min-height:40px;padding:9px 16px;border-radius:9px;border:1px solid #d2b478;background:#d2b478;color:#10232d;font:800 12.5px Tahoma,sans-serif;cursor:pointer}',
    '#lobby-name-field{margin:10px 0 4px;padding:10px;border:1px solid #638c89;border-radius:10px;background:#122d38}',
    '#lobby-name-field label{display:block;font:700 12px Tahoma,sans-serif;color:#cfe2e6}',
    '#lobby-name-field input{display:block;width:100%;box-sizing:border-box;margin-top:6px;padding:11px;border-radius:8px;border:1px solid #7a9a97;background:#071c26;color:#fff;font:700 13px Tahoma,sans-serif;min-height:44px}',
    '#lobby-name-field p{font-size:10.5px;line-height:1.6;color:#b7cdd4;margin:6px 0 0}',
    '#lobby-name-field[data-state="saved"]{border-color:#34d399}',
    '#team-commander-chip{font-size:11px;font-weight:700;color:#ffe6b8;margin:6px 0 0;line-height:1.6}'
  ].join('\n');
  document.head.appendChild(style);

  /* Capture indicators are geometry-only; no projected text or capture board. */
  var activeCamera = null, markers = new Map();
  var board = { dataset: { phase: 'off' } };
  function updateBoard() {}
  function updateMarkers() {}
  var noLabels = document.createElement('style');
  noLabels.textContent = '#zone-board,#zone-markers,#capture-progress-hint,#capture-progress-counts,#field-objective{display:none!important}';
  document.head.appendChild(noLabels);

  /* ------------------------------------------------------ commander system */
  if (!TacticalOrders.explicit) TacticalOrders.explicit = new Set();
  if (!TacticalOrders.autoBot) TacticalOrders.autoBot = {};
  var BOT_ORDER_GAP = 17000;

  function botsOfTeam(team) {
    try {
      return Entities.bots.filter(function (bot) {
        return bot && bot.alive !== false && teamKeyOf(bot.faction) === team;
      });
    } catch (_) { return []; }
  }
  function leadBot(team) {
    var pool = botsOfTeam(team);
    if (!pool.length) return null;
    var current = TacticalOrders.autoBot[team];
    var kept = pool.find(function (bot) { return bot.id === current; });
    return kept || pool[0];
  }
  function commanderOf(team) {
    var assigned = TacticalOrders.commanders[team];
    if (assigned) {
      var member = null;
      try { member = orderMember(assigned); } catch (_) {}
      if (member && teamKeyOf(member.faction) === team) return { kind: 'human', id: assigned, name: member.name };
    }
    var bot = leadBot(team);
    if (bot) {
      TacticalOrders.autoBot[team] = bot.id;
      return { kind: 'bot', id: bot.id, name: bot.name || 'ربات', bot: bot };
    }
    if (team === myTeam() && (RoomLobby.role === 'host' || RoomLobby.role === 'solo')) {
      return { kind: 'host', id: NetSync.localId(), name: GameState.callsign || 'میزبان' };
    }
    return { kind: 'none', id: null, name: '—' };
  }
  function commanderLine(team) {
    var commander = commanderOf(team);
    if (commander.kind === 'human') return 'فرمانده: ' + commander.name;
    if (commander.kind === 'bot') return 'فرماندهٔ خودکار: ربات ' + commander.name + (GameState.botsEnabled ? '' : ' (بات خاموش)');
    if (commander.kind === 'host') return 'فرمانده: میزبان (' + commander.name + ')';
    return 'بدون فرمانده — در این تیم رباتی نیست';
  }

  /* keep host assignment stable: never auto-overwrite an explicit choice */
  pruneCommanders = function () {
    Object.keys(TacticalOrders.commanders).forEach(function (team) {
      var member = null;
      try { member = orderMember(TacticalOrders.commanders[team]); } catch (_) {}
      if (!member || teamKeyOf(member.faction) !== team) {
        delete TacticalOrders.commanders[team];
        TacticalOrders.explicit.delete(team);
      }
    });
  };

  assignCommander = function (team, id) {
    if (RoomLobby.role !== 'host') return false;
    if (!team || (GameState.mode !== 'ffa' && teamKeyOf(team) === null && team !== 'opposition')) return false;
    TacticalOrders.explicit.add(team);
    if (!id || id === 'bot') {
      delete TacticalOrders.commanders[team];
      try { broadcastLobbyConfig(); } catch (_) {}
      refreshLobbyUI();
      return true;
    }
    var member = null;
    try { member = orderMember(id); } catch (_) {}
    if (!member || teamKeyOf(member.faction) !== team) return false;
    TacticalOrders.commanders[team] = id;
    TacticalOrders.cooldowns.delete(team);
    delete TacticalOrders.autoBot[team];
    Entities.bots.forEach(function(bot){if(teamKeyOf(bot.faction)===team&&bot.tacticalOrder?.issuer!==id){bot.tacticalOrder=null;bot.missionReplan=0;}});
    if(team===myTeam()){FieldCommand.order=null;try{SoundFX.updateAudio();}catch(_){}}
    try { broadcastLobbyConfig(); } catch (_) {}
    refreshLobbyUI();
    return true;
  };

  function teamsInPlay() {
    if (GameState.mode === 'ffa') return [];
    try { return activeFactions().map(teamKeyOf).filter(Boolean); } catch (_) { return []; }
  }

  function issueBotOrder(team) {
    var commander = commanderOf(team);
    if (commander.kind !== 'bot' || !commander.bot) return false;
    var bot = commander.bot;
    var now = performance.now();
    var gap = typeof botDifficultyRules === 'function' ? botDifficultyRules().commandGap : BOT_ORDER_GAP;
    if (now - (TacticalOrders.cooldowns.get(team) || -1e6) < gap) return false;
    var enemyZones = World.zones.filter(function (zone) { return zone.owner !== scoreTeamOf(team); });
    enemyZones.sort(function (a, b) { return a.pos.distanceToSquared(bot.pos) - b.pos.distanceToSquared(bot.pos); });
    var focus = enemyZones[0];
    var squad = botsOfTeam(team);
    var hurt = squad.filter(function (member) { return member.hp < member.maxHp * 0.4; }).length;
    var kind = 'cover';
    if (focus) kind = 'assault';
    if (squad.length && hurt / squad.length > 0.6) kind = 'retreat';
    var anchor = focus ? focus.pos : bot.pos;
    var order = {
      op: 'teamOrder',
      round: GameState.commandRound || null,
      host: RoomLobby.hostId,
      kind: kind,
      team: team,
      faction: bot.faction,
      name: String(bot.name || 'ربات').slice(0, 24),
      issuer: bot.id,
      id: 'bot-order:' + team + ':' + (++TacticalOrders.serial),
      x: anchor.x,
      y: anchor.y,
      z: anchor.z,
      map: GameState.mapId,
      auto: true
    };
    TacticalOrders.cooldowns.set(team, now);
    try { receiveTeamOrder(order); } catch (_) {}
    try { if (RoomLobby.role === 'host') NetSync.roomSend(order); } catch (_) {}
    return true;
  }

  function botCommanderTick() {
    if (RoomLobby.role !== 'host' || GameState.phase !== 'playing' || GameState.mode === 'ffa') return;
    teamsInPlay().forEach(function (team) { issueBotOrder(team); });
  }
  setInterval(botCommanderTick, 4000);

  /* lobby card: replace the fragile dropdown with explicit, saved choices */
  var baseRenderCommanderChoices = renderCommanderChoices;
  renderCommanderChoices = function () { /* replaced by renderCommanderCard */ };

  function renderCommanderCard() {
    var host = byId('room-overview');
    if (!host || RoomLobby.role === 'solo') {
      var stale = byId('commander-card');
      if (stale) stale.remove();
      return;
    }
    var card = byId('commander-card');
    if (!card) {
      card = document.createElement('section');
      card.id = 'commander-card';
      var anchor = byId('room-members');
      host.insertBefore(card, anchor ? anchor.nextSibling : host.firstChild);
    }
    var isHost = RoomLobby.role === 'host';
    var teams = GameState.mode === 'ffa' ? [] : (function () {
      var found = new Set();
      RoomLobby.members.forEach(function (member) {
        var team = teamKeyOf(member.faction);
        if (team) found.add(team);
      });
      teamsInPlay().forEach(function (team) { found.add(team); });
      return Array.from(found);
    })();

    if (GameState.mode === 'ffa') {
      card.innerHTML = '<h3>فرماندهٔ تیم‌ها</h3><p class="cc-note">در نبرد آزاد فرمان تیمی وجود ندارد؛ هر بازیکن مستقل می‌جنگد.</p>';
      return;
    }

    var html = '<h3>فرماندهٔ تیم‌ها</h3>' +
      '<p class="cc-note">' + (isHost ? 'یک گزینه را انتخاب کن؛ انتخاب همان لحظه ذخیره و به همهٔ اعضا فرستاده می‌شود.' :
        'انتخاب فرمانده فقط با میزبان است. وضعیت زیر از میزبان دریافت می‌شود.') +
      ' اگر فرماندهٔ انسانی انتخاب نشود، ربات همان تیم فرماندهی می‌کند.</p>';

    teams.forEach(function (team) {
      var members = [];
      RoomLobby.members.forEach(function (member, id) {
        if (teamKeyOf(member.faction) === team) members.push({ id: id, name: member.name });
      });
      var activeId = TacticalOrders.commanders[team] || '';
      var botDefault = !activeId;
      var chips = '<button type="button" class="cc-chip" data-team="' + team + '" data-cmd="bot" aria-pressed="' + String(botDefault) + '"' +
        (isHost ? '' : ' disabled') + '>🤖 ' + (GameState.botsEnabled ? 'ربات خودکار' : 'ربات خاموش است') + '</button>';
      chips += members.map(function (member) {
        return '<button type="button" class="cc-chip" data-team="' + team + '" data-cmd="' + member.id + '" aria-pressed="' +
          String(activeId === member.id) + '"' + (isHost ? '' : ' disabled') + '>' + member.name + '</button>';
      }).join('');
      html += '<div class="cc-team"><span class="cc-team-name" style="color:' + factionColor(team) + '">' + factionName(team) + '</span>' +
        '<div class="cc-chips">' + chips + '</div>' +
        '<p class="cc-state">' + (activeId ? 'انتخاب‌شده: ' + (function () {
          var member = RoomLobby.members.get(activeId);
          return member ? member.name : 'نامشخص';
        })() : (GameState.botsEnabled ? 'بدون فرماندهٔ انسانی — ربات این تیم فرماندهی می‌کند.' : 'بدون فرمانده — بات‌ها خاموش‌اند، میزبان فرمان می‌دهد.')) + '</p></div>';
    });

    card.innerHTML = html;
    card.querySelectorAll('.cc-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        if (!isHost) return;
        var team = chip.dataset.team;
        var value = chip.dataset.cmd;
        if (assignCommander(team, value === 'bot' ? '' : value)) {
          if (typeof lobbyNotice === 'function') lobbyNotice(chip.parentElement.parentElement.querySelector('.cc-team-name').textContent + ': ' +
            (value === 'bot' ? 'ربات فرمانده شد.' : 'فرمانده انتخاب شد.'));
        } else if (typeof lobbyNotice === 'function') {
          lobbyNotice('این انتخاب ممکن نشد؛ دوباره تلاش کن.');
        }
        renderCommanderCard();
      });
    });
  }

  /* in-match: show who commands my team */
  function commanderChipTick() {
    var panel = byId('team-order-panel');
    if (!panel) return;
    var chip = byId('team-commander-chip');
    if (!chip) {
      chip = document.createElement('p');
      chip.id = 'team-commander-chip';
      panel.appendChild(chip);
    }
    var team = myTeam();
    chip.textContent = team ? commanderLine(team) : '';
  }

  /* --------------------------------------------------------- display name */
  var nameTimer = null;
  function cleanName(value) {
    var text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 16);
    return text || GameState.callsign || 'شبح_اوریگامی';
  }
  function applyName(raw) {
    var name = cleanName(raw);
    GameState.callsign = name;
    ['input-callsign', 'settings-name', 'lobby-name'].forEach(function (id) {
      var input = byId(id);
      if (input && input.value !== name) input.value = name;
    });
    try { localStorage.setItem(NAME_KEY, name); } catch (_) {}
    document.querySelectorAll('[data-my-name]').forEach(function (node) { node.textContent = name; });
    var field = byId('lobby-name-field');
    if (field) {
      field.dataset.state = 'saved';
      clearTimeout(field._savedTimer);
      field._savedTimer = setTimeout(function () { field.dataset.state = ''; }, 1400);
    }
    if (RoomLobby.role === 'host') {
      var id = NetSync.localId();
      var previous = RoomLobby.members.get(id) || {};
      RoomLobby.members.set(id, {
        name: name, faction: GameState.playerFaction, ready: true, last: performance.now()
      });
      try { broadcastLobbyConfig(); } catch (_) {}
      try { refreshLobbyUI(); } catch (_) {}
    } else if (RoomLobby.role === 'guest') {
      try {
        NetSync.roomSend({ op: 'hi', host: RoomLobby.hostId, name: name, faction: GameState.playerFaction });
        var me = RoomLobby.members.get(NetSync.localId());
        if (me) me.name = name;
        refreshLobbyUI();
      } catch (_) {}
    }
    return name;
  }
  function scheduleName(value) {
    clearTimeout(nameTimer);
    nameTimer = setTimeout(function () { applyName(value); }, 320);
  }

  /* ------------------------------------------------- settings consolidation */
  function buildSettingsPlayerCard() {
    var workspace = byId('settings-workspace');
    if (!workspace || byId('settings-player-card')) return;
    var card = document.createElement('section');
    card.id = 'settings-player-card';
    card.innerHTML = '<h3>نام نمایشی و جبههٔ من</h3>' +
      '<label>نام نمایشی (در لابی و فهرست بازیکنان دیده می‌شود)' +
      '<input id="settings-name" type="text" maxlength="16" autocomplete="off" spellcheck="false"></label>' +
      '<label>جبههٔ من<select id="settings-faction-select">' +
      '<option value="iran">ایران</option><option value="usa">آمریکا</option><option value="israel">اسرائیل</option>' +
      '</select></label>' +
      '<p>نام همین لحظه در لابی هم برای دوستانت عوض می‌شود. این تنظیم شخصی است و به قوانین اتاق دست نمی‌زند.</p>';
    var tabs = workspace.querySelector('.settings-tabs');
    workspace.insertBefore(card, tabs || null);
    var nameInput = byId('settings-name');
    nameInput.addEventListener('input', function () { scheduleName(nameInput.value); });
    nameInput.addEventListener('change', function () { applyName(nameInput.value); });
    var faction = byId('settings-faction-select');
    faction.addEventListener('change', function () {
      var source = byId('simple-faction');
      if (!source) return;
      source.value = faction.value;
      source.dispatchEvent(new Event('change', { bubbles: true }));
      syncFactionMirror();
    });
    syncFactionMirror();
  }
  function syncFactionMirror() {
    var source = byId('simple-faction'), mirror = byId('settings-faction-select');
    if (source && mirror && mirror.value !== source.value) mirror.value = source.value;
  }

  function buildLobbyNameField() {
    var overview = byId('room-overview');
    var field = byId('input-callsign');
    if (!overview || !field) return;
    var holder = byId('lobby-name-field') || field.closest('div');
    if (!holder) return;
    holder.id = 'lobby-name-field';
    var label = holder.querySelector('label');
    if (label) label.textContent = 'نام نمایشی من';
    var note = holder.querySelector('p');
    if (!note) {
      note = document.createElement('p');
      holder.appendChild(note);
    }
    note.textContent = 'همین‌جا بنویس؛ تغییر نام فوراً برای میزبان و بقیهٔ اعضا ثبت می‌شود.';
    if (holder.parentElement !== overview) overview.insertBefore(holder, overview.children[2] || null);
    var input = byId('input-callsign');
    input.maxLength = 16;
    input.id = 'input-callsign';
    input.addEventListener('input', function () { scheduleName(input.value); });
    input.addEventListener('change', function () { applyName(input.value); });
    syncFactionMirror();
  }

  function consolidateOldSettings() {
    /* callsign first (it lives inside the legacy room mount) */
    buildLobbyNameField();

    var roomPanel = byId('settings-page-room');
    var security = byId('room-security');
    if (roomPanel && security && !roomPanel.contains(security)) {
      var holder = document.createElement('div');
      holder.id = 'settings-room-security';
      holder.style.cssText = 'margin-top:14px';
      holder.appendChild(security);
      roomPanel.appendChild(holder);
    }

    /* keep legacy inputs alive for the networking code, but out of the interface */
    var compat = byId('compat-hidden');
    if (!compat) {
      compat = document.createElement('div');
      compat.id = 'compat-hidden';
      compat.style.cssText = 'display:none!important';
      compat.setAttribute('aria-hidden', 'true');
      document.body.appendChild(compat);
    }
    ['simple-room-mount', 'simple-invite'].forEach(function (id) {
      var node = byId(id);
      if (node && !compat.contains(node)) compat.appendChild(node);
    });

    var legacy = byId('lobby-extra');
    if (legacy) legacy.remove();

    var summary = byId('simple-advanced') && byId('simple-advanced').querySelector('summary');
    if (summary) summary.textContent = '⚙ تنظیمات بازی • نام، اتاق، کنترل، صدا و راهنما';

    var home = byId('simple-home');
    if (home && !byId('home-settings-bar')) {
      var bar = document.createElement('div');
      bar.id = 'home-settings-bar';
      bar.innerHTML = '<button id="home-open-settings" type="button">⚙ تنظیمات، نام و صدا</button>';
      home.insertBefore(bar, home.firstElementChild);
      byId('home-open-settings').addEventListener('click', function () {
        var advanced = byId('simple-advanced');
        if (!advanced) return;
        advanced.open = true;
        advanced.scrollIntoView({ block: 'start', behavior: 'smooth' });
        var nameInput = byId('settings-name');
        if (nameInput) setTimeout(function () { nameInput.focus({ preventScroll: true }); }, 350);
      });
    }
    var openRoom = byId('open-room-settings');
    if (openRoom) {
      openRoom.textContent = '⚙ قوانین و تنظیمات کامل';
    }
    syncFactionMirror();
  }

  /* ------------------------------------------------------------- wiring */
  var baseRefreshLobbyUI = refreshLobbyUI;
  refreshLobbyUI = function () {
    var result = baseRefreshLobbyUI.apply(this, arguments);
    try {
      renderCommanderCard();
      syncFactionMirror();
    } catch (error) { console.warn('[interface-v4 lobby]', error); }
    return result;
  };

  consolidateOldSettings();
  buildSettingsPlayerCard();
  try { renderCommanderCard(); } catch (_) {}

  var stored = null;
  try { stored = localStorage.getItem(NAME_KEY); } catch (_) {}
  if (stored) applyName(stored);
  else applyName(byId('input-callsign') ? byId('input-callsign').value : GameState.callsign);

  var simpleFaction = byId('simple-faction');
  if (simpleFaction) simpleFaction.addEventListener('change', syncFactionMirror);

  window.OrigamiInterfaceV4 = {
    refresh: function () { try { updateBoard(); updateMarkers(); } catch (_) {} },
    state: function () {
      return { camera: !!activeCamera, markers: markers.size, board: board.dataset.phase, commanders: Object.assign({}, TacticalOrders.commanders), autoBot: Object.assign({}, TacticalOrders.autoBot) };
    }
  };

  var lastBoard = 0;
  function loop(now) {
    if (now - lastBoard > 180) {
      lastBoard = now;
      try { updateBoard(); } catch (error) { console.warn('[interface-v4 board]', error); }
      try { commanderChipTick(); } catch (_) {}
    }
    try { updateMarkers(); } catch (error) { console.warn('[interface-v4 markers]', error); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
