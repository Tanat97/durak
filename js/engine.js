/* Durak oyun mühərriki (podkidnoy / atmalı durak, 36 kart).
 * Vəziyyət tam serializasiya oluna bilən obyektdir: host onu saxlayır,
 * oyunçulara yalnız viewFor() ilə öz baxışlarını göndərir. */
(function (g) {
  'use strict';

  const SUITS = ['S', 'C', 'H', 'D'];
  const SUIT_SYM = { S: '♠', C: '♣', H: '♥', D: '♦' };
  const SUIT_NAME = { S: 'Pika', C: 'Xaç', H: 'Ürək', D: 'Kərpic' };
  const RANK_TXT = { 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

  const makeDeck = () => {
    const d = [];
    for (const s of SUITS) for (let r = 6; r <= 14; r++) d.push({ s, r, id: s + r });
    return d;
  };
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const cardFromId = (id) => ({ s: id[0], r: +id.slice(1), id });
  const cardText = (c) => RANK_TXT[c.r] + SUIT_SYM[c.s];
  const beats = (a, d, trump) => (d.s === a.s && d.r > a.r) || (d.s === trump && a.s !== trump);
  const sortHand = (h, trump) =>
    h.sort((x, y) => (x.s === trump) - (y.s === trump) || SUITS.indexOf(x.s) - SUITS.indexOf(y.s) || x.r - y.r);

  const n = (st) => st.players.length;
  const opp = (st, a, b) => st.mode !== 'team' || st.players[a].team !== st.players[b].team;
  const limit = (st) => Math.min(6, st.defStart);

  function nextActive(st, i) {
    for (let k = 1; k <= n(st); k++) {
      const j = (i + k) % n(st);
      if (!st.players[j].out) return j;
    }
    return -1;
  }
  function nextOpponent(st, i) {
    for (let k = 1; k < n(st); k++) {
      const j = (i + k) % n(st);
      if (!st.players[j].out && opp(st, i, j)) return j;
    }
    return -1;
  }
  function attackers(st) {
    const res = [];
    st.players.forEach((p, i) => {
      if (i !== st.defender && !p.out && opp(st, i, st.defender)) res.push(i);
    });
    return res;
  }
  function log(st, msg) {
    st.log.push(msg);
    if (st.log.length > 40) st.log.shift();
  }

  /* seats: [{name, isBot, diff}], mode: 'solo' | 'team', opts: {transfer} */
  function createGame(seats, mode, opts = {}) {
    const deck = shuffle(makeDeck());
    const trumpCard = deck[0]; // altdakı kart — ən son çəkilir
    const st = {
      mode,
      // Perevod: 2 nəfərlik oyunda yoxdur
      transfer: opts.transfer !== false && seats.length > 2,
      players: seats.map((s, i) => ({
        name: s.name, isBot: !!s.isBot, diff: s.diff || 'medium',
        team: mode === 'team' ? i % 2 : i, hand: [], out: false,
      })),
      deck, trumpCard, trump: trumpCard.s,
      table: [], attacker: 0, defender: 1, defStart: 6,
      taking: false, passed: [], discardCount: 0,
      known: seats.map(() => []), // açıq görünən (götürülmüş) kartlar
      seen: [], // bitəyə gedən kartlar
      finish: [], over: false, result: null, log: [], round: 1, version: 0,
    };
    for (let k = 0; k < 6; k++) for (const p of st.players) p.hand.push(deck.pop());
    st.players.forEach((p) => sortHand(p.hand, st.trump));

    let best = null;
    st.players.forEach((p, i) => p.hand.forEach((c) => {
      if (c.s === st.trump && (!best || c.r < best.c.r)) best = { i, c };
    }));
    st.attacker = best ? best.i : Math.floor(Math.random() * n(st));
    st.defender = nextOpponent(st, st.attacker);
    st.defStart = st.players[st.defender].hand.length;
    log(st, `Koz: ${cardText(trumpCard)} (${SUIT_NAME[st.trump]})`);
    log(st, best ? `${st.players[best.i].name} ən kiçik kozla (${cardText(best.c)}) başlayır`
                 : `${st.players[st.attacker].name} başlayır`);
    return st;
  }

  function legalAttacks(st, i) {
    if (st.over) return [];
    const p = st.players[i];
    if (!p || i === st.defender || p.out || !opp(st, i, st.defender)) return [];
    const hand = p.hand || [];
    if (st.table.length === 0) return i === st.attacker ? hand.slice() : [];
    if (st.table.length >= limit(st)) return [];
    const ranks = new Set();
    st.table.forEach((x) => { ranks.add(x.a.r); if (x.d) ranks.add(x.d.r); });
    return hand.filter((c) => ranks.has(c.r));
  }
  function legalDefends(st, i) {
    if (st.over || i !== st.defender || st.taking) return [];
    const res = [];
    const hand = st.players[i].hand || [];
    st.table.forEach((x, slot) => {
      if (!x.d) hand.forEach((c) => { if (beats(x.a, c, st.trump)) res.push({ card: c, slot }); });
    });
    return res;
  }
  // Kartların sayı: vəziyyətdə hand, oyunçu baxışında (view) count olur
  const handCount = (p) => (p.count !== undefined ? p.count : p.hand.length);

  /* Perevod kimə gedir? Solo: növbəti aktiv oyunçu (yalnız 3+ aktiv oyunçu
   * olanda). Komanda: hücuma başlayanın komanda yoldaşına perevod olmur, ona
   * görə növbə müdafiəçinin komandasından olan növbəti oyunçuya keçir. */
  function transferTarget(st) {
    if (!st.transfer || st.over) return -1;
    const d = st.defender;
    const active = st.players.filter((p) => !p.out).length;
    if (active <= 2) return -1;
    if (st.mode === 'team') {
      const atkTeam = st.players[st.attacker].team;
      for (let k = 1; k < n(st); k++) {
        const j = (d + k) % n(st);
        if (!st.players[j].out && st.players[j].team !== atkTeam) return j;
      }
      return -1;
    }
    const t = nextActive(st, d);
    return t === d ? -1 : t;
  }
  function legalTransfers(st, i) {
    if (st.over || i !== st.defender || st.taking || !st.table.length) return [];
    if (st.table.some((x) => x.d)) return []; // artıq vurulmuş kart varsa — perevod yoxdur
    const r = st.table[0].a.r;
    if (st.table.some((x) => x.a.r !== r)) return [];
    const t = transferTarget(st);
    if (t < 0) return [];
    const total = st.table.length + 1;
    if (total > 6 || handCount(st.players[t]) < total) return [];
    return (st.players[i].hand || []).filter((c) => c.r === r);
  }

  const canTake = (st, i) => !st.over && i === st.defender && !st.taking && st.table.some((x) => !x.d);
  const canPass = (st, i) => !st.over && st.table.length > 0 && attackers(st).includes(i) &&
    (st.taking || st.table.every((x) => x.d)) && !st.passed.includes(i);

  function removeCard(st, i, id) {
    const h = st.players[i].hand;
    const k = h.findIndex((c) => c.id === id);
    if (k >= 0) h.splice(k, 1);
    st.known[i] = st.known[i].filter((x) => x !== id);
  }

  /* Hərəkəti tətbiq edir. Xəta mətni və ya null qaytarır. */
  function apply(st, i, act) {
    if (st.over) return 'Oyun bitib';
    const p = st.players[i];
    if (!p || !act) return 'Yanlış hərəkət';
    if (act.t === 'attack') {
      const c = legalAttacks(st, i).find((x) => x.id === act.id);
      if (!c) return 'Bu kartı indi atmaq olmaz';
      removeCard(st, i, c.id);
      st.table.push({ a: c, d: null });
      st.passed = st.passed.filter((x) => x !== i);
      log(st, `${p.name}: ${cardText(c)} atdı`);
    } else if (act.t === 'defend') {
      if (i !== st.defender || st.taking) return 'İndi müdafiə edə bilməzsən';
      const slot = st.table[act.slot];
      if (!slot || slot.d) return 'Bu kart artıq vurulub';
      const c = p.hand.find((x) => x.id === act.id);
      if (!c || !beats(slot.a, c, st.trump)) return 'Bu kartla vurmaq olmaz';
      removeCard(st, i, c.id);
      slot.d = c;
      st.passed = [];
      log(st, `${p.name}: ${cardText(slot.a)} kartını ${cardText(c)} ilə vurdu`);
    } else if (act.t === 'transfer') {
      const c = legalTransfers(st, i).find((x) => x.id === act.id);
      if (!c) return 'Perevod etmək olmaz';
      const t = transferTarget(st);
      removeCard(st, i, c.id);
      st.table.push({ a: c, d: null });
      if (st.mode !== 'team') st.attacker = i; // solo: perevod edən hücumçu olur
      st.defender = t;
      st.defStart = st.players[t].hand.length;
      st.passed = [];
      log(st, `${p.name}: ${cardText(c)} ilə perevod → ${st.players[t].name}`);
    } else if (act.t === 'take') {
      if (!canTake(st, i)) return 'İndi götürmək olmaz';
      st.taking = true;
      log(st, `${p.name} götürür`);
    } else if (act.t === 'pass') {
      if (!canPass(st, i)) return 'İndi "Bitdi" demək olmaz';
      st.passed.push(i);
    } else return 'Naməlum hərəkət';
    st.version++;
    // Son hərəkət — animasiya üçün (kim, hansı kart)
    st.last = act.t === 'attack' || act.t === 'defend' || act.t === 'transfer' ? { p: i, id: act.id, v: st.version } : null;
    resolve(st);
    return null;
  }

  function resolve(st) {
    if (st.table.length === 0) return;
    const done = attackers(st).every((i) => st.passed.includes(i) || legalAttacks(st, i).length === 0);
    if (st.taking) {
      if (done) endRound(st, true);
      return;
    }
    if (st.table.every((x) => x.d)) {
      if (st.players[st.defender].hand.length === 0 || st.table.length >= limit(st) || done) endRound(st, false);
    }
  }

  function endRound(st, took) {
    const d = st.defender;
    const cards = [];
    st.table.forEach((x) => { cards.push(x.a); if (x.d) cards.push(x.d); });
    if (took) {
      st.players[d].hand.push(...cards);
      st.known[d].push(...cards.map((c) => c.id));
      log(st, `${st.players[d].name} ${cards.length} kart götürdü`);
    } else {
      st.discardCount += cards.length;
      st.seen.push(...cards.map((c) => c.id));
      log(st, `Bitə! ${st.players[d].name} müdafiə olundu`);
    }
    // Raund sonu məlumatı — interfeys kartların hərəkətini göstərir
    const lr = { n: st.round, took, defender: d, table: st.table, draws: [], drawIds: st.players.map(() => []), trumpTo: -1 };
    st.lastRound = lr;
    st.table = [];
    st.taking = false;
    st.passed = [];

    // Kart çəkmək: əvvəl hücumçu, sonra digərləri, ən sonda müdafiəçi
    const order = [st.attacker];
    for (let k = 1; k < n(st); k++) {
      const j = (st.attacker + k) % n(st);
      if (j !== d) order.push(j);
    }
    if (d !== st.attacker) order.push(d);
    for (const j of order) {
      const p = st.players[j];
      if (p.out) continue;
      let k = 0;
      while (p.hand.length < 6 && st.deck.length) {
        const c = st.deck.pop();
        if (c.id === st.trumpCard.id) lr.trumpTo = j;
        p.hand.push(c);
        lr.drawIds[j].push(c.id);
        k++;
      }
      if (k) lr.draws.push({ p: j, n: k });
      sortHand(p.hand, st.trump);
    }

    if (st.deck.length === 0) {
      st.players.forEach((p, j) => {
        if (!p.out && p.hand.length === 0) {
          p.out = true;
          st.finish.push(j);
          log(st, `${p.name} kartlarını bitirdi ✔`);
        }
      });
    }
    if (checkOver(st)) return;

    let a;
    if (took) a = nextActive(st, d);
    else a = st.players[d].out ? nextActive(st, d) : d;
    st.attacker = a;
    st.defender = nextOpponent(st, a);
    if (st.defender < 0) { checkOver(st, true); return; }
    st.defStart = st.players[st.defender].hand.length;
    st.round++;
  }

  function checkOver(st, force) {
    const act = [];
    st.players.forEach((p, i) => { if (!p.out) act.push(i); });
    if (st.mode === 'team') {
      const teams = [...new Set(act.map((i) => st.players[i].team))];
      if (teams.length <= 1 || force) {
        st.over = true;
        st.result = teams.length === 0 ? { draw: true } : { loserTeam: teams[0], losers: act };
      }
    } else if (act.length <= 1 || force) {
      st.over = true;
      st.result = act.length === 0 ? { draw: true } : { loser: act[0], losers: act };
    }
    if (st.over) {
      if (st.result.draw) log(st, 'Heç-heçə!');
      else if (st.mode === 'team') log(st, `${st.result.loserTeam === 0 ? 'Qırmızı' : 'Mavi'} komanda uduzdu`);
      else log(st, `${st.players[st.result.loser].name} DURAK oldu!`);
    }
    return st.over;
  }

  /* Oyunçu üçün baxış: başqalarının kartları gizlidir. */
  function viewFor(st, me) {
    return {
      me, mode: st.mode, transfer: st.transfer,
      players: st.players.map((p, i) => ({
        name: p.name, isBot: p.isBot, diff: p.diff, team: p.team, out: p.out,
        count: p.hand.length, hand: i === me ? p.hand : [],
      })),
      hand: me >= 0 && st.players[me] ? st.players[me].hand : [],
      table: st.table, trumpCard: st.trumpCard, trump: st.trump,
      deckCount: st.deck.length, attacker: st.attacker, defender: st.defender,
      defStart: st.defStart, taking: st.taking, passed: st.passed,
      discardCount: st.discardCount, finish: st.finish, over: st.over, result: st.result,
      log: st.log.slice(-8), round: st.round, version: st.version,
      last: st.last || null,
      // Raund sonu: kimin neçə kart çəkdiyi açıqdır, hansı kartlar — yalnız özününkü
      lastRound: st.lastRound ? {
        n: st.lastRound.n, took: st.lastRound.took, defender: st.lastRound.defender,
        table: st.lastRound.table, draws: st.lastRound.draws, trumpTo: st.lastRound.trumpTo,
        myDrawn: me >= 0 ? st.lastRound.drawIds[me] : [],
      } : null,
    };
  }

  g.DurakEngine = {
    SUITS, SUIT_SYM, SUIT_NAME, RANK_TXT, cardText, cardFromId, beats,
    createGame, apply, legalAttacks, legalDefends, legalTransfers, transferTarget, canTake, canPass, attackers, viewFor, limit,
  };
})(typeof window !== 'undefined' ? window : globalThis);
