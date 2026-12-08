/* Pilgrim's Path: game logic and screens. No network, no ads, no timers. */
(function () {
  "use strict";
  const C = window.PP_CONTENT;
  const QS = window.PP_QUESTIONS;
  const QBYID = Object.fromEntries(QS.map(q => [q.id, q]));
  const LETTERS = ["A", "B", "C", "D"];
  const KEY = "pilgrimsPath.v1";
  const TOTAL_LEVELS = C.TOTAL_CHAPTERS * 15;

  /* ---------- state ---------- */
  function freshState() {
    return {
      v: 1,
      frontier: 0,
      rounds: {},
      counter: { idx: 0, failed: 0 },
      q: {},
      recent: {},
      seenFormats: {},
      settings: { help: "on", text: 1, sound: true, confirm: true }
    };
  }
  let S = load();
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        const base = freshState();
        return Object.assign(base, s, { settings: Object.assign(base.settings, s.settings || {}) });
      }
    } catch (e) { /* storage unavailable: play without saving */ }
    return freshState();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }

  /* ---------- path helpers ---------- */
  const chapterOf = idx => Math.floor(idx / 15);
  const roundOf = idx => idx % 15;
  const isReview = c => (c + 1) % 5 === 0;
  function themeOf(c) {
    if (isReview(c)) return null;
    const n = c - Math.floor(c / 5);
    return C.THEME_ORDER[n % C.THEME_ORDER.length];
  }
  function chapterThemes(c) {
    if (!isReview(c)) return [themeOf(c)];
    const out = [];
    for (let k = c - 1; k >= 0 && out.length < 4; k--) if (!isReview(k)) out.push(themeOf(k));
    return out;
  }
  function chapterTitle(c) {
    if (isReview(c)) return "Looking Back";
    return C.THEMES[themeOf(c)].title;
  }
  function chapterBlurb(c) {
    if (isReview(c)) return "A review of " + chapterThemes(c).map(t => C.THEMES[t].title).join(", ");
    return C.THEMES[themeOf(c)].blurb;
  }
  function tierKey(idx) {
    const c = chapterOf(idx);
    return (isReview(c) ? C.REVIEW_PATTERN : C.ROUND_PATTERN)[roundOf(idx)];
  }
  const tierOf = idx => C.TIERS[tierKey(idx)];
  function passageFor(c) {
    if (isReview(c)) return C.PASSAGES.review[Math.floor(c / 5) % C.PASSAGES.review.length];
    return C.PASSAGES[themeOf(c)];
  }
  const fmt = n => n.toLocaleString("en-GB");
  const today = () => { const d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };

  /* ---------- question state ---------- */
  function qs(id) { return S.q[id] || { s: 0, c: 0, l: 0, days: [], st: "new" }; }
  function statusRank(st) { return st === "missed" || st === "review" ? 0 : st === "new" ? 1 : st === "seen" ? 2 : 3; }
  function recordAnswer(q, correct, helped, lvl) {
    const s = Object.assign({}, qs(q.id));
    s.days = (s.days || []).slice();
    s.s += 1; s.l = Date.now();
    if (lvl >= 0) s.lv = lvl; // the level it was last shown on, for spacing repeats
    if (correct && !helped) {
      s.c += 1;
      const t = today();
      if (!s.days.includes(t)) s.days.push(t);
      if (s.days.length >= 2) s.st = "mastered";
      else s.st = (s.st === "missed" || s.st === "review") ? "review" : "seen";
    } else if (correct && helped) {
      s.st = s.st === "mastered" ? "mastered" : "review";
    } else {
      s.st = "missed";
    }
    S.q[q.id] = s;
  }

  /* ---------- format staircase ---------- */
  function formatCap(f, chapterNo, tk) {
    const intro = C.FORMAT_INTRO[f];
    if (chapterNo < intro) return 0;
    if (f === "mc") return 10;
    if (chapterNo === intro) return tk === "G" ? 2 : 0;
    if (chapterNo === intro + 1) return (tk === "G" || tk === "S") ? 3 : 0;
    return 3;
  }

  /* ---------- drawing a round ---------- */
  function drawRound(idx) {
    const c = chapterOf(idx), tk = tierKey(idx), tier = C.TIERS[tk];
    const themes = new Set(chapterThemes(c));
    const recent = new Set(S.recent[idx] || []);
    const caps = {}; Object.keys(C.FORMAT_INTRO).forEach(f => caps[f] = formatCap(f, c + 1, tk));
    const used = new Set(), counts = {};
    const targets = [];
    tier.mix.forEach((n, i) => { for (let k = 0; k < n; k++) targets.push(i + 1); });
    shuffle(targets);
    const now = Date.now();
    const picked = [];
    targets.forEach(d => {
      let best = null, bestScore = Infinity;
      for (const q of QS) {
        if (used.has(q.id)) continue;
        if ((counts[q.f] || 0) >= caps[q.f]) continue;
        const st = qs(q.id);
        const age = st.l ? Math.exp(-(now - st.l) / (3 * 86400000)) : 0;
        // Spacing: a question shown in the last few levels gives way to an unseen one, even from
        // another theme. Missed questions may come back sooner, as review.
        const gap = st.lv === undefined ? Infinity : Math.abs(idx - st.lv);
        const review = st.st === "missed" || st.st === "review";
        const spacing = review ? (gap < 5 ? 7 : 0) : (gap < 15 ? 7 : gap < 45 ? 3 : 0);
        const score = (themes.has(q.theme) ? 0 : 4) + 5 * Math.abs(q.d - d) + statusRank(st.st) + spacing
          + (recent.has(q.id) ? 20 : 0) + 0.5 * age + Math.random() * 0.99;
        if (score < bestScore) { bestScore = score; best = q; }
      }
      if (best) { used.add(best.id); counts[best.f] = (counts[best.f] || 0) + 1; picked.push(best); }
    });
    // Within-round shape: two easiest, rising, four hardest, then a middle closer.
    const s = picked.map(q => ({ q, r: Math.random() })).sort((a, b) => a.q.d - b.q.d || a.r - b.r).map(x => x.q);
    if (s.length === 10) return [s[0], s[1], s[2], s[3], s[5], s[6], s[7], s[8], s[9], s[4]];
    return s;
  }
  function drawWarmup() {
    const pool = QS.filter(q => { const st = qs(q.id).st; return (st === "missed" || st === "review") && S.seenFormats[q.f]; });
    pool.sort((a, b) => qs(a.id).l - qs(b.id).l);
    return pool.slice(0, 10).sort((a, b) => a.d - b.d);
  }
  const warmupCount = () => QS.filter(q => { const st = qs(q.id).st; return (st === "missed" || st === "review") && S.seenFormats[q.f]; }).length;

  /* ---------- helping hand ---------- */
  function helpLevel(idx) {
    if (idx !== S.frontier || S.settings.help === "off") return 0;
    const failed = S.counter.idx === idx ? S.counter.failed : 0;
    const N = S.settings.help === "early" ? 1 : tierOf(idx).helpN;
    if (failed >= N + 3) return 5;
    if (failed >= N) return 3;
    return 0;
  }

  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  function buildItems(questions, helpCount) {
    const items = questions.map(q => {
      const it = { q, help: false, removed: -1, order: null, picked: [] };
      if (q.f === "order") {
        let o = [0, 1, 2];
        do { shuffle(o); } while (o[0] === 0 && o[1] === 1);
        it.order = o;
      } else if (q.f !== "tf") {
        it.order = shuffle([0, 1, 2, 3]);
      }
      return it;
    });
    if (helpCount > 0) {
      const ranked = items.map((it, i) => ({ i, d: it.q.d, pos: i >= 5 && i <= 8 ? 1 : 0 }))
        .sort((a, b) => b.pos - a.pos || b.d - a.d).slice(0, helpCount);
      ranked.forEach(({ i }) => {
        const it = items[i]; it.help = true;
        if (it.q.f === "order") it.picked = [0];
        else if (it.q.f !== "tf") {
          const wrong = [0, 1, 2, 3].filter(k => k !== it.q.a);
          it.removed = wrong[Math.floor(Math.random() * wrong.length)];
        }
      });
    }
    return items;
  }

  /* ---------- sound (generated tones, no recordings) ---------- */
  let actx = null;
  function tone(freqs, dur, type, vol) {
    if (!S.settings.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t0 = actx.currentTime;
      freqs.forEach((f, i) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = type || "sine"; o.frequency.value = f;
        const st = t0 + i * dur * 0.8;
        g.gain.setValueAtTime(0.0001, st);
        g.gain.exponentialRampToValueAtTime(vol || 0.08, st + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
        o.connect(g).connect(actx.destination); o.start(st); o.stop(st + dur + 0.05);
      });
    } catch (e) { /* no audio */ }
  }
  const sfx = {
    tap: () => tone([660], 0.08, "triangle", 0.04),
    right: () => tone([523, 784], 0.22, "sine", 0.09),
    wrong: () => tone([220, 196], 0.25, "sine", 0.06),
    pass: () => tone([523, 659, 784, 1047], 0.25, "sine", 0.08)
  };

  /* ---------- icons ---------- */
  const I = {
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" fill="currentColor"/></svg>',
    lamp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 14.5c0-1.9 3.2-3 7.5-3h5.2l4.3-3.2v3.4c0 2.6-3.6 6-9.3 6-5 0-7.7-1.2-7.7-3.2z" fill="currentColor"/><path d="M11.6 9.6c-1.6-1.7-.4-3.6.6-5.6.5 1.8 2.6 3.3.9 5.6z" fill="currentColor"/><rect x="6" y="18.6" width="9" height="2" rx="1" fill="currentColor"/></svg>',
    hand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 13V5.5a1.5 1.5 0 013 0V11m0-1V4a1.5 1.5 0 013 0v7m0-5.5a1.5 1.5 0 013 0V14c0 4-2.8 7-6.6 7-2.9 0-4.8-1.6-5.9-4.1L3.2 13a1.6 1.6 0 012.8-1.5L8 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 10.5V8a4 4 0 018 0v2.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zm8.4 4.6l1.6 1.2-1.8 3.2-1.9-.7a7.6 7.6 0 01-1.9 1.1L16 20h-3.7l-.4-2a7.6 7.6 0 01-1.9-1.1l-1.9.7-1.8-3.2 1.6-1.2a7.4 7.4 0 010-2.2L6.3 9.8l1.8-3.2 1.9.7A7.6 7.6 0 0112 6.2l.4-2H16l.4 2a7.6 7.6 0 011.9 1.1l1.9-.7 1.8 3.2-1.6 1.2a7.4 7.4 0 010 2.1z" fill="currentColor" transform="translate(-2 0)"/></svg>',
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5L12 4l9 7.5V20a1 1 0 01-1 1h-5v-6h-6v6H4a1 1 0 01-1-1z" fill="currentColor"/></svg>',
    map: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zm0 2.1l6 2v11.8l-6-2z" fill="currentColor"/></svg>',
    book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h4v16H4zm5 0h4v16H9zm5.2 1.2l3.8-1 4 15.4-3.8 1z" fill="currentColor"/></svg>',
    card: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h11l3 3v15H5zm3 6v1.6h8V9zm0 3.6v1.6h8v-1.6zm0 3.6v1.6h5v-1.6z" fill="currentColor"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 11-2.4-5.7M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  const stars = (n, cls) => '<span class="stars ' + (cls || "") + '">' + [1, 2, 3].map(k => '<span class="st ' + (k <= n ? "on" : "") + '">' + I.star + "</span>").join("") + "</span>";
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  /* ---------- view state ---------- */
  const app = document.getElementById("app");
  const modal = document.getElementById("modal");
  const ui = { view: "home", mapChapter: chapterOf(S.frontier), shelfBook: null };
  let play = null; // current round session

  function applySettings() {
    document.documentElement.style.setProperty("--scale", [1, 1.15, 1.3][S.settings.text - 1] || 1);
  }

  function topbar(title, opts) {
    opts = opts || {};
    return '<header class="topbar">' +
      (opts.noBack ? '<span class="tb-spacer"></span>' : '<button class="iconbtn" data-act="home" aria-label="Home">' + I.home + "</button>") +
      '<h1 class="tb-title">' + title + "</h1>" +
      '<button class="iconbtn" data-act="settings" aria-label="Settings">' + I.gear + "</button></header>";
  }

  function totals() {
    let starsN = 0; Object.values(S.rounds).forEach(r => starsN += r.stars || 0);
    let mastered = 0; Object.values(S.q).forEach(s => { if (s.st === "mastered") mastered++; });
    return { stars: starsN, mastered, passed: S.frontier };
  }

  /* ---------- screens ---------- */
  function render() {
    applySettings();
    const v = ui.view;
    if (v === "home") app.innerHTML = homeView();
    else if (v === "map") { app.innerHTML = mapView(); scrollToPin(); }
    else if (v === "play") app.innerHTML = playView();
    else if (v === "result") app.innerHTML = resultView();
    else if (v === "shelf") app.innerHTML = shelfView();
    else if (v === "keep") app.innerHTML = keepView();
    else if (v === "settings") app.innerHTML = settingsView();
    app.scrollTop = 0;
    if (v !== "map") window.scrollTo(0, 0);
  }

  function homeView() {
    const idx = S.frontier, c = chapterOf(idx), t = tierOf(idx), tot = totals();
    const wc = warmupCount();
    return topbar("", { noBack: true }) +
      '<main class="home">' +
      '<div class="emblem">' + I.lamp + "</div>" +
      '<h1 class="logo">Pilgrim\'s Path</h1><p class="tagline">A Bible quiz</p>' +
      '<section class="levelcard">' +
      '<div class="lc-level">Level ' + fmt(idx + 1) + '</div>' +
      '<div class="lc-chapter">Chapter ' + fmt(c + 1) + " · " + esc(chapterTitle(c)) + "</div>" +
      '<div class="lc-meta"><span class="tier tier-' + tierKey(idx) + '">' + t.name + "</span> Get " + t.goal + " of 10 right</div>" +
      '<button class="bigbtn gold" data-act="open-round" data-idx="' + idx + '">Play Level ' + fmt(idx + 1) + "</button>" +
      "</section>" +
      '<nav class="homegrid">' +
      '<button class="tile" data-act="map">' + I.map + "<span>Map</span></button>" +
      '<button class="tile" data-act="warmup"' + (wc ? "" : " disabled") + ">" + I.refresh + "<span>Warm-up</span><small>" + (wc ? Math.min(10, wc) + " to review" : "Nothing to review yet") + "</small></button>" +
      '<button class="tile" data-act="shelf">' + I.book + "<span>Bible shelf</span></button>" +
      '<button class="tile" data-act="keep">' + I.card + "<span>Keepsakes</span></button>" +
      "</nav>" +
      '<div class="statsrow"><div><b>' + fmt(tot.passed) + "</b><span>levels passed</span></div><div><b>" + fmt(tot.stars) + "</b><span>stars</span></div><div><b>" + fmt(tot.mastered) + "</b><span>questions mastered</span></div></div>" +
      '<p class="footnote">No ads, no purchases, no timers. Play whenever you like.</p>' +
      "</main>";
  }

  function mapView() {
    const c = ui.mapChapter;
    const rows = [];
    const H = 104, n = 15;
    const xs = [];
    for (let i = 0; i < n; i++) xs.push(50 + 30 * Math.sin(i * 0.95));
    const pts = xs.map((x, i) => x + "," + ((n - 1 - i) * H + H / 2)).join(" ");
    for (let r = 0; r < n; r++) {
      const idx = c * 15 + r, rec = S.rounds[idx], tk = tierKey(idx);
      const locked = idx > S.frontier, current = idx === S.frontier;
      const cls = ["pin", "tier-" + tk, locked ? "locked" : "", current ? "current" : "", rec && rec.p ? "done" : ""].join(" ");
      rows.push('<div class="pinrow" style="--x:' + xs[r] + '%"><button class="' + cls + '" data-act="pin" data-idx="' + idx + '" aria-label="Level ' + (idx + 1) + '">' +
        '<span class="pin-num">' + (locked ? I.lock : fmt(idx + 1)) + "</span>" +
        (rec && rec.p ? stars(rec.stars, "small") : "") +
        (rec && rec.ft ? '<span class="pin-lamp" title="Passed first try">' + I.lamp + "</span>" : "") +
        (current ? '<span class="pin-you">You are here</span>' : "") +
        (tk === "H" || tk === "V" ? '<span class="pin-tag">' + C.TIERS[tk].name + "</span>" : "") +
        "</button></div>");
    }
    const first = c * 15 + 1, last = c * 15 + 15;
    return topbar("Map") +
      '<main class="map">' +
      '<div class="chapterhead">' +
      '<button class="iconbtn" data-act="ch-prev" ' + (c === 0 ? "disabled" : "") + ' aria-label="Previous chapter">' + I.back + "</button>" +
      '<div class="ch-text"><div class="ch-no">Chapter ' + fmt(c + 1) + " · Levels " + fmt(first) + "–" + fmt(last) + '</div><div class="ch-title">' + esc(chapterTitle(c)) + '</div><div class="ch-blurb">' + esc(chapterBlurb(c)) + "</div></div>" +
      '<button class="iconbtn" data-act="ch-next" ' + (c >= C.TOTAL_CHAPTERS - 1 ? "disabled" : "") + ' aria-label="Next chapter">' + I.next + "</button>" +
      "</div>" +
      (chapterOf(S.frontier) !== c ? '<button class="pillbtn" data-act="ch-here">Go to my level (' + fmt(S.frontier + 1) + ")</button>" : "") +
      '<div class="path" style="height:' + n * H + 'px">' +
      '<svg class="pathline" viewBox="0 0 100 ' + n * H + '" preserveAspectRatio="none"><polyline points="' + pts + '" /></svg>' +
      rows.join("") + "</div>" +
      "</main>";
  }
  function scrollToPin() {
    const el = app.querySelector(".pin.current") || app.querySelector(".pinrow:first-child");
    if (el) setTimeout(() => el.scrollIntoView({ block: "center" }), 30);
  }

  function ladderHTML() {
    const n = play.items.length, goal = play.goal;
    let out = '<ol class="ladder" aria-label="Progress">';
    for (let k = n - 1; k >= 0; k--) {
      const res = play.results[k];
      const cls = ["rung", k === play.i ? "now" : "", res ? (res.correct ? "ok" : "no") : "", goal && k === goal - 1 ? "goal" : ""].join(" ");
      out += '<li class="' + cls + '"><span class="rn">' + (k + 1) + "</span>" +
        (res && res.helped ? '<span class="rh">' + I.hand + "</span>" : "") +
        (goal && k === goal - 1 ? '<span class="rg">Pass</span>' : "") + "</li>";
    }
    return out + "</ol>";
  }

  function playView() {
    const it = play.items[play.i], q = it.q, done = !!play.results[play.i];
    const head = play.mode === "warmup" ? "Warm-up" : "Level " + fmt(play.idx + 1) + (play.mode === "replay" ? " (replay)" : "");
    const correctSoFar = play.results.filter(r => r && r.correct).length;
    let answers = "";
    if (q.f === "tf") {
      answers = '<div class="answers tf">' + [true, false].map((v, k) => {
        let cls = "lz ans";
        if (it.sel === v) cls += " sel";
        if (done) { if (v === q.a) cls += " right"; else if (it.sel === v) cls += " wrong"; else cls += " dim"; }
        return '<button class="' + cls + '" data-act="pick" data-v="' + v + '"' + (done ? " disabled" : "") + '><span class="al">' + LETTERS[k] + ':</span><span class="at">' + (v ? "True" : "False") + "</span></button>";
      }).join("") + "</div>";
    } else if (q.f === "order") {
      const placed = it.picked;
      answers = '<div class="answers order">' + it.order.map((ev, k) => {
        const pos = placed.indexOf(ev);
        let cls = "lz ans";
        if (pos >= 0) cls += " sel";
        if (done) cls += (play.results[play.i].correct ? " right" : (pos === ev ? " right" : " wrong"));
        const locked = it.help && ev === 0;
        return '<button class="' + cls + '" data-act="pick-order" data-v="' + ev + '"' + (done || pos >= 0 ? " disabled" : "") + '><span class="al">' + (pos >= 0 ? pos + 1 : "–") + '</span><span class="at">' + esc(q.o[ev]) + "</span>" + (locked ? '<span class="ahand">' + I.hand + "</span>" : "") + "</button>";
      }).join("") + "</div>" +
        (!done && placed.length > (it.help ? 1 : 0) ? '<button class="pillbtn" data-act="order-clear">Start again</button>' : "") +
        (done ? '<p class="orderans">Correct order: ' + q.o.map((e, k) => (k + 1) + ". " + esc(e)).join(" &nbsp; ") + "</p>" : "");
    } else {
      answers = '<div class="answers">' + it.order.map((oi, k) => {
        const removed = oi === it.removed;
        let cls = "lz ans";
        if (removed) cls += " gone";
        if (it.sel === oi) cls += " sel";
        if (done) { if (oi === q.a) cls += " right"; else if (it.sel === oi) cls += " wrong"; else cls += " dim"; }
        return '<button class="' + cls + '" data-act="pick" data-v="' + oi + '"' + (done || removed ? " disabled" : "") + '><span class="al">' + LETTERS[k] + ':</span><span class="at">' + (removed ? "" : esc(q.o[oi])) + "</span></button>";
      }).join("") + "</div>";
    }
    const canLock = !done && (q.f === "order" ? it.picked.length === 3 : it.sel !== undefined);
    const fb = done ? feedbackHTML(it) : "";
    return '<header class="topbar playbar"><button class="iconbtn" data-act="quit" aria-label="Leave round">' + I.back + '</button><h1 class="tb-title">' + head + '</h1><span class="tb-score">' + correctSoFar + (play.goal ? " / " + play.goal : "") + "</span></header>" +
      '<main class="play">' +
      '<div class="stage">' +
      '<div class="qmeta"><span>Question ' + (play.i + 1) + " of " + play.items.length + '</span><span class="fmt">' + C.FORMAT_INFO[q.f].name + "</span>" + (it.help ? '<span class="helptag">' + I.hand + " Helping hand</span>" : "") + "</div>" +
      '<div class="lz question"><p>' + esc(q.q) + "</p></div>" +
      (it.help && q.f === "tf" && !done ? '<p class="hint">' + I.hand + " Hint: look at " + esc(q.r) + "</p>" : "") +
      answers +
      (canLock && S.settings.confirm ? '<button class="bigbtn orange lockin" data-act="lock">Lock in my answer</button>' : "") +
      fb +
      "</div>" +
      '<aside class="side">' + ladderHTML() + "</aside>" +
      "</main>";
  }

  function feedbackHTML(it) {
    const r = play.results[play.i], q = it.q;
    let ans = "";
    if (q.f === "tf") ans = q.a ? "True" : "False";
    else if (q.f !== "order") ans = q.o[q.a];
    const last = play.i === play.items.length - 1;
    return '<section class="feedback ' + (r.correct ? "good" : "bad") + '" role="status">' +
      '<div class="fb-head">' + (r.correct ? "Correct!" : "Not quite.") + "</div>" +
      (ans && !r.correct ? '<div class="fb-ans">The answer is <b>' + esc(ans) + "</b>.</div>" : "") +
      '<div class="fb-note">' + esc(q.n) + "</div>" +
      '<div class="fb-ref">' + I.book + " " + esc(q.r) + "</div>" +
      '<button class="bigbtn gold" data-act="next">' + (last ? "See my result" : "Next question") + "</button>" +
      "</section>";
  }

  function resultView() {
    const R = play.result;
    if (play.mode === "warmup") {
      return topbar("Warm-up") + '<main class="result"><div class="score">' + R.score + " <small>of " + play.items.length + "</small></div>" +
        "<p>Questions you answer correctly on two different days become mastered and join your Bible shelf.</p>" +
        '<button class="bigbtn gold" data-act="home">Back home</button></main>';
    }
    const t = tierOf(play.idx);
    let body = '<div class="score">' + R.score + " <small>of 10</small></div>" +
      '<div class="goalline">Goal: ' + t.goal + " of 10</div>";
    if (R.passed) {
      body += '<h2 class="passed">Level ' + fmt(play.idx + 1) + " passed!</h2>" + stars(R.stars, "big") +
        (R.firstTry ? '<div class="lampmsg">' + I.lamp + " First try! A lamp is lit on your map.</div>" : "") +
        (R.newBest ? "" : (play.mode === "replay" ? "<p>Your best for this level stays at " + R.best + " of 10.</p>" : ""));
      if (R.chapterDone) body += '<button class="bigbtn gold" data-act="keepsake" data-c="' + chapterOf(play.idx) + '">Chapter complete: open your keepsake</button>';
      else if (play.mode === "level") body += '<button class="bigbtn gold" data-act="open-round" data-idx="' + S.frontier + '">Next: Level ' + fmt(S.frontier + 1) + "</button>";
      body += '<div class="btnrow"><button class="pillbtn" data-act="map">Map</button><button class="pillbtn" data-act="home">Home</button></div>';
    } else {
      body += '<h2 class="notyet">Not yet</h2><p>You needed ' + t.goal + ". Every try draws a fresh set of questions.</p>";
      if (play.mode === "level") {
        const nextHelp = helpLevel(play.idx);
        if (nextHelp && !play.helpCount) body += '<p class="helpready">' + I.hand + " A helping hand is ready for your next try.</p>";
        else if (nextHelp > play.helpCount) body += '<p class="helpready">' + I.hand + " A stronger helping hand is ready for your next try.</p>";
      }
      body += '<button class="bigbtn gold" data-act="open-round" data-idx="' + play.idx + '">Try again</button>' +
        '<div class="btnrow"><button class="pillbtn" data-act="map">Map</button><button class="pillbtn" data-act="home">Home</button></div>';
    }
    return topbar(play.mode === "replay" ? "Replay" : "Result") + '<main class="result">' + body + "</main>";
  }

  function shelfView() {
    const per = {};
    QS.forEach(q => { per[q.b] = per[q.b] || { total: 0, m: 0 }; per[q.b].total++; if (qs(q.id).st === "mastered") per[q.b].m++; });
    const shelf = (books, label) => '<h2 class="shelfh">' + label + '</h2><div class="shelf">' + books.map(b => {
      const p = per[b], pct = p ? Math.round(100 * p.m / p.total) : 0;
      return '<button class="spine' + (p ? "" : " empty") + (ui.shelfBook === b ? " open" : "") + '" data-act="spine" data-b="' + esc(b) + '" style="--fill:' + pct + '%"><span>' + esc(b) + "</span></button>";
    }).join("") + "</div>";
    let info = '<p class="shelfinfo">Tap a book to see your progress. A book fills as you master its questions.</p>';
    if (ui.shelfBook) {
      const p = per[ui.shelfBook];
      info = '<p class="shelfinfo"><b>' + esc(ui.shelfBook) + "</b>: " + (p ? p.m + " of " + p.total + " questions mastered." : "no questions about this book yet.") + "</p>";
    }
    return topbar("Bible shelf") + '<main class="shelfpage">' + info + shelf(C.BOOKS_OT, "Old Testament") + shelf(C.BOOKS_NT, "New Testament") + "</main>";
  }

  function keepsakeCard(c) {
    const p = passageFor(c);
    return '<article class="keepsake"><div class="ks-ch">Chapter ' + fmt(c + 1) + " · " + esc(chapterTitle(c)) + '</div><blockquote>' + esc(p.text) + '</blockquote><div class="ks-ref">' + esc(p.ref) + " (KJV)</div></article>";
  }
  function keepView() {
    const done = Math.floor(S.frontier / 15);
    let list = "";
    if (!done) list = '<p class="empty">Finish your first chapter (15 levels) to receive a keepsake card.</p>';
    else for (let c = done - 1; c >= Math.max(0, done - 60); c--) list += keepsakeCard(c);
    return topbar("Keepsakes") + '<main class="keep">' + list + "</main>";
  }

  function seg(name, options, current) {
    return '<div class="seg" role="radiogroup">' + options.map(([v, label]) =>
      '<button role="radio" aria-checked="' + (String(current) === String(v)) + '" class="' + (String(current) === String(v) ? "on" : "") + '" data-act="set" data-k="' + name + '" data-v="' + v + '">' + label + "</button>").join("") + "</div>";
  }
  function settingsView() {
    const s = S.settings;
    return topbar("Settings") + '<main class="settings">' +
      '<section><h2>Helping hand</h2><p>Offered after a few tries at your newest level. It narrows the choices but never lowers the goal.</p>' +
      seg("help", [["on", "On"], ["early", "Early"], ["off", "Off"]], s.help) + "</section>" +
      '<section><h2>Text size</h2>' + seg("text", [[1, "Normal"], [2, "Large"], [3, "Larger"]], s.text) + "</section>" +
      '<section><h2>Sound</h2>' + seg("sound", [[true, "On"], [false, "Off"]], s.sound) + "</section>" +
      '<section><h2>Confirm answers</h2><p>Ask me to lock in each answer before it counts.</p>' + seg("confirm", [[true, "On"], [false, "Off"]], s.confirm) + "</section>" +
      '<section><h2>About</h2><p>Pilgrim\'s Path has ' + fmt(TOTAL_LEVELS) + " levels and " + fmt(QS.length) + " questions. Questions are original and every answer gives a Bible reference. Keepsake passages are from the King James Version. Your progress is saved on this device only.</p></section>" +
      '<section><button class="pillbtn danger" data-act="reset">Start over…</button></section>' +
      "</main>";
  }

  /* ---------- modals ---------- */
  function showModal(html) { modal.innerHTML = '<div class="sheet" role="dialog" aria-modal="true">' + html + "</div>"; modal.hidden = false; }
  function closeModal() { modal.hidden = true; modal.innerHTML = ""; }

  function roundCard(idx) {
    const c = chapterOf(idx), t = tierOf(idx), rec = S.rounds[idx];
    const replay = idx < S.frontier;
    const hl = replay ? 0 : helpLevel(idx);
    let html = '<div class="rc-level">Level ' + fmt(idx + 1) + "</div>" +
      '<div class="rc-ch">Chapter ' + fmt(c + 1) + ", round " + (roundOf(idx) + 1) + " · " + esc(chapterTitle(c)) + "</div>" +
      '<div class="rc-tier"><span class="tier tier-' + tierKey(idx) + '">' + t.name + "</span></div>" +
      '<p class="rc-goal">Get <b>' + t.goal + " of 10</b> right to pass.</p>" +
      '<p class="rc-stars">' + t.two + " for two stars, " + t.three + " for three.</p>";
    if (replay && rec) html += '<p class="rc-best">Replay. Your best: ' + rec.best + " of 10 " + stars(rec.stars, "small") + "</p>";
    if (hl) {
      html += '<label class="helpbox">' + I.hand + '<span><b>A helping hand is ready.</b> On ' + hl + " of the hardest questions, one wrong answer will be taken away (or you get a hint).</span>" +
        '<input type="checkbox" id="usehelp" checked aria-label="Use the helping hand"></label>';
    }
    html += '<button class="bigbtn gold" data-act="start" data-idx="' + idx + '">' + (replay ? "Play again" : "Play") + "</button>" +
      '<button class="pillbtn" data-act="close">Not now</button>';
    showModal(html);
  }

  function formatIntro(f, after) {
    const info = C.FORMAT_INFO[f];
    showModal('<div class="rc-level">New question type</div><h2 class="fi-name">' + info.name + '</h2><p class="fi-how">' + info.how + '</p><button class="bigbtn gold" data-act="intro-ok">Got it</button>');
    pendingIntro = after;
  }
  let pendingIntro = null;

  /* ---------- round flow ---------- */
  function startRound(idx, useHelp) {
    const replay = idx < S.frontier;
    const hl = replay ? 0 : helpLevel(idx);
    const helpCount = useHelp ? hl : 0;
    const t = tierOf(idx);
    play = { mode: replay ? "replay" : "level", idx, goal: t.goal, items: buildItems(drawRound(idx), helpCount), i: 0, results: [], helpCount };
    ui.view = "play";
    maybeIntroThen(render);
  }
  function startWarmup() {
    const qsList = drawWarmup();
    if (!qsList.length) return;
    play = { mode: "warmup", idx: -1, goal: 0, items: buildItems(qsList, 0), i: 0, results: [], helpCount: 0 };
    ui.view = "play";
    render();
  }
  function maybeIntroThen(fn) {
    const f = play.items[play.i].q.f;
    if (!S.seenFormats[f]) {
      S.seenFormats[f] = true; save();
      fn(); formatIntro(f, null);
    } else fn();
  }

  function lockAnswer() {
    const it = play.items[play.i], q = it.q;
    let correct;
    if (q.f === "order") correct = it.picked.join(",") === "0,1,2";
    else correct = it.sel === q.a;
    play.results[play.i] = { correct, helped: it.help };
    recordAnswer(q, correct, it.help, play.idx);
    save();
    correct ? sfx.right() : sfx.wrong();
    render();
    const fb = app.querySelector(".feedback");
    if (fb) setTimeout(() => fb.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60);
  }

  function nextQuestion() {
    if (play.i < play.items.length - 1) {
      play.i++;
      maybeIntroThen(render);
    } else finishRound();
  }

  function finishRound() {
    const score = play.results.filter(r => r.correct).length;
    const ids = play.items.map(it => it.q.id);
    if (play.mode === "warmup") {
      play.result = { score }; ui.view = "result"; save(); render(); return;
    }
    const idx = play.idx, t = tierOf(idx);
    const passed = score >= t.goal;
    const starsN = !passed ? 0 : score >= t.three ? 3 : score >= t.two ? 2 : 1;
    S.recent[idx] = ids.concat(S.recent[idx] || []).slice(0, 20);
    const rec = S.rounds[idx] || { p: 0, best: 0, stars: 0, ft: false, att: 0, help: false };
    const result = { score, passed, stars: starsN, firstTry: false, chapterDone: false, newBest: score > rec.best, best: Math.max(rec.best, score) };
    if (play.mode === "level") {
      const before = rec.att;
      rec.att += 1;
      if (passed) {
        rec.p = 1; rec.ft = before === 0; rec.help = play.helpCount > 0;
        result.firstTry = rec.ft;
        S.frontier = Math.min(TOTAL_LEVELS - 1, idx + 1);
        S.counter = { idx: S.frontier, failed: 0 };
        result.chapterDone = roundOf(idx) === 14;
        ui.mapChapter = chapterOf(S.frontier);
      } else {
        if (S.counter.idx !== idx) S.counter = { idx, failed: 0 };
        S.counter.failed += 1;
      }
    }
    rec.best = Math.max(rec.best, score);
    rec.stars = Math.max(rec.stars, starsN);
    S.rounds[idx] = rec;
    save();
    play.result = result;
    ui.view = "result";
    render();
    if (passed) sfx.pass();
  }

  /* ---------- events ---------- */
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-act]");
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    switch (act) {
      case "home": closeModal(); ui.view = "home"; play = null; render(); break;
      case "settings": closeModal(); ui.view = "settings"; render(); break;
      case "map": closeModal(); ui.view = "map"; ui.mapChapter = chapterOf(S.frontier); render(); break;
      case "shelf": ui.view = "shelf"; ui.shelfBook = null; render(); break;
      case "keep": ui.view = "keep"; render(); break;
      case "warmup": startWarmup(); break;
      case "open-round": sfx.tap(); roundCard(+b.dataset.idx); break;
      case "pin": {
        const idx = +b.dataset.idx;
        if (idx > S.frontier) { showModal('<p class="rc-goal">Pass Level ' + fmt(S.frontier + 1) + " to keep going along the path.</p>" + '<button class="bigbtn gold" data-act="close">OK</button>'); break; }
        sfx.tap(); roundCard(idx); break;
      }
      case "start": {
        const box = document.getElementById("usehelp");
        const useHelp = box ? box.checked : false;
        closeModal(); startRound(+b.dataset.idx, useHelp); break;
      }
      case "close": closeModal(); break;
      case "intro-ok": closeModal(); break;
      case "ch-prev": ui.mapChapter = Math.max(0, ui.mapChapter - 1); render(); break;
      case "ch-next": ui.mapChapter = Math.min(C.TOTAL_CHAPTERS - 1, ui.mapChapter + 1); render(); break;
      case "ch-here": ui.mapChapter = chapterOf(S.frontier); render(); break;
      case "pick": {
        const it = play.items[play.i];
        const v = b.dataset.v;
        it.sel = it.q.f === "tf" ? v === "true" : +v;
        sfx.tap();
        if (!S.settings.confirm) lockAnswer(); else render();
        break;
      }
      case "pick-order": {
        const it = play.items[play.i];
        const v = +b.dataset.v;
        if (!it.picked.includes(v)) it.picked.push(v);
        sfx.tap();
        if (it.picked.length === 3 && !S.settings.confirm) lockAnswer(); else render();
        break;
      }
      case "order-clear": { const it = play.items[play.i]; it.picked = it.help ? [0] : []; render(); break; }
      case "lock": lockAnswer(); break;
      case "next": nextQuestion(); break;
      case "quit":
        if (play && play.results.length && play.mode !== "warmup") {
          showModal('<p class="rc-goal">Leave this level? This try will not count, and nothing is lost.</p><button class="bigbtn gold" data-act="close">Keep playing</button><button class="pillbtn" data-act="leave">Leave</button>');
        } else { ui.view = "home"; play = null; render(); }
        break;
      case "leave": closeModal(); ui.view = "home"; play = null; render(); break;
      case "keepsake": showModal(keepsakeCard(+b.dataset.c) + '<button class="bigbtn gold" data-act="open-round-close" data-idx="' + S.frontier + '">On to Level ' + fmt(S.frontier + 1) + '</button><button class="pillbtn" data-act="close">Close</button>'); break;
      case "open-round-close": closeModal(); roundCard(+b.dataset.idx); break;
      case "spine": ui.shelfBook = b.dataset.b; render(); break;
      case "set": {
        const k = b.dataset.k; let v = b.dataset.v;
        if (k === "text") v = +v; else if (k === "sound" || k === "confirm") v = v === "true";
        S.settings[k] = v; save(); render(); if (k === "sound" && v) sfx.tap();
        break;
      }
      case "reset": showModal('<p class="rc-goal">Start over from Level 1? This clears all progress, stars and keepsakes. It cannot be undone.</p><button class="pillbtn danger" data-act="reset-yes">Yes, start over</button><button class="bigbtn gold" data-act="close">Keep my progress</button>'); break;
      case "reset-yes": { const st = S.settings; S = freshState(); S.settings = st; save(); closeModal(); ui.view = "home"; ui.mapChapter = 0; render(); break; }
    }
  });
  modal.addEventListener("click", e => { if (e.target === modal) closeModal(); });

  // Debug and test hook (read-only use recommended).
  window.PP = { get state() { return S; }, drawRound, helpLevel, tierKey, themeOf, chapterThemes, render, QS };

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  render();
})();
