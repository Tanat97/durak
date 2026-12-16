/* Durak — interfeys, lobbi və oyun axını */
(function () {
  'use strict';
  const E = window.DurakEngine, Bot = window.DurakBot, Net = window.DurakNet;
  const $ = (s) => document.querySelector(s);
  const DIFF_TXT = { easy: 'Asan', medium: 'Orta', hard: 'Çətin' };
  const BOT_NAMES = ['Elvin', 'Aysel', 'Murad', 'Nərmin', 'Rauf', 'Leyla', 'Tural', 'Günay', 'Orxan', 'Səbinə'];
  const TEAM_TXT = ['Qırmızı', 'Mavi'];
  // Oyun sürəti: bot gedişləri arası fasilə və raund sonunda masanın görünmə müddəti (ms)
  const SPEEDS = {
    slow: { bot: 2300, hold: 2400, label: '🐢 Yavaş' },
    normal: { bot: 1500, hold: 1700, label: '🚶 Normal' },
    fast: { bot: 800, hold: 900, label: '🐇 Sürətli' },
  };
  const FX_F = { slow: 1.4, normal: 1, fast: 0.6 }; // animasiya sürəti əmsalı
  let speed = SPEEDS[localStorage.getItem('durak-speed')] ? localStorage.getItem('durak-speed') : 'normal';

  const App = {
    role: null, // 'local' | 'host' | 'client'
    name: '', lobby: null, st: null, view: null,
    peer: null, conns: new Map(), conn: null, myId: null, code: null,
    sel: null, botTimer: null, started: false, mySeat: 0,
  };

  /* ---------- köməkçilər ---------- */
  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  }
  let toastT;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('on'), 2200);
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function myName() {
    const v = $('#nameInput').value.trim().slice(0, 14) || 'Oyunçu';
    localStorage.setItem('durak-name', v);
    return v;
  }
  function botName() {
    const used = new Set(App.lobby.seats.map((s) => s.name));
    const free = BOT_NAMES.filter((n) => !used.has(n + ' 🤖'));
    return (free.length ? free[Math.floor(Math.random() * free.length)] : 'Bot' + App.lobby.seats.length) + ' 🤖';
  }

  function cardHTML(c, extra = '') {
    if (!c) return `<div class="card back ${extra}"></div>`;
    const red = c.s === 'H' || c.s === 'D' ? ' red' : '';
    const r = E.RANK_TXT[c.r], s = E.SUIT_SYM[c.s];
    return `<div class="card${red} ${extra}" data-id="${c.id}">
      <span class="tl">${r}<br>${s}</span><span class="mid">${s}</span><span class="br">${r}<br>${s}</span></div>`;
  }

  /* ---------- MENYU ---------- */
  $('#nameInput').value = localStorage.getItem('durak-name') || '';
  const roomParam = new URLSearchParams(location.search).get('room');
  if (roomParam) $('#codeInput').value = roomParam.toUpperCase();

  $('#btnBots').onclick = () => {
    App.role = 'local';
    App.lobby = { mode: 'solo', seats: [{ name: myName(), kind: 'host' }] };
    App.lobby.seats.push({ name: botName(), kind: 'bot', diff: 'medium' });
    openLobby();
  };
  $('#btnCreate').onclick = () => {
    if (!window.Peer) return toast('Onlayn kitabxana yüklənmədi — internet bağlantısını yoxla');
    App.role = 'host';
    App.lobby = { mode: 'solo', seats: [{ name: myName(), kind: 'host' }] };
    openLobby();
    $('#netStatus').textContent = 'Serverə bağlanır…';
    App.peer = Net.host({
      onOpen: (code) => {
        App.code = code;
        $('#roomCode').textContent = code;
        $('#netStatus').textContent = 'Hazırdır. Kodu dostlarına göndər!';
      },
      onConn: (conn) => { conn._last = Date.now(); },
      onData: hostOnData,
      onClose: hostOnClose,
      onError: (e) => { $('#netStatus').textContent = 'Xəta: ' + (e.type || e.message); },
    });
  };
  $('#btnJoin').onclick = () => {
    const code = $('#codeInput').value.trim().toUpperCase();
    if (code.length !== 5) return toast('5 simvollu otaq kodunu yaz');
    if (!window.Peer) return toast('Onlayn kitabxana yüklənmədi — internet bağlantısını yoxla');
    App.role = 'client';
    App.code = code;
    App.lobby = { mode: 'solo', seats: [] };
    openLobby();
    $('#netStatus').textContent = 'Otağa qoşulur…';
    const name = myName();
    App.peer = Net.join(code, {
      onOpen: (conn, peer) => {
        App.conn = conn;
        App.myId = peer.id;
        conn.send({ type: 'join', name });
        $('#netStatus').textContent = 'Qoşuldu. Hostun başlamasını gözlə…';
      },
      onData: clientOnData,
      onClose: () => { if (App.role === 'client') { toast('Hostla əlaqə kəsildi'); leave(); } },
      onError: (e) => {
        if (App.conn && App.conn.open) { toast('Bağlantı xətası: ' + e.type); return; } // artıq qoşuluruq
        toast(e.type === 'peer-unavailable' ? 'Otaq tapılmadı' : 'Bağlantı xətası: ' + e.type);
        leave();
      },
    });
  };
  $('#btnRules').onclick = $('#btnRules2').onclick = () => $('#rules').classList.remove('hidden');
  $('#btnCloseRules').onclick = () => $('#rules').classList.add('hidden');
  const showSpeed = () => { $('#btnSpeed').textContent = SPEEDS[speed].label; };
  showSpeed();
  $('#btnSpeed').onclick = () => {
    const keys = Object.keys(SPEEDS);
    speed = keys[(keys.indexOf(speed) + 1) % keys.length];
    localStorage.setItem('durak-speed', speed);
    showSpeed();
    toast('Sürət: ' + SPEEDS[speed].label);
    if (App.st && App.role !== 'client') scheduleBots();
  };

  // Raund-sonu göstərişi, animasiya və seçim vəziyyətini sıfırla
  function resetBoard() {
    clearTimeout(App.holdTimer);
    Object.assign(App, { held: null, holdUntil: 0, shown: null, sel: null, fxInit: false, fxRound: null, fxLast: null });
    App.incoming = new Map();
    const fx = $('#fx');
    if (fx) fx.innerHTML = '';
  }
  function leave() {
    clearTimeout(App.botTimer);
    resetBoard();
    if (App.peer) { try { App.peer.destroy(); } catch (_) { /* ignore */ } }
    Object.assign(App, { role: null, lobby: null, st: null, view: null, peer: null, conn: null, code: null, sel: null, started: false, lastHost: null });
    App.conns = new Map();
    $('#overlay').classList.add('hidden');
    show('menu');
  }

  /* ---------- LOBBİ ---------- */
  function openLobby() {
    show('lobby');
    const online = App.role !== 'local';
    $('#roomInfo').classList.toggle('hidden', !online);
    $('#roomCode').textContent = App.code || '-----';
    $('#lobbyTitle').textContent = online ? 'Onlayn otaq' : 'Botlara qarşı';
    renderLobby();
  }
  function lobbyError() {
    const L = App.lobby, k = L.seats.length;
    if (k < 2) return 'Ən azı 2 oyunçu lazımdır';
    if (L.mode === 'team' && k !== 4 && k !== 6) return 'Komanda rejimi üçün 4 və ya 6 oyunçu lazımdır';
    return '';
  }
  function renderLobby() {
    const L = App.lobby;
    if (!L) return;
    const isHost = App.role !== 'client';
    document.querySelectorAll('#modeRow .chip').forEach((b) => {
      b.classList.toggle('on', b.dataset.mode === L.mode);
      b.disabled = !isHost;
    });
    if (L.transfer === undefined) L.transfer = true;
    document.querySelectorAll('#transferRow .chip').forEach((b) => {
      b.classList.toggle('on', (b.dataset.tr === '1') === L.transfer);
      b.disabled = !isHost;
    });
    $('#transferHint').textContent = !L.transfer ? 'Perevod olmadan klassik atmalı durak.'
      : L.seats.length === 2 ? '2 nəfərlik oyunda perevod olmur.'
      : L.mode === 'team' ? 'Hücuma başlayanın komanda yoldaşına perevod olmur — növbə öz komandanın növbəti oyunçusuna keçir.'
      : 'Müdafiəçi eyni dəyərli kartla hücumu növbəti oyunçuya ötürə bilər.';
    $('#modeHint').textContent = L.mode === 'team'
      ? 'Komandalar çarpaz oturur: 1-3-5 Qırmızı, 2-4-6 Mavi. Yerləri ↑ ilə dəyiş.'
      : 'Hər kəs özü üçün oynayır. 2–6 oyunçu.';
    $('#seatList').innerHTML = L.seats.map((s, i) => {
      const team = L.mode === 'team' ? `<span class="team t${i % 2}">${TEAM_TXT[i % 2]}</span>` : '';
      const kind = s.kind === 'bot' ? `<span class="tagc">Bot · ${DIFF_TXT[s.diff]}</span>`
        : s.kind === 'host' ? '<span class="tagc host">Host</span>' : '<span class="tagc">Oyunçu</span>';
      const me = (App.role === 'client' ? s.cid === App.myId : s.kind === 'host') ? ' <b>(sən)</b>' : '';
      const ctrl = isHost ? `<span class="ctrl">
          ${i > 0 ? `<button data-up="${i}" title="Yuxarı">↑</button>` : ''}
          ${s.kind === 'bot' ? `<button data-diff="${i}" title="Çətinliyi dəyiş">⚙</button>` : ''}
          ${s.kind !== 'host' ? `<button data-del="${i}" title="Sil">✕</button>` : ''}
        </span>` : '';
      return `<li>${i + 1}. ${esc(s.name)}${me} ${kind} ${team} ${ctrl}</li>`;
    }).join('');
    $('#botRow').classList.toggle('hidden', !isHost);
    $('#btnStart').classList.toggle('hidden', !isHost);
    const err = lobbyError();
    $('#lobbyMsg').textContent = isHost ? err : '';
    $('#btnStart').disabled = !!err;
    $('#btnAddBot').disabled = L.seats.length >= 6;
    if (App.role === 'host') broadcastLobby();
  }
  document.querySelectorAll('#modeRow .chip').forEach((b) => {
    b.onclick = () => { App.lobby.mode = b.dataset.mode; renderLobby(); };
  });
  document.querySelectorAll('#transferRow .chip').forEach((b) => {
    b.onclick = () => { App.lobby.transfer = b.dataset.tr === '1'; renderLobby(); };
  });
  $('#btnAddBot').onclick = () => {
    if (App.lobby.seats.length >= 6) return;
    App.lobby.seats.push({ name: botName(), kind: 'bot', diff: $('#botDiff').value });
    renderLobby();
  };
  $('#seatList').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b || App.role === 'client') return;
    const S = App.lobby.seats;
    if (b.dataset.up) { const i = +b.dataset.up; [S[i - 1], S[i]] = [S[i], S[i - 1]]; }
    if (b.dataset.del) {
      const i = +b.dataset.del;
      const s = S[i];
      if (s.kind === 'human') { const c = App.conns.get(s.cid); if (c) { c.send({ type: 'kicked' }); setTimeout(() => c.close(), 200); } }
      S.splice(i, 1);
    }
    if (b.dataset.diff) {
      const s = S[+b.dataset.diff];
      s.diff = { easy: 'medium', medium: 'hard', hard: 'easy' }[s.diff];
    }
    renderLobby();
  };
  $('#btnLeaveLobby').onclick = leave;
  $('#btnCopy').onclick = () => {
    const url = location.origin + location.pathname + '?room=' + App.code;
    navigator.clipboard.writeText(url).then(() => toast('Link kopyalandı'), () => toast(url));
  };
  $('#btnStart').onclick = startGame;

  /* ---------- HOST şəbəkə ---------- */
  // Bağlantı nəzarəti: brauzer bağlananda WebRTC "close" hadisəsi gecikə bilər
  setInterval(() => {
    const now = Date.now();
    if (App.role === 'host') {
      for (const c of [...App.conns.values()]) {
        if (now - (c._last || now) > 60000) { hostOnClose(c); try { c.close(); } catch (_) { /* ignore */ } }
        else if (c.open) c.send({ type: 'ping' });
      }
    } else if (App.role === 'client' && App.conn) {
      if (App.conn.open) App.conn.send({ type: 'ping' });
      if (App.lastHost && now - App.lastHost > 70000) { toast('Hostla əlaqə kəsildi'); leave(); }
    }
  }, 3000);

  function hostOnData(conn, msg) {
    if (!msg || typeof msg !== 'object') return;
    conn._last = Date.now();
    if (msg.type === 'ping') return;
    if (msg.type === 'join') {
      if (App.started) { conn.send({ type: 'reject', msg: 'Oyun artıq başlayıb' }); return; }
      if (App.lobby.seats.length >= 6) { conn.send({ type: 'reject', msg: 'Otaq doludur' }); return; }
      App.conns.set(conn.peer, conn);
      App.lobby.seats.push({ name: String(msg.name || 'Oyunçu').slice(0, 14), kind: 'human', cid: conn.peer });
      toast(`${msg.name} qoşuldu`);
      renderLobby();
    } else if (msg.type === 'act') {
      if (!App.st) return;
      const idx = App.lobby.seats.findIndex((s) => s.cid === conn.peer);
      if (idx < 0) return;
      const err = E.apply(App.st, idx, msg.act);
      if (err) conn.send({ type: 'err', msg: err });
      else afterChange();
    }
  }
  function hostOnClose(conn) {
    if (!App.conns.has(conn.peer)) return;
    App.conns.delete(conn.peer);
    const idx = App.lobby.seats.findIndex((s) => s.cid === conn.peer);
    if (idx < 0) return;
    const s = App.lobby.seats[idx];
    if (App.started && App.st) {
      s.kind = 'bot'; s.diff = 'medium'; s.cid = null; s.name += ' 🤖';
      const p = App.st.players[idx];
      p.isBot = true; p.diff = 'medium'; p.name = s.name;
      toast(`${s.name} çıxdı — yerini bot tutdu`);
      afterChange();
    } else {
      App.lobby.seats.splice(idx, 1);
      toast(`${s.name} çıxdı`);
      renderLobby();
    }
  }
  function broadcastLobby() {
    for (const c of App.conns.values()) if (c.open) c.send({ type: 'lobby', lobby: App.lobby });
  }
  function broadcastState() {
    App.lobby.seats.forEach((s, i) => {
      if (s.kind !== 'human') return;
      const c = App.conns.get(s.cid);
      if (c && c.open) c.send({ type: 'state', view: E.viewFor(App.st, i) });
    });
  }

  /* ---------- CLIENT şəbəkə ---------- */
  function clientOnData(msg) {
    if (!msg || typeof msg !== 'object') return;
    App.lastHost = Date.now();
    if (msg.type === 'ping') return;
    if (msg.type === 'lobby') {
      App.lobby = msg.lobby;
      if (!App.view || !App.started) { show('lobby'); renderLobby(); }
    } else if (msg.type === 'state') {
      App.started = true;
      const prev = App.view;
      if (prev && (msg.view.round < prev.round || (prev.over && !msg.view.over))) resetBoard(); // yeni oyun
      App.view = msg.view;
      if (!prev || prev.round !== App.view.round || prev.over !== App.view.over) App.sel = null;
      show('game');
      render();
    } else if (msg.type === 'err') toast(msg.msg);
    else if (msg.type === 'reject') { toast(msg.msg); leave(); }
    else if (msg.type === 'kicked') { toast('Host səni otaqdan çıxardı'); leave(); }
  }

  /* ---------- OYUN axını (host/local) ---------- */
  function startGame() {
    if (lobbyError()) return;
    App.started = true;
    resetBoard();
    App.mySeat = Math.max(0, App.lobby.seats.findIndex((s) => s.kind === 'host'));
    App.st = E.createGame(App.lobby.seats.map((s) => ({ name: s.name, isBot: s.kind === 'bot', diff: s.diff })),
      App.lobby.mode, { transfer: App.lobby.transfer !== false });
    show('game');
    afterChange();
  }
  function afterChange() {
    App.view = E.viewFor(App.st, App.mySeat);
    render();
    if (App.role === 'host') broadcastState();
    scheduleBots();
  }
  function scheduleBots() {
    clearTimeout(App.botTimer);
    if (!App.st || App.st.over) return;
    // raund sonu göstərilərkən botlar gözləyir
    const wait = Math.max(SPEEDS[speed].bot, (App.holdUntil || 0) - Date.now() + 600);
    App.botTimer = setTimeout(botTick, wait);
  }
  function botTick() {
    const st = App.st;
    if (!st || st.over) return;
    const N = st.players.length;
    const order = [st.attacker, st.defender];
    for (let k = 1; k < N; k++) order.push((st.attacker + k) % N);
    const seen = new Set();
    for (const i of order) {
      if (seen.has(i)) continue;
      seen.add(i);
      if (!st.players[i].isBot) continue;
      const act = Bot.decide(st, i);
      if (!act) continue;
      const err = E.apply(st, i, act);
      if (!err) { afterChange(); return; }
      console.warn('bot xətası', err, act);
    }
  }
  function doAction(act) {
    App.sel = null;
    if (App.role === 'client') { if (App.conn) App.conn.send({ type: 'act', act }); return; }
    const err = E.apply(App.st, App.mySeat, act);
    if (err) { toast(err); render(); } else afterChange();
  }

  /* ---------- RENDER ---------- */
  function statusText(v) {
    const me = v.me, P = v.players;
    const nm = (i) => (i === me ? 'Sən' : P[i].name);
    if (v.over) return '';
    if (P[me] && P[me].out) return 'Sən kartlarını bitirdin ✔ Oyunun sonunu gözlə';
    const und = v.table.some((x) => !x.d);
    if (v.table.length === 0) return v.attacker === me ? '⚔ Sənin hücumun — kartı masaya sürüşdür' : `${nm(v.attacker)} hücum edir…`;
    if (me === v.defender) {
      if (v.taking) return 'Götürürsən… rəqiblər əlavə kart ata bilər';
      if (und) {
        const canTr = E.legalTransfers(v, me).length > 0;
        if (App.sel) return canTr && E.legalTransfers(v, me).some((c) => c.id === App.sel)
          ? 'Vurmaq üçün masadakı kartı seç və ya "Perevod" bas' : 'Masada vuracağın kartı seç';
        return canTr ? '🛡 Vur, Götür və ya eyni dəyərli kartla Perevod et ↪'
          : '🛡 Kartını vuracağın kartın üstünə sürüşdür və ya Götür';
      }
      return 'Hamısını vurdun! Rəqiblər qərar verir…';
    }
    const canAtk = E.legalAttacks(v, me).length > 0, canP = E.canPass(v, me);
    if (v.taking) return canP ? `${nm(v.defender)} götürür — əlavə at və ya "Bitdi"` : `${nm(v.defender)} götürür…`;
    if (und) return `${nm(v.defender)} müdafiə edir…` + (canAtk ? ' (əlavə ata bilərsən)' : '');
    if (canP) return canAtk ? 'Əlavə kart at və ya "Bitdi" bas' : '"Bitdi" bas';
    return 'Gözlə…';
  }

  function render() {
    const v = App.view;
    if (!v) return;
    const me = v.me, N = v.players.length;
    // Yenidən çəkməzdən əvvəl köhnə mövqeləri yadda saxla (kartların uçuşu üçün)
    const deckEl = document.querySelector('#deckStack .card') || document.querySelector('#trumpCard .card');
    const deckRect = deckEl ? deckEl.getBoundingClientRect() : null;
    const handRects = new Map();
    document.querySelectorAll('#hand .card').forEach((c) => handRects.set(c.dataset.id, c.getBoundingClientRect()));
    if (!App.incoming) App.incoming = new Map();
    $('#modeBadge').textContent = (v.mode === 'team' ? '👥 Komanda' : '👤 Tək') + (v.transfer ? ' · Perevod' : '') + ` · Raund ${v.round}`;
    const trCards = E.legalTransfers(v, me);
    const trIds = new Set(trCards.map((c) => c.id));
    // köhnəlmiş seçimi sil (kart artıq oynana bilmirsə)
    if (App.sel && !E.legalDefends(v, me).some((o) => o.card.id === App.sel) && !trIds.has(App.sel)) App.sel = null;

    // Rəqiblər — oturma sırası ilə qövs üzərində
    const others = [];
    for (let k = 1; k < N; k++) others.push((me + k) % N);
    $('#opponents').innerHTML = others.map((i, k) => {
      const t = (k + 1) / (others.length + 1);
      const x = 50 - 44 * Math.cos(Math.PI * t);
      const y = 62 - 52 * Math.sin(Math.PI * t);
      return `<div class="opp" data-p="${i}" style="left:${x}%;top:${y}%">${playerBox(v, i)}</div>`;
    }).join('');

    // Dəstə və koz
    $('#trumpCard').innerHTML = v.deckCount > 0 ? cardHTML(v.trumpCard, 'trump') : `<div class="trump-ghost">${E.SUIT_SYM[v.trump]}</div>`;
    $('#deckStack').innerHTML = v.deckCount > 1 ? cardHTML(null, 'deck') : '';
    $('#deckCount').textContent = v.deckCount ? `Dəstə: ${v.deckCount}` : 'Dəstə bitdi';
    $('#trumpCard').classList.toggle('red', v.trump === 'H' || v.trump === 'D');
    $('#discardStack').innerHTML = v.discardCount ? cardHTML(null, 'discard') : '';
    $('#discardCount').textContent = v.discardCount ? `Bitə: ${v.discardCount}` : '';

    // Masa
    const defOpts = me === v.defender ? E.legalDefends(v, me) : [];
    const selSlots = App.sel ? defOpts.filter((o) => o.card.id === App.sel).map((o) => o.slot) : [];
    const prevShown = App.shown || new Set();
    App.shown = new Set();
    const fresh = (c) => { App.shown.add(c.id); return prevShown.has(c.id) ? '' : ' fresh'; };

    // ---- Kart hərəkətləri: raund sonu (götürmə / bitə + dəstədən çəkmə) və ilk paylama ----
    const F = FX_F[speed];
    const lr = v.lastRound;
    let fxPlan = null;
    const now = Date.now();
    if (!App.fxInit) {
      App.fxInit = true;
      App.fxRound = lr ? lr.n : null;
      App.fxLast = v.last ? v.last.v : null;
      if (v.round === 1 && !lr && !v.table.length && v.discardCount === 0) {
        // ilk paylama: hər oyunçuya növbə ilə 6 kart
        const seq = [];
        const handIds = v.hand.map((c) => c.id);
        for (let k = 0; k < 6; k++) for (let j = 1; j <= N; j++) {
          const p = (me + j) % N;
          seq.push({ p, id: p === me ? handIds[k] : null });
        }
        const step = 55 * F, dur = 420 * F;
        seq.forEach((d, k) => { d.at = k * step; if (d.id) App.incoming.set(d.id, now + d.at + dur); });
        fxPlan = { kind: 'deal', seq, step, dur };
        App.held = { note: '' };
        App.holdUntil = now + seq.length * step + dur + 200;
      }
    } else if (lr && lr.n !== App.fxRound) {
      App.fxRound = lr.n;
      // masanı son vəziyyəti ilə çək və kartların yerini ölç
      $('#tableCards').innerHTML = lr.table.map((x) => `<div class="pair">${cardHTML(x.a, 'atk')}${x.d ? cardHTML(x.d, 'def') : ''}</div>`).join('');
      const srcs = [...document.querySelectorAll('#tableCards .card')].map((el) => ({ html: el.outerHTML, r: el.getBoundingClientRect(), id: el.dataset.id }));
      const pause = 450 * F, durFly = 650 * F, step = 120 * F, dur = 480 * F;
      // götürən mənəmsə — kartlar əlimdə uçuş bitəndə görünsün
      if (lr.took && lr.defender === me) srcs.forEach((x, k) => App.incoming.set(x.id, now + pause + k * 45 + durFly));
      const tDraw = pause + durFly * 0.7;
      const seq = [];
      let k = 0;
      for (const d of lr.draws) for (let m = 0; m < d.n; m++) {
        const id = d.p === me ? lr.myDrawn[m] : null;
        const trump = d.p === lr.trumpTo && m === d.n - 1;
        const at = tDraw + k * step;
        seq.push({ p: d.p, id, trump, at });
        if (id) App.incoming.set(id, now + at + dur);
        k++;
      }
      fxPlan = { kind: 'round', srcs, lr, pause, durFly, seq, dur, deckRect };
      App.held = {
        bita: !lr.took,
        note: lr.took ? `✋ ${lr.defender === me ? 'Sən götürdün' : esc(v.players[lr.defender].name) + ' götürdü'}` : '✔ Bitə!',
      };
      App.holdUntil = now + Math.max(SPEEDS[speed].hold, tDraw + seq.length * step + dur + 250);
    }
    if (App.held && App.holdUntil > now) {
      clearTimeout(App.holdTimer);
      App.holdTimer = setTimeout(render, App.holdUntil - now + 20);
    }
    if (v.table.length) App.holdUntil = Math.min(App.holdUntil || 0, now); // yeni hücum — gözləmə bitdi
    const holding = !!App.held && now < App.holdUntil && !v.table.length;
    if (!holding) App.held = null;

    $('#tableCards').innerHTML = holding
      ? (App.held.note ? `<div class="round-note${App.held.bita ? '' : ' took'}">${App.held.note}</div>` : '')
      : v.table.length
      ? v.table.map((x, k) => `<div class="pair${selSlots.includes(k) ? ' target' : ''}" data-slot="${k}">
          ${cardHTML(x.a, 'atk' + fresh(x.a))}${x.d ? cardHTML(x.d, 'def' + fresh(x.d)) : ''}</div>`).join('')
      : `<div class="table-empty">${v.over ? '' : 'Masa boşdur'}</div>`;
    $('#tableCards').classList.toggle('taking', v.taking);

    // Mənim panelim
    $('#meInfo').innerHTML = me >= 0 ? playerBox(v, me, true) : '';
    $('#status').textContent = statusText(v);
    const canTake = E.canTake(v, me), canPass = E.canPass(v, me);
    $('#btnTake').classList.toggle('hidden', !canTake);
    $('#btnPass').classList.toggle('hidden', !canPass);
    $('#btnPass').textContent = v.taking ? 'Bəsdir' : 'Bitdi';
    $('#btnTransfer').classList.toggle('hidden', !trCards.length);

    // Əl
    const atk = new Set(E.legalAttacks(v, me).map((c) => c.id));
    const def = new Set(defOpts.map((o) => o.card.id));
    const myTurn = atk.size > 0 || def.size > 0 || trIds.size > 0;
    const hand = v.hand;
    const handW = $('#hand').clientWidth || window.innerWidth;
    const cw = ($('#hand .card') || {}).offsetWidth || 70;
    const need = hand.length > 1 ? 1 - (handW - 20 - cw) / ((hand.length - 1) * cw) : 0;
    $('#hand').style.setProperty('--ov', Math.min(0.75, Math.max(0.12, need)).toFixed(3));
    $('#hand').innerHTML = hand.map((c) => {
      const playable = atk.has(c.id) || def.has(c.id) || trIds.has(c.id);
      const inc = (App.incoming.get(c.id) || 0) > Date.now() ? 'incoming' : '';
      const cls = [playable ? 'play' : (myTurn ? 'dim' : ''), App.sel === c.id ? 'sel' : '', c.s === v.trump ? 'is-trump' : '', inc].join(' ');
      return cardHTML(c, cls);
    }).join('');

    // Jurnal
    $('#logBox').innerHTML = v.log.slice(-3).map((l) => `<div>${esc(l)}</div>`).join('');

    // Animasiyaları başlat (bütün elementlər artıq yerindədir)
    if (fxPlan) runFx(fxPlan, v);
    // Masaya yeni qoyulan kart oynayanın yerindən uçub gəlsin
    if (v.last && v.last.v !== App.fxLast) {
      App.fxLast = v.last.v;
      const el = document.querySelector(`#tableCards .card[data-id="${v.last.id}"]`);
      let from = null;
      if (v.last.p !== me) from = playerRect(v.last.p, me);
      else if (Date.now() - App.dragEnd > 400) from = handRects.get(v.last.id) || null;
      if (el && from) flyIn(el, from, F);
    }

    // Nəticə
    if (v.over && !holding) showResult(v);
    else $('#overlay').classList.add('hidden');
  }

  /* ---------- uçan kartlar ---------- */
  function playerRect(p, me) {
    const el = p === me ? $('#hand') : document.querySelector(`.opp[data-p="${p}"] .pbox`);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (p !== me) return r;
    // öz əlim: əlin ortasına
    const w = Math.min(r.width, 120);
    return { left: r.left + r.width / 2 - w / 2, top: r.top, width: w, height: r.height };
  }
  function fly(html, from, to, o) {
    if (!from || !to) { if (o.done) o.done(); return; }
    const box = document.createElement('div');
    box.innerHTML = html.trim();
    const el = box.firstElementChild;
    ['fresh', 'play', 'dim', 'sel', 'dragging', 'incoming', 'atk', 'def'].forEach((c) => el.classList.remove(c));
    el.classList.add('flyer');
    const w = o.w || from.width, h = o.h || from.height;
    Object.assign(el.style, { left: from.left + from.width / 2 - w / 2 + 'px', top: from.top + from.height / 2 - h / 2 + 'px', width: w + 'px', height: h + 'px' });
    $('#fx').appendChild(el);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const anim = el.animate([
      { transform: `translate(0px,0px) rotate(${o.rot0 || 0}deg) scale(1)`, opacity: 1 },
      { transform: `translate(${dx}px,${dy}px) rotate(${o.rot || 0}deg) scale(${o.scale || 1})`, opacity: o.fade ? 0.15 : 1 },
    ], { duration: o.dur, delay: o.delay || 0, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'both' });
    anim.onfinish = () => { el.remove(); if (o.done) o.done(); };
  }
  // Masadakı kartı başqa yerdən gəlirmiş kimi göstər
  function flyIn(el, from, F) {
    const r = el.getBoundingClientRect();
    const end = getComputedStyle(el).transform;
    const dx = from.left + from.width / 2 - (r.left + r.width / 2);
    const dy = from.top + from.height / 2 - (r.top + r.height / 2);
    el.classList.remove('fresh');
    el.style.zIndex = 5;
    el.animate([
      { transform: `translate(${dx}px,${dy}px) scale(.55)`, opacity: 0.4 },
      { transform: end === 'none' ? 'none' : end, opacity: 1 },
    ], { duration: 420 * F, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => { el.style.zIndex = ''; };
  }
  function cardSize() {
    const c = document.querySelector('#hand .card') || document.querySelector('.deck-area .card');
    const r = c ? c.getBoundingClientRect() : { width: 70, height: 100 };
    return { w: r.width, h: r.height };
  }
  function revealIncoming(id) {
    App.incoming.delete(id);
    const el = document.querySelector(`#hand .card[data-id="${id}"]`);
    if (el) el.classList.remove('incoming');
  }
  function runFx(plan, v) {
    const me = v.me;
    const { w, h } = cardSize();
    const deck = plan.deckRect || (document.querySelector('.deck-area') || {}).getBoundingClientRect?.();
    if (plan.kind === 'round') {
      const lr = plan.lr;
      const disc = document.querySelector('.discard-area');
      const target = lr.took ? playerRect(lr.defender, me) : disc && disc.getBoundingClientRect();
      const handTarget = (id) => {
        const el = lr.took && lr.defender === me ? document.querySelector(`#hand .card[data-id="${id}"]`) : null;
        return el ? el.getBoundingClientRect() : target;
      };
      plan.srcs.forEach((s, k) => fly(s.html, s.r, handTarget(s.id), {
        delay: plan.pause + k * 45, dur: plan.durFly,
        rot: lr.took ? 0 : 200 + k * 7, scale: lr.took ? (lr.defender !== me ? 0.45 : 1) : 0.9,
        fade: lr.took && lr.defender !== me,
        done: lr.took && lr.defender === me ? () => revealIncoming(s.id) : null,
      }));
    }
    for (const d of plan.seq) {
      let to;
      if (d.p === me && d.id) {
        const el = document.querySelector(`#hand .card[data-id="${d.id}"]`);
        to = el ? el.getBoundingClientRect() : playerRect(me, me);
      } else to = playerRect(d.p, me);
      const html = d.trump ? cardHTML(v.trumpCard) : cardHTML(null);
      fly(html, deck, to, {
        delay: d.at, dur: plan.dur, w, h,
        scale: d.p === me ? 1 : 0.45, fade: d.p !== me, rot0: d.trump ? 90 : 0,
        done: d.id ? () => revealIncoming(d.id) : null,
      });
    }
  }

  function playerBox(v, i, isMe) {
    const p = v.players[i];
    const roles = [];
    if (!v.over && !p.out) {
      if (i === v.attacker) roles.push('<span class="role atk">⚔ Hücum</span>');
      if (i === v.defender) roles.push(`<span class="role def">🛡 ${v.taking ? 'Götürür' : 'Müdafiə'}</span>`);
      if (v.passed.includes(i)) roles.push('<span class="role pass">✓ Bitdi</span>');
    }
    if (p.out) roles.push('<span class="role out">Çıxdı ✔</span>');
    const team = v.mode === 'team' ? ` t${p.team}` : '';
    const diff = p.isBot ? `<small>${DIFF_TXT[p.diff]}</small>` : '';
    const backs = isMe ? '' : `<div class="mini-hand">${Array.from({ length: Math.min(p.count, 12) }, () => '<i></i>').join('')}</div>`;
    const active = !v.over && (i === v.defender ? !v.taking && v.table.some((x) => !x.d) : (i === v.attacker && v.table.length === 0));
    return `<div class="pbox${team}${active ? ' active' : ''}${p.out ? ' gone' : ''}">
      <div class="avatar">${p.isBot ? '🤖' : esc(p.name[0] || '?').toUpperCase()}</div>
      <div class="pinfo"><b>${esc(isMe ? p.name + ' (sən)' : p.name)}</b> ${diff}
        <div class="cnt">🂠 ${p.count}</div></div>
      <div class="roles">${roles.join('')}</div>${backs}</div>`;
  }

  function showResult(v) {
    const me = v.me, R = v.result || {};
    let title, text;
    if (R.draw) { title = '🤝 Heç-heçə!'; text = 'Hamı eyni anda kartlarını bitirdi.'; }
    else if (v.mode === 'team') {
      const myTeam = v.players[me].team;
      const lost = R.loserTeam === myTeam;
      title = lost ? '😅 Komandanız uduzdu' : '🏆 Komandanız qalib gəldi!';
      text = `${TEAM_TXT[R.loserTeam]} komanda durak oldu (${R.losers.map((i) => esc(v.players[i].name)).join(', ')}).`;
    } else {
      const lost = R.loser === me;
      title = lost ? '😅 Sən DURAK oldun!' : '🏆 Qalib gəldin!';
      text = lost ? 'Növbəti dəfə daha yaxşı olacaq.' : `${esc(v.players[R.loser].name)} durak oldu.`;
    }
    $('#resultTitle').textContent = title;
    $('#resultText').innerHTML = text;
    $('#finishList').innerHTML = v.finish.map((i) => `<li>${esc(v.players[i].name)}</li>`).join('');
    $('#btnAgain').classList.toggle('hidden', App.role === 'client');
    if (App.role === 'client') $('#resultText').innerHTML += '<br><span class="muted">Hostun yeni oyuna başlamasını gözlə.</span>';
    $('#overlay').classList.remove('hidden');
  }

  /* ---------- oyun idarəsi ---------- */
  /* ---------- sürüşdür-qoy (drag & drop) ---------- */
  let drag = null;
  App.dragEnd = 0;

  // Kart buraxılan nöqtəyə görə hansı hərəkətin ediləcəyini tapır
  function dropAction(x, y, id) {
    const v = App.view;
    if (!v || v.over) return null;
    const me = v.me;
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    const zone = el.closest('.center') || el.closest('#tableCards');
    const pairEl = el.closest('.pair');
    if (me === v.defender && !v.taking) {
      const opts = E.legalDefends(v, me).filter((o) => o.card.id === id);
      if (pairEl) {
        const o = opts.find((q) => q.slot === +pairEl.dataset.slot);
        if (o) return { t: 'defend', id, slot: o.slot };
      }
      // kartın üstünə yox, masaya buraxılıb — perevod
      if (zone && E.legalTransfers(v, me).some((c) => c.id === id)) return { t: 'transfer', id };
      if (zone && opts.length) {
        // ən yaxın vurula bilən karta qoy
        let best = opts[0], bd = Infinity;
        for (const o of opts) {
          const p = document.querySelector(`.pair[data-slot="${o.slot}"]`);
          if (!p) continue;
          const r = p.getBoundingClientRect();
          const d = Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y);
          if (d < bd) { bd = d; best = o; }
        }
        return { t: 'defend', id, slot: best.slot };
      }
    }
    if (zone && E.legalAttacks(v, me).some((c) => c.id === id)) return { t: 'attack', id };
    return null;
  }
  function clearDropHints() {
    document.querySelectorAll('.drop-hot').forEach((n) => n.classList.remove('drop-hot'));
    $('#tableCards').classList.remove('drop-transfer');
  }

  $('#hand').addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.card');
    if (!el || !el.classList.contains('play') || !App.view || App.view.over) return;
    if (e.button !== undefined && e.button !== 0) return;
    drag = { el, id: el.dataset.id, x0: e.clientX, y0: e.clientY, ghost: null, pid: e.pointerId };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 8) return;
      const r = drag.el.getBoundingClientRect();
      const g = drag.el.cloneNode(true);
      g.classList.remove('play', 'sel', 'dim');
      g.classList.add('ghost');
      g.style.width = r.width + 'px';
      g.style.height = r.height + 'px';
      document.body.appendChild(g);
      drag.ghost = g;
      drag.ox = drag.x0 - r.left;
      drag.oy = drag.y0 - r.top;
      drag.el.classList.add('dragging');
      document.body.classList.add('is-dragging');
    }
    e.preventDefault();
    drag.ghost.style.left = e.clientX - drag.ox + 'px';
    drag.ghost.style.top = e.clientY - drag.oy + 'px';
    clearDropHints();
    const act = dropAction(e.clientX, e.clientY, drag.id);
    $('#tableCards').classList.toggle('drop-transfer', !!act && act.t === 'transfer');
    if (act) {
      const p = act.t === 'defend' ? document.querySelector(`.pair[data-slot="${act.slot}"]`) : $('#tableCards');
      if (p) p.classList.add('drop-hot');
    }
  }, { passive: false });
  function endDrag(e, cancel) {
    if (!drag || (e && e.pointerId !== drag.pid)) return;
    const d = drag;
    drag = null;
    if (!d.ghost) return; // sadəcə toxunuş — click işləyəcək
    App.dragEnd = Date.now();
    clearDropHints();
    document.body.classList.remove('is-dragging');
    const act = cancel ? null : dropAction(e.clientX, e.clientY, d.id);
    if (act) {
      d.ghost.remove();
      doAction(act);
    } else {
      // kartı geri qaytar
      const r = d.el.isConnected ? d.el.getBoundingClientRect() : null;
      if (r) { d.ghost.classList.add('back-home'); d.ghost.style.left = r.left + 'px'; d.ghost.style.top = r.top + 'px'; }
      setTimeout(() => { d.ghost.remove(); d.el.classList.remove('dragging'); }, r ? 200 : 0);
    }
  }
  window.addEventListener('pointerup', (e) => endDrag(e, false));
  window.addEventListener('pointercancel', (e) => endDrag(e, true));

  $('#hand').onclick = (e) => {
    if (Date.now() - App.dragEnd < 350) return;
    const el = e.target.closest('.card');
    const v = App.view;
    if (!el || !v || v.over) return;
    const id = el.dataset.id, me = v.me;
    if (me === v.defender && !v.taking) {
      const opts = E.legalDefends(v, me).filter((o) => o.card.id === id);
      const canTr = E.legalTransfers(v, me).some((c) => c.id === id);
      if (canTr && !opts.length) return doAction({ t: 'transfer', id });
      if (canTr) { App.sel = App.sel === id ? null : id; render(); return; } // vur və ya perevod — seçim
      if (opts.length === 1) return doAction({ t: 'defend', id, slot: opts[0].slot });
      if (opts.length > 1) { App.sel = App.sel === id ? null : id; render(); return; }
    }
    if (E.legalAttacks(v, me).some((c) => c.id === id)) return doAction({ t: 'attack', id });
    if (me === v.defender && v.table.some((x) => !x.d) && !v.taking) toast('Bu kartla vura bilməzsən');
  };
  $('#tableCards').onclick = (e) => {
    const pair = e.target.closest('.pair');
    if (!pair || !App.sel) return;
    const slot = +pair.dataset.slot, v = App.view;
    if (E.legalDefends(v, v.me).some((o) => o.card.id === App.sel && o.slot === slot)) doAction({ t: 'defend', id: App.sel, slot });
  };
  $('#btnTake').onclick = () => doAction({ t: 'take' });
  $('#btnTransfer').onclick = () => {
    const v = App.view;
    const tr = E.legalTransfers(v, v.me);
    const c = tr.find((x) => x.id === App.sel) || (tr.length === 1 ? tr[0] : null);
    if (c) doAction({ t: 'transfer', id: c.id });
    else toast('Hansı kartla perevod edəcəyini seç (kartın üstünə toxun)');
  };
  // ekran ölçüsü dəyişəndə əldəki kartları yenidən yerləşdir
  window.addEventListener('resize', () => { if (App.view) render(); });
  $('#btnPass').onclick = () => doAction({ t: 'pass' });
  $('#btnMenu').onclick = () => {
    if (confirm('Oyundan çıxmaq istəyirsən?')) leave();
  };
  $('#btnToMenu').onclick = leave;
  $('#btnAgain').onclick = () => {
    if (App.role === 'host') {
      // ayrılmış oyunçuların yeri botda qalır
      App.lobby.seats.forEach((s) => { if (s.kind === 'human' && !App.conns.has(s.cid)) { s.kind = 'bot'; s.diff = 'medium'; } });
    }
    startGame();
  };
  window.addEventListener('beforeunload', (e) => {
    if (App.role === 'host' && App.started) { e.preventDefault(); e.returnValue = ''; }
  });
})();
