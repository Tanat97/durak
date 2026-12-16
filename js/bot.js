/* Durak botları: easy (Asan), medium (Orta), hard (Çətin).
 * Botlar yalnız açıq məlumatdan istifadə edir: öz əli, masa, bitə,
 * başqalarının götürdüyü (hamının gördüyü) kartlar. */
(function (g) {
  'use strict';
  const E = g.DurakEngine;

  const val = (c, T) => c.r + (c.s === T ? 9 : 0);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  function decide(st, i) {
    const p = st.players[i];
    if (st.over || p.out) return null;
    const diff = p.diff;

    if (i === st.defender) {
      if (st.taking || st.table.length === 0) return null;
      const und = [];
      st.table.forEach((x, k) => { if (!x.d) und.push({ x, k }); });
      if (!und.length) return null;
      return defend(st, i, und, diff);
    }

    if (st.table.length === 0) {
      if (i !== st.attacker || !p.hand.length) return null;
      return { t: 'attack', id: lead(st, i, diff).id };
    }

    // Əlavə atmaq — müdafiəçi qərarını verəndən sonra
    const settled = st.taking || st.table.every((x) => x.d);
    if (!settled || st.passed.includes(i)) return null;
    const atks = E.legalAttacks(st, i);
    if (atks.length) {
      const c = throwIn(st, i, atks, diff);
      if (c) return { t: 'attack', id: c.id };
    }
    return E.canPass(st, i) ? { t: 'pass' } : null;
  }

  /* Müdafiəçi: perevod, vurmaq və ya götürmək */
  function defend(st, i, und, diff) {
    const base = defendPlain(st, i, und, diff);
    const tr = E.legalTransfers(st, i);
    if (!tr.length) return base;
    const T = st.trump;
    if (diff === 'easy') return Math.random() < 0.5 ? { t: 'transfer', id: pick(tr).id } : base;
    const byRank = tr.slice().sort((a, b) => val(a, T) - val(b, T));
    const nonTrump = byRank.filter((c) => c.s !== T);
    const wouldTake = base.t === 'take';
    if (st.mode === 'team') {
      // komandada perevod öz yoldaşına gedir — yalnız müdafiə mümkün olmayanda
      return wouldTake ? { t: 'transfer', id: byRank[0].id } : base;
    }
    if (nonTrump.length) return { t: 'transfer', id: nonTrump[0].id };
    if (wouldTake || st.deck.length === 0) return { t: 'transfer', id: byRank[0].id };
    return base;
  }

  function defendPlain(st, i, und, diff) {
    const T = st.trump;
    const hand = st.players[i].hand;
    const deck = st.deck.length;
    const order = und.slice().sort((a, b) => val(b.x.a, T) - val(a.x.a, T));
    const used = new Set();
    const plan = [];
    for (const o of order) {
      const opts = hand.filter((c) => !used.has(c.id) && E.beats(o.x.a, c, T))
        .sort((a, b) => val(a, T) - val(b, T));
      if (!opts.length) return { t: 'take' };
      const c = diff === 'easy' ? pick(opts) : opts[0];
      used.add(c.id);
      plan.push({ slot: o.k, c });
    }

    if (diff === 'easy') {
      if (Math.random() < 0.12) return { t: 'take' };
      const m = pick(plan);
      return { t: 'defend', id: m.c.id, slot: m.slot };
    }

    const trumpsUsed = plan.filter((m) => m.c.s === T);
    if (diff === 'medium') {
      if (deck > 10 && trumpsUsed.some((m) => m.c.r >= 12)) return { t: 'take' };
    } else {
      // Çətin: kozları qorumaq vs. kart götürmək qiymətini müqayisə et
      let cnt = 0, sum = 0;
      st.table.forEach((x) => { cnt++; sum += val(x.a, T); if (x.d) { cnt++; sum += val(x.d, T); } });
      const avgTaken = sum / cnt;
      const highTrumps = trumpsUsed.filter((m) => m.c.r >= 11).length;
      const handSize = hand.length;
      const P = g.DurakBotTune || {};
      if (P.take1 !== false && deck >= 8 && highTrumps > 0 && avgTaken < 10 && handSize <= 7) return { t: 'take' };
      if (P.take2 !== false && deck >= 4 && trumpsUsed.length >= 2 && avgTaken < 9 && handSize <= 6) return { t: 'take' };
      // Müdafiəni elə sıra ilə et ki, ən çətin kartı əvvəl vur (plan artıq belədir)
    }
    const m = plan[0];
    return { t: 'defend', id: m.c.id, slot: m.slot };
  }

  function lead(st, i, diff) {
    const T = st.trump;
    const hand = st.players[i].hand;
    if (diff === 'easy') return pick(hand);
    const byVal = hand.slice().sort((a, b) => val(a, T) - val(b, T));
    if (diff === 'medium') return byVal[0];

    const deck = st.deck.length;
    const def = st.defender;
    const defCount = st.players[def].hand.length;
    const defKnown = knownHand(st, i, def);
    const fullyKnown = defKnown.length >= defCount;
    const groups = {};
    hand.forEach((c) => { (groups[c.r] = groups[c.r] || []).push(c); });

    let best = byVal[0], bestScore = -1e9;
    for (const c of hand) {
      let score = -val(c, T);
      const same = groups[c.r].filter((x) => x.s !== T || deck === 0).length;
      score += (same - 1) * 3.5;
      if (c.s === T && deck > 0) score -= 12;
      const knownBeat = defKnown.some((d) => E.beats(c, d, T));
      const P = g.DurakBotTune || {};
      if (fullyKnown && !knownBeat) score += P.unb ?? 30; // rəqib bunu vura bilməz
      else if (!knownBeat && defKnown.length) score += 2;
      if (deck === 0 && defCount <= 2) score += val(c, T) * (P.endv ?? 0.8); // son oyun: güclü kartla bas
      if (P.pair !== undefined) score += (same - 1) * (P.pair - 3.5);
      if (P.tr !== undefined && c.s === T && deck > 0) score += 12 - P.tr;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  /* Rəqibin əlindən bildiyimiz kartlar. Dəstə bitib və yalnız iki oyunçu
   * qalıbsa, görünməyən bütün kartlar rəqibdədir — tam məlumat. */
  function knownHand(st, me, who) {
    const active = st.players.filter((p) => !p.out).length;
    if (st.deck.length === 0 && active === 2) {
      const gone = new Set(st.seen);
      st.players[me].hand.forEach((c) => gone.add(c.id));
      st.table.forEach((x) => { gone.add(x.a.id); if (x.d) gone.add(x.d.id); });
      const res = [];
      for (const s of E.SUITS) for (let r = 6; r <= 14; r++) if (!gone.has(s + r)) res.push({ s, r, id: s + r });
      return res;
    }
    return st.known[who].map(E.cardFromId);
  }

  function throwIn(st, i, atks, diff) {
    const T = st.trump;
    const deck = st.deck.length;
    const sorted = atks.slice().sort((a, b) => val(a, T) - val(b, T));
    const c = sorted[0];
    if (diff === 'easy') return Math.random() < 0.45 ? pick(atks) : null;
    if (diff === 'medium') {
      if (deck === 0) return c;
      return c.s !== T && c.r <= 11 ? c : null;
    }
    if (deck === 0) {
      // kartları boşalt; əvvəlcə rəqibin vura bilməyəcəyi kartı at
      const kh = knownHand(st, i, st.defender);
      if ((g.DurakBotTune || {}).thr !== false && !st.taking && kh.length >= st.players[st.defender].hand.length) {
        const hard = sorted.find((x) => !kh.some((d) => E.beats(x, d, T)));
        if (hard) return hard;
      }
      return c;
    }
    if (st.taking) return c.s !== T && c.r <= 12 ? c : (deck <= 4 && c.s !== T ? c : null);
    if (c.s === T) return deck <= 3 ? c : null;
    if (c.r <= 10) return c;
    if (c.r <= 13 && deck <= 8) return c;
    return null;
  }

  /* ---------- Çətin bot: Monte-Karlo axtarışı ----------
   * Hər mümkün hərəkət üçün gizli kartları (açıq məlumata uyğun) təsadüfi
   * paylayıb oyunu sona qədər simulyasiya edir və ən çox udan hərəkəti seçir. */
  function candidates(st, i) {
    const res = [];
    if (i === st.defender) {
      if (st.taking || !st.table.some((x) => !x.d)) return res;
      E.legalDefends(st, i).forEach((o) => res.push({ t: 'defend', id: o.card.id, slot: o.slot }));
      E.legalTransfers(st, i).forEach((c) => res.push({ t: 'transfer', id: c.id }));
      res.push({ t: 'take' });
      return res;
    }
    E.legalAttacks(st, i).forEach((c) => res.push({ t: 'attack', id: c.id }));
    if (E.canPass(st, i)) res.push({ t: 'pass' });
    return res;
  }

  function determinize(st, i) {
    const s = JSON.parse(JSON.stringify(st));
    const fixed = new Set(st.seen);
    st.players[i].hand.forEach((c) => fixed.add(c.id));
    st.table.forEach((x) => { fixed.add(x.a.id); if (x.d) fixed.add(x.d.id); });
    st.known.forEach((k, j) => { if (j !== i) k.forEach((id) => fixed.add(id)); });
    if (st.deck.length) fixed.add(st.trumpCard.id);
    const pool = [];
    for (const su of E.SUITS) for (let r = 6; r <= 14; r++) if (!fixed.has(su + r)) pool.push({ s: su, r, id: su + r });
    for (let k = pool.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [pool[k], pool[j]] = [pool[j], pool[k]]; }
    s.players.forEach((p, j) => {
      p.isBot = true; p.diff = 'medium';
      if (j === i) return;
      const kn = new Set(st.known[j]);
      const keep = p.hand.filter((c) => kn.has(c.id));
      while (keep.length < p.hand.length && pool.length) keep.push(pool.pop());
      p.hand = keep;
    });
    if (s.deck.length) {
      const rest = [s.deck[0]];
      while (rest.length < s.deck.length && pool.length) rest.push(pool.pop());
      s.deck = rest;
    }
    return s;
  }

  function rollout(s, me, maxSteps) {
    const N = s.players.length;
    let steps = 0;
    while (!s.over && steps < maxSteps) {
      const order = [s.attacker, s.defender];
      for (let k = 1; k < N; k++) order.push((s.attacker + k) % N);
      let acted = false;
      for (const j of order) {
        const a = decide(s, j);
        if (a && !E.apply(s, j, a)) { acted = true; break; }
      }
      if (!acted) break;
      steps++;
    }
    if (!s.over) return 0.5;
    const R = s.result;
    if (R.draw) return 0.5;
    if (s.mode === 'team') return R.loserTeam === s.players[me].team ? 0 : 1;
    return R.loser === me ? 0 : 1;
  }

  function mcDecide(st, i, fallback) {
    const cands = candidates(st, i);
    if (cands.length <= 1) return fallback;
    const budget = 600;
    const per = Math.max(10, Math.floor(budget / cands.length));
    const score = cands.map(() => 0);
    const t0 = Date.now();
    let done = 0;
    for (let k = 0; k < per; k++) {
      const base = determinize(st, i);
      for (let c = 0; c < cands.length; c++) {
        const s = c === cands.length - 1 ? base : JSON.parse(JSON.stringify(base));
        if (E.apply(s, i, cands[c])) { score[c] -= 1e6; continue; }
        score[c] += rollout(s, i, 400);
      }
      done++;
      if (Date.now() - t0 > 450) break;
    }
    // bərabərlikdə evristik hərəkətə üstünlük ver
    const fbKey = fallback ? JSON.stringify(fallback) : '';
    let best = 0;
    for (let c = 1; c < cands.length; c++) {
      const bonus = (x) => (JSON.stringify(cands[x]) === fbKey ? 0.5 : 0);
      if (score[c] + bonus(c) > score[best] + bonus(best)) best = c;
    }
    return done ? cands[best] : fallback;
  }

  function decideTop(st, i) {
    const a = decide(st, i);
    if (!a || st.players[i].diff !== 'hard') return a;
    const saved = st.players.map((p) => [p.isBot, p.diff]);
    try { return mcDecide(st, i, a); } finally { saved.forEach((x, j) => { st.players[j].isBot = x[0]; st.players[j].diff = x[1]; }); }
  }

  g.DurakBot = { decide: decideTop, heuristic: decide };
})(typeof window !== 'undefined' ? window : globalThis);
