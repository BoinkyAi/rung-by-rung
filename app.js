/* Rung by Rung — app logic. Plain JS, no build step, progress kept in localStorage. */
(function () {
  "use strict";
  const D = window.RBR_DATA, V = window.RBR_VIDEOS || {};
  const TIER = {}; D.TIERS.forEach(t => { TIER[t.n] = t; });
  const TRACK = {}; D.TRACKS.forEach(t => { TRACK[t.id] = t; });
  const EX = {}; D.EX.forEach(e => { EX[e.id] = e; });
  const STEPS = {}; D.TRACKS.forEach(t => { STEPS[t.id] = D.EX.filter(e => e.track === t.id); });
  const STRENGTH = D.TRACKS.filter(t => t.kind === "strength").map(t => t.id);
  const SKILLS = D.TRACKS.filter(t => t.kind === "skill").map(t => t.id);
  const WARM = {}; D.WARMUPS.forEach(w => { WARM[w.id] = w; });
  const COOL = {}; D.COOLDOWNS.forEach(c => { COOL[c.id] = c; });
  const FOOT = {}; (D.FOOTCARE || []).forEach(f => { FOOT[f.id] = f; });
  const PLAN_V = 5;
  let MIGRATED = false;

  const EQUIP = [
    { k: "ladder", label: "Swedish ladder (wall bars)" },
    { k: "bar", label: "Pull-up bar (most ladders include one)" },
    { k: "dip", label: "Dip bars (ladder attachment or parallel bars)" },
    { k: "rings", label: "Gymnastic rings (e.g. hung from the ladder's pull-up bar)" },
    { k: "stairs", label: "Stairs or a sturdy step" },
    { k: "slackboard", label: "GIBBON slackboard (balance)" },
    { k: "walkpad", label: "Walking pad" },
    { k: "low", label: "Low bar or sturdy table for rows" },
    { k: "band", label: "Resistance band" },
    { k: "box", label: "Bench, box, couch or sturdy chair" },
    { k: "pole", label: "Vertical pole or post" }
  ];
  const EQUIP_LABEL = { ladder: "Swedish ladder", bar: "pull-up bar", dip: "dip bars", rings: "rings", low: "low bar / table", band: "resistance band", box: "bench, box or couch", pole: "pole", stairs: "stairs or a step", slackboard: "slackboard", walkpad: "walking pad" };
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const DOW_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  /* Day templates. 1–3 training days a week = full body; 4+ = a three-way split. */
  const FULL = [
    { key: "A", name: "Full body A", style: "strength", skillPref: ["handstand", "planche", "flag"], slots: ["push", "pull", "squat", "dip", "hinge", "row"] },
    { key: "B", name: "Full body B", style: "volume", skillPref: ["frontlever", "backlever", "muscleup", "flag"], slots: ["hspush", "row", "hinge", "pull", "squat", "dip"] },
    { key: "C", name: "Full body C", style: "density", skillPref: ["flag", "handstand", "planche", "frontlever"], slots: ["dip", "pull", "squat", "push", "row", "hspush"] }
  ];
  const SPLIT = [
    { key: "P", name: "Push & legs", style: "strength", skillPref: ["handstand", "planche"], slots: ["push", "hspush", "squat", "dip", "hinge", "row"] },
    { key: "L", name: "Pull & core", style: "volume", skillPref: ["frontlever", "backlever", "muscleup", "flag"], slots: ["pull", "row", "hinge", "squat", "dip", "push"] },
    { key: "S", name: "Skills & full body", style: "density", skillPref: ["flag", "handstand", "planche", "frontlever", "backlever", "muscleup"], slots: ["push", "pull", "squat", "row", "hspush", "dip"] }
  ];
  const STYLE = {
    strength: { label: "Strength day", note: "Full rest between sets. Fewer, cleaner reps." },
    volume: { label: "Volume day", note: "Normal rest, plus a back-off set of the easier step on your first two moves." },
    density: { label: "Density day", note: "Moves are paired (A1/A2). Alternate them with about 60 seconds of rest." }
  };
  const FALLBACK = { pull: "row", dip: "push", hspush: "push" };
  /* cool-down items that repeat a mobility-path step */
  const MOB_DUP = { "deep-squat-hold": "c-squat", "ladder-hamstring-stretch": "c-hamstring", "shoulder-opener": "c-shoulder" };
  /* warm-up / cool-down / finisher items that are the same move as an exercise card: never both on one day */
  const SAME_MOVE = { "w-hang": "dead-hang", "c-hang": "dead-hang", "fin-hang": "dead-hang", "w-scap-pull": "scapular-pulls", "w-shoulder-opener": "shoulder-opener" };
  const repeats = (id, dup) => !!(SAME_MOVE[id] && dup && dup.has(SAME_MOVE[id]));

  /* ---------------- state ---------------- */
  const KEY = "rungbyrung.v1";
  function defaults() {
    const level = {}; D.TRACKS.forEach(t => { level[t.id] = 0; });
    return {
      v: 1, mig: 2, onboarded: false,
      settings: { days: [1, 3, 5], minutes: 35, theme: "auto", footcare: true,
        equip: { ladder: true, bar: true, dip: true, rings: true, stairs: true, slackboard: true, walkpad: true, low: false, band: false, box: true, pole: false },
        goals: ["handstand", "flag", "frontlever"] },
      level, log: {}, plans: {}, drafts: {}, shuffle: {}, swaps: {}
    };
  }
  function load() {
    const base = defaults();
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.v === 1) {
        s.settings = Object.assign(base.settings, s.settings || {});
        s.settings.equip = Object.assign(defaults().settings.equip, (s.settings && s.settings.equip) || {});
        s.level = Object.assign(base.level, s.level || {});
        ["log", "plans", "drafts", "shuffle", "swaps"].forEach(k => { if (!s[k] || typeof s[k] !== "object") s[k] = {}; });
        if (!s.mig || s.mig < 2) {
          /* v2: rings + dip bar on the ladder, stairs, slackboard, walking pad and plantar-fasciitis care */
          Object.assign(s.settings.equip, { rings: true, dip: true, stairs: true, slackboard: true, walkpad: true });
          s.settings.footcare = true; s.mig = 2; s.plans = {}; MIGRATED = true;
        }
        return s;
      }
    } catch (e) { /* fall through */ }
    return base;
  }
  let S = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("Couldn't save — storage is full or blocked."); } }

  /* ---------------- helpers ---------------- */
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parseYmd(s) { const p = s.split("-").map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  const FORCED_TODAY = (new URLSearchParams(location.search)).get("today");
  function todayStr() { return FORCED_TODAY && /^\d{4}-\d{2}-\d{2}$/.test(FORCED_TODAY) ? FORCED_TODAY : ymd(new Date()); }
  function addDays(s, n) { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
  function weekStart(s) { const d = parseYmd(s); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return ymd(d); }
  function weekIndex(s) { return Math.round((parseYmd(weekStart(s)) - new Date(2024, 0, 1)) / 604800000); }
  function prettyDate(s) { const d = parseYmd(s); return DOW_LONG[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()]; }
  function hashStr(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rngFrom(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function shuffled(arr, rng) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function sortDays(days) { return days.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)); }
  function fmtSecs(s) { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return m ? m + ":" + pad(s % 60) : s + " s"; }
  function unit(e) { return e.type === "hold" ? "s" : (e.target === 1 ? "rep" : "reps"); }
  function rxText(e, sets) { const n = sets || e.sets; return n + " × " + e.target + (e.type === "hold" ? " s" : " reps") + (e.side ? " per side" : ""); }
  function thumb(id, q) { return "https://i.ytimg.com/vi/" + id + "/" + (q || "mqdefault") + ".jpg"; }

  /* ---------------- levels & rules ---------------- */
  function lvl(track) { return Math.max(0, Math.min(S.level[track] || 0, STEPS[track].length)); }
  function idxOf(exId) { const e = EX[exId]; return STEPS[e.track].indexOf(e); }
  function currentEx(track) { const st = STEPS[track]; return st[Math.min(lvl(track), st.length - 1)]; }
  function trackDone(track) { return lvl(track) >= STEPS[track].length; }
  function reached(track, exId) { return lvl(track) >= idxOf(exId); }
  function reqMet(e) { return (e.req || []).every(r => reached(r[0], r[1])); }
  function reqText(e) { return (e.req || []).filter(r => !reached(r[0], r[1])).map(r => EX[r[1]].name + " (" + TRACK[r[0]].name + " path)").join(" and "); }
  function equipOk(e) { return (e.needs || []).every(g => g.some(k => S.settings.equip[k])); }
  function needsText(e) { return (e.needs || []).map(g => g.map(k => EQUIP_LABEL[k]).join(" or ")).join(" + "); }
  function status(e) {
    const i = idxOf(e.id), L = lvl(e.track);
    if (i < L) return "done";
    if (i === L) return reqMet(e) ? "current" : "locked";
    return reqMet(e) ? "next" : "locked";
  }
  function prevStep(e) { const st = STEPS[e.track], i = st.indexOf(e); return i > 0 ? st[i - 1] : null; }
  function nextStep(e) { const st = STEPS[e.track], i = st.indexOf(e); return i < st.length - 1 ? st[i + 1] : null; }
  function pickForTrack(track) {
    const st = STEPS[track], i = Math.min(lvl(track), st.length - 1), wanted = st[i];
    for (let j = i; j >= 0; j--) { const e = st[j]; if (equipOk(e) && reqMet(e)) return { ex: e, wanted: wanted, down: j < i }; }
    return null;
  }
  function overallTier() {
    const tiers = STRENGTH.map(t => trackDone(t) ? 7 : currentEx(t).lvl).sort((a, b) => a - b);
    return tiers[Math.floor((tiers.length - 1) / 2)];
  }
  function masteredCount() { return D.TRACKS.reduce((n, t) => n + Math.min(lvl(t.id), STEPS[t.id].length), 0); }
  function setLevel(track, n) { S.level[track] = Math.max(0, Math.min(n, STEPS[track].length)); save(); }

  /* ---------------- history ---------------- */
  function logDates() { return Object.keys(S.log).sort(); }
  function lastPerf(exId, beforeDate) {
    const dates = logDates().filter(d => d < beforeDate).reverse();
    for (const d of dates) { const it = (S.log[d].items || []).find(x => x.ex === exId && x.vals.some(v => v != null)); if (it) return { date: d, vals: it.vals }; }
    return null;
  }
  function aimsFor(e, sets, dateStr) {
    const last = lastPerf(e.id, dateStr);
    const inc = e.type === "hold" ? (e.target >= 30 ? 5 : 2) : 1;
    const arr = [];
    for (let i = 0; i < sets; i++) {
      if (!last) { arr.push(e.target); continue; }
      const nums = last.vals.filter(v => v != null);
      const lv = last.vals[i] != null ? last.vals[i] : Math.min.apply(null, nums);
      arr.push(Math.min(e.target, Math.max(1, lv + inc)));
    }
    return { aims: arr, last: last };
  }
  function streak() {
    /* Days with activity, counted backwards; a rest day without activity is skipped, a missed training day ends it. */
    let n = 0, d = todayStr();
    if (!hasActivity(d)) d = addDays(d, -1);
    for (let i = 0; i < 400; i++, d = addDays(d, -1)) {
      if (hasActivity(d)) { n++; continue; }
      if (planFor(d).kind === "recovery") continue;
      break;
    }
    return n;
  }
  function hasActivity(d) { const L = S.log[d]; return !!(L && ((L.items || []).some(i => i.vals.some(v => v != null)) || (L.checks || 0) > 0 || L.finished)); }

  /* ---------------- workout generator ---------------- */
  function cfgFor(minutes) {
    if (minutes <= 20) return { warm: 3, mains: 2, cool: 1, skills: 1, abs: 1, legsx: 1, balance: false, foot: 1 };
    if (minutes <= 35) return { warm: 4, mains: 3, cool: 1, skills: 1, abs: 1, legsx: 2, balance: true, foot: 2 };
    return { warm: 5, mains: 4, cool: 2, skills: 2, abs: 2, legsx: 2, balance: true, foot: 2 };
  }
  function dayNum(s) { return Math.round((parseYmd(s) - new Date(2024, 0, 1)) / 86400000); }
  function isTrainDay(s) { return (S.settings.days || []).includes(parseYmd(s).getDay()); }
  function calfDay(s) {
    /* Heavy calf work every other day at most: the first training day after a rest day is a calf day, then alternate. */
    if (!isTrainDay(s)) return false;
    let k = 1; while (k <= 7 && isTrainDay(addDays(s, -k))) k++;
    if (k > 7) return dayNum(s) % 2 === 0;
    return (k - 1) % 2 === 0;
  }
  function accCard(prefix, tr, used) {
    const p = pickForTrack(tr);
    if (!p || used.has(p.ex.id)) return null;
    const c = { slot: prefix + tr, track: tr, ex: p.ex.id };
    if (p.down) c.note = downNote(p);
    used.add(p.ex.id);
    return c;
  }
  function genPlan(dateStr) {
    const s = S.settings, d = parseYmd(dateStr), dow = d.getDay();
    const days = sortDays(s.days || []);
    const rng = rngFrom(hashStr(dateStr + "|" + (S.shuffle[dateStr] || 0)));
    if (!days.includes(dow)) return recoveryPlan(dateStr, rng);
    const n = days.length, ord = days.indexOf(dow), wk = weekIndex(dateStr);
    const plans = n <= 3 ? FULL : SPLIT;
    const seq = wk * n + ord;
    const P = plans[seq % plans.length];
    const cfg = cfgFor(s.minutes);
    const style = s.minutes <= 20 ? "density" : P.style;
    const notes = [];

    const skills = chooseSkills(P, seq, cfg.skills, notes);
    const mains = [], used = new Set(skills.map(x => x.ex));
    for (const tr0 of P.slots) {
      if (mains.length >= cfg.mains) break;
      let tr = tr0, pick = pickForTrack(tr);
      if (!pick && FALLBACK[tr]) { tr = FALLBACK[tr]; pick = pickForTrack(tr); if (pick) notes.push("No equipment for the " + TRACK[tr0].name + " path yet — extra " + TRACK[tr].name + " work instead."); }
      if (!pick || used.has(pick.ex.id)) continue;
      const m = { slot: "m" + mains.length, track: tr, ex: pick.ex.id };
      if (pick.down) m.note = downNote(pick);
      mains.push(m); used.add(pick.ex.id);
    }
    if (style === "density") mains.forEach((m, i) => { m.pair = String.fromCharCode(65 + Math.floor(i / 2)) + ((i % 2) + 1); });
    if (style === "volume") mains.slice(0, 2).forEach(m => { const p = prevStep(EX[m.ex]); if (p && equipOk(p)) m.backoff = p.id; });

    /* abs & core: the core path plus the abs path (one of them, alternating, on 20-minute days) */
    const abs = (cfg.abs >= 2 ? ["core", "abs"] : [seq % 2 === 0 ? "abs" : "core"]).map(tr => accCard("a-", tr, used)).filter(Boolean);
    /* glutes every training day; calves (plantar fascia strength) every other day */
    const calf = calfDay(dateStr) && (s.footcare || s.minutes >= 50);
    const legTracks = cfg.legsx >= 2 ? (calf ? ["glutes", "calves"] : ["glutes"]) : [calf ? "calves" : "glutes"];
    const extra = legTracks.map(tr => accCard("x-", tr, used)).filter(Boolean);
    const bal = cfg.balance && s.equip.slackboard ? accCard("b-", "balance", used) : null;

    const mob = pickForTrack("mobility");
    const dup = new Set();
    skills.concat(mains, abs, extra, bal ? [bal] : []).forEach(c => { dup.add(c.ex); if (c.backoff) dup.add(c.backoff); });
    if (mob) dup.add(mob.ex.id);
    const warm = chooseWarm(skills, mains.concat(abs, extra), cfg.warm, rng, dup);
    const cool = chooseCool(cfg.cool, rng, (mob && MOB_DUP[mob.ex.id] ? [MOB_DUP[mob.ex.id]] : []).concat(D.COOLDOWNS.filter(c => repeats(c.id, dup)).map(c => c.id)));
    const foot = s.footcare ? chooseFoot(1, rng) : [];
    const fin = (s.minutes >= 50 || (s.minutes > 20 && rng() < 0.5)) ? chooseFinisher(mains, rng, dup) : null;
    return { v: PLAN_V, date: dateStr, kind: "train", key: P.key, name: P.name, style, minutes: s.minutes, skills, mains, abs, extra, bal, calf,
      mob: mob ? { slot: "mob", track: "mobility", ex: mob.ex.id } : null, warm, cool, foot, fin, notes };
  }
  function downNote(pick) {
    const w = pick.wanted;
    if (!reqMet(w)) return w.name + " unlocks when you reach " + reqText(w) + ". Doing " + pick.ex.name + " for now.";
    return "You're on " + w.name + ", which needs " + needsText(w) + ". Doing " + pick.ex.name + " for now.";
  }
  function chooseSkills(P, seq, count, notes) {
    const goals = (S.settings.goals || []).filter(g => TRACK[g]);
    const ok = [], locked = [];
    goals.forEach(g => { const p = pickForTrack(g); if (p && !p.down) ok.push(g); else locked.push(g); });
    locked.forEach(g => { const w = currentEx(g); notes.push(TRACK[g].name + ": " + (reqMet(w) ? "needs " + needsText(w) : "unlocks when you reach " + reqText(w)) + "."); });
    let pool = ok.length ? ok : (pickForTrack("handstand") ? ["handstand"] : []);
    const pref = pool.filter(g => P.skillPref.includes(g)), rest = pool.filter(g => !P.skillPref.includes(g));
    const out = [];
    const first = pref.length ? pref[seq % pref.length] : (rest.length ? rest[seq % rest.length] : null);
    if (first) out.push(first);
    const others = pool.filter(g => g !== first);
    if (count > 1 && others.length) out.push(others[seq % others.length]);
    return out.map((tr, i) => ({ slot: "s" + i, track: tr, ex: pickForTrack(tr).ex.id }));
  }
  function chooseWarm(skills, list, count, rng, dup) {
    const tracks = new Set(list.map(m => m.track).concat(skills.map(x => x.track)));
    const has = l => l.some(t => tracks.has(t));
    const eq = S.settings.equip, foot = !!S.settings.footcare;
    const avail = w => !repeats(w.id, dup) && (!w.ladder || eq.ladder || ((w.id === "w-hang" || w.id === "w-scap-pull") && eq.bar)) && (!w.equip || eq[w.equip]) && !(foot && w.impact);
    const starts = ["w-walkpad", "w-jacks", "w-march"];
    const must = [eq.walkpad ? "w-walkpad" : (foot ? "w-march" : "w-jacks")];
    if (has(["push", "hspush", "dip", "handstand", "planche", "flag", "core", "abs"])) must.push("w-wrists");
    /* pull primer: the ladder hang, or scap pulls when today's workout already has a dead hang */
    if (has(["pull", "row", "frontlever", "backlever", "muscleup", "flag"])) { const pr = ["w-hang", "w-scap-pull"].find(id => avail(WARM[id])); if (pr) must.push(pr); }
    if (has(["squat", "hinge", "glutes"])) must.push(eq.ladder ? (rng() < 0.5 ? "w-squat-sway" : "w-leg-swings") : "w-good-morning");
    const rest = shuffled(D.WARMUPS.filter(w => avail(w) && !must.includes(w.id) && !starts.includes(w.id) && w.id !== "w-ankles"), rng).map(w => w.id);
    const ids = must.concat(rest).slice(0, Math.max(count, must.length));
    const order = D.WARMUPS.map(w => w.id);
    return ids.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }
  function chooseCool(count, rng, skip) {
    const eq = S.settings.equip;
    const pool = D.COOLDOWNS.filter(c => (!c.ladder || eq.ladder || (c.id === "c-hang" && eq.bar)) && (!c.equip || eq[c.equip]) && !skip.includes(c.id));
    return shuffled(pool, rng).slice(0, count).map(c => c.id);
  }
  function chooseFoot(count, rng) {
    /* one calf stretch a day, rotating between the stair dip, the ladder dip and the wall lean (whatever the house has) */
    const eq = S.settings.equip;
    return shuffled(D.FOOTCARE.filter(f => !f.equip || eq[f.equip]), rng).slice(0, count).map(f => f.id);
  }
  function chooseFinisher(mains, rng, dup) {
    const opts = [];
    const m = mains.find(x => ["push", "pull", "squat", "dip", "row"].includes(x.track));
    if (m) {
      const e = EX[m.ex], p = prevStep(e) || e;
      if (p.type === "reps" && equipOk(p)) opts.push({ id: "fin-ladder", title: "Rep ladder", ex: p.id, vid: p.vid,
        text: "Climb 1-2-3-4-5 reps of " + p.name + ", resting about 15 seconds between rungs. Reached 5 with good form? Climb back down 4-3-2-1." });
    }
    if ((S.settings.equip.ladder || S.settings.equip.bar) && !repeats("fin-hang", dup)) opts.push({ id: "fin-hang", title: "Hang accumulation", vid: "no_ZdiJsLu4", text: "Collect 90 seconds of dead hang from the ladder or bar in as few sets as possible." });
    opts.push({ id: "fin-hollow", title: "Hollow-body accumulation", vid: "LlDNef_Ztsc", text: "Collect 2 minutes of hollow hold (or plank) in as few sets as possible." });
    if (S.settings.equip.walkpad) opts.push({ id: "fin-walk", title: "Walking-pad finisher", vid: "1fbUlzz2zfY", text: "10 minutes of brisk walking to finish — easy on the joints and good for recovery." });
    return opts[Math.floor(rng() * opts.length)];
  }
  function recoveryPlan(dateStr, rng) {
    const s = S.settings, mob = pickForTrack("mobility");
    const balP = s.equip.slackboard ? pickForTrack("balance") : null;
    const cool = chooseCool(2, rng, ["c-walkpad"].concat(mob && MOB_DUP[mob.ex.id] ? [MOB_DUP[mob.ex.id]] : []));
    const foot = s.footcare ? chooseFoot(1, rng) : [];
    const pull = pickForTrack("pull") || pickForTrack("row");
    return { v: PLAN_V, date: dateStr, kind: "recovery", key: "R", name: "Recovery & mobility", minutes: 20,
      mob: mob ? { slot: "mob", track: "mobility", ex: mob.ex.id } : null,
      bal: balP ? { slot: "b-balance", track: "balance", ex: balP.ex.id } : null,
      cool, foot, skills: [], mains: [], abs: [], extra: [], warm: [], fin: null, notes: [],
      gtg: pull ? pull.ex.id : null };
  }
  function planFor(dateStr) {
    const fz = S.plans[dateStr];
    return tidy(fz && fz.v === PLAN_V ? fz : genPlan(dateStr), dateStr);
  }
  function tidy(plan, dateStr) {
    /* Saved plans (and swaps) can still pair a dead hang with the ladder hang: hide the repeat at display time.
       The saved plan, sets and ticks are never changed, and an item already ticked stays visible. */
    if (plan.kind !== "train") return plan;
    const dup = new Set(), ck = (S.drafts[dateStr] || {}).check || {};
    cards(plan).forEach(c => { const e = effEx(dateStr, c); if (e) dup.add(e.id); if (c.backoff) dup.add(c.backoff); });
    const keep = id => ck[id] || !repeats(id, dup);
    const warm = plan.warm.filter(keep), cool = plan.cool.filter(keep), fin = plan.fin && !keep(plan.fin.id) ? null : plan.fin;
    if (warm.length === plan.warm.length && cool.length === plan.cool.length && fin === plan.fin) return plan;
    return Object.assign({}, plan, { warm, cool, fin });
  }
  function freeze(dateStr) { if (!S.plans[dateStr]) { S.plans[dateStr] = genPlan(dateStr); } }
  function cards(plan) { return plan.skills.concat(plan.mains, plan.abs || [], plan.extra || [], plan.bal ? [plan.bal] : [], plan.mob ? [plan.mob] : []); }
  function isAcc(c) { return /^(a-|x-|b-)/.test(c.slot); }
  function effEx(dateStr, c) { const sw = (S.swaps[dateStr] || {})[c.slot]; return EX[sw] || EX[c.ex]; }
  function setsFor(plan, c, e) { return e.sets; }
  function restFor(plan, c, e) {
    if (c.slot === "mob" || isAcc(c)) return e.rest;
    if (plan.style === "strength") return Math.max(e.rest, 120);
    if (plan.style === "density" && c.pair) return 60;
    return e.rest;
  }
  function workSecs(e) { return (e.type === "hold" ? e.target : e.target * (e.tempo && /3 s up/.test(e.tempo) ? 8 : 3.5)) * (e.side ? 2 : 1); }
  function estimateMin(plan) {
    if (plan.kind === "recovery") return 20;
    let sec = plan.warm.reduce((t, id) => t + (id === "w-walkpad" ? 180 : 50), 0) + (plan.foot || []).length * 60;
    cards(plan).forEach(c => {
      const e = EX[c.ex], sets = setsFor(plan, c, e), w = workSecs(e);
      if (isAcc(c)) { sec += sets * w + 20; return; } /* abs, glutes, calves, balance: done in the rests between strength sets */
      const rest = plan.style === "density" && c.pair ? 30 : restFor(plan, c, e);
      sec += sets * w + (sets - 1) * rest + 30 + (c.backoff ? 75 : 0);
    });
    sec += (plan.cool || []).length * 50 + (plan.fin ? (plan.fin.id === "fin-walk" ? 600 : 300) : 0);
    return Math.round(sec / 60);
  }

  /* ---------------- drafts & logging ---------------- */
  function draft(dateStr) { if (!S.drafts[dateStr]) S.drafts[dateStr] = { sets: {}, check: {}, levelUps: [] }; return S.drafts[dateStr]; }
  function syncLog(dateStr) {
    const plan = planFor(dateStr), dr = S.drafts[dateStr];
    if (!dr) { delete S.log[dateStr]; return; }
    const items = [];
    cards(plan).forEach(c => {
      const e = effEx(dateStr, c), vals = dr.sets[c.slot] || [];
      if (vals.some(v => v != null)) items.push({ slot: c.slot, ex: e.id, vals: vals.slice(0, setsFor(plan, c, e)).map(v => v == null ? null : v) });
      const bo = dr.sets[c.slot + "-bo"];
      if (c.backoff && bo && bo[0] != null) items.push({ slot: c.slot + "-bo", ex: c.backoff, vals: [bo[0]], backoff: true });
    });
    const checks = Object.keys(dr.check || {}).filter(k => dr.check[k]).length;
    const prev = S.log[dateStr] || {};
    if (!items.length && !checks && !prev.finished) { delete S.log[dateStr]; return; }
    S.log[dateStr] = { kind: plan.kind, key: plan.key, name: plan.name, items, checks, levelUps: dr.levelUps || [], finished: !!prev.finished, ts: Date.now() };
  }
  function goalHit(plan, c, dateStr) {
    const e = effEx(dateStr, c), vals = ((S.drafts[dateStr] || {}).sets || {})[c.slot] || [];
    const n = setsFor(plan, c, e);
    if (n < e.sets) return false;
    for (let i = 0; i < n; i++) if (vals[i] == null || vals[i] < e.target) return false;
    return true;
  }

  /* ---------------- timers ---------------- */
  let timer = null, actx = null;
  function beep() {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.22, 0.44].forEach(t => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(actx.destination);
        g.gain.setValueAtTime(0.0001, actx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.25, actx.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + t + 0.18);
        o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.2);
      });
    } catch (e) { /* audio not available */ }
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  }
  /* short tick for the get-ready count-in */
  function blip(freq, dur) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain(), t0 = actx.currentTime;
      o.frequency.value = freq; o.connect(g); g.connect(actx.destination);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { /* audio not available */ }
  }
  const GET_READY = 3; /* seconds to get into position before a hold timer starts counting */
  /* Keep the screen on while any timer runs (Screen Wake Lock API), and take it back when the page returns to view. */
  let wakeLock = null, wakePending = false, wakeTipShown = false;
  function wakeTip() {
    if (wakeTipShown) return; wakeTipShown = true;
    toast("If the screen still turns off: Settings › Display & Brightness › Auto-Lock › Never while you train (Low Power Mode also forces it off).");
  }
  function keepAwake(on) {
    if (!on) { if (wakeLock) { const w = wakeLock; wakeLock = null; w.release().catch(() => {}); } return; }
    if (wakeLock || wakePending) return;
    if (!("wakeLock" in navigator)) { wakeTip(); return; }
    wakePending = true;
    navigator.wakeLock.request("screen").then(w => {
      wakePending = false;
      if (!timer) { w.release().catch(() => {}); return; }
      wakeLock = w; w.addEventListener("release", () => { if (wakeLock === w) wakeLock = null; });
    }).catch(() => { wakePending = false; wakeTip(); });
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && timer && timer.kind !== "done") keepAwake(true); });
  function stopTimer() { if (timer) { clearInterval(timer.int); timer = null; } const b = $("#timerbar"); b.hidden = true; b.className = "timerbar"; keepAwake(false); }
  function startRest(sec, label) {
    stopTimer();
    const end = Date.now() + sec * 1000;
    timer = { kind: "rest", end, label, int: setInterval(tick, 250) };
    keepAwake(true);
    tick();
  }
  function startHold(dateStr, slot, label) {
    stopTimer();
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); } catch (e) { /* ignore */ }
    timer = { kind: "hold", start: Date.now() + GET_READY * 1000, ready: GET_READY, dateStr, slot, label, int: setInterval(tick, 100) };
    keepAwake(true);
    blip(660, 0.12);
    tick();
  }
  function tick() {
    const b = $("#timerbar");
    if (!timer) { b.hidden = true; return; }
    b.hidden = false;
    if (timer.kind === "rest") {
      const left = Math.ceil((timer.end - Date.now()) / 1000);
      if (left <= 0) {
        clearInterval(timer.int); beep();
        b.className = "timerbar go";
        b.innerHTML = '<span class="tb-label">Rest over — next set!</span><button class="tb-btn" data-act="timer-close">OK</button>';
        timer = { kind: "done", int: setTimeout(() => { if (timer && timer.kind === "done") stopTimer(); }, 6000) };
        return;
      }
      b.className = "timerbar";
      b.innerHTML = '<span class="tb-label">Rest ' + esc(timer.label || "") + '</span><span class="tb-time">' + fmtSecs(left) + '</span>' +
        '<button class="tb-btn" data-act="timer-add">+15 s</button><button class="tb-btn" data-act="timer-close" aria-label="Skip rest">Skip</button>';
    } else if (timer.kind === "hold") {
      const now = Date.now();
      if (now < timer.start) {
        const left = Math.ceil((timer.start - now) / 1000);
        if (left !== timer.ready) { timer.ready = left; blip(660, 0.12); }
        b.className = "timerbar ready";
        b.innerHTML = '<span class="tb-label">Get into position · ' + esc(timer.label) + '</span><span class="tb-time">' + left + '</span><button class="tb-btn" data-act="timer-close">Cancel</button>';
        return;
      }
      if (!timer.went) { timer.went = true; blip(990, 0.35); if (navigator.vibrate) navigator.vibrate(150); }
      const el = (now - timer.start) / 1000;
      b.className = "timerbar hold";
      b.innerHTML = '<span class="tb-label">Hold · ' + esc(timer.label) + '</span><span class="tb-time">' + el.toFixed(1) + ' s</span>' +
        '<button class="tb-btn primary" data-act="hold-stop">Stop &amp; log</button><button class="tb-btn" data-act="timer-close">Cancel</button>';
    }
  }

  /* ---------------- UI shell ---------------- */
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.hidden = false; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.classList.remove("show"); setTimeout(() => { t.hidden = true; }, 250); }, 3200);
  }
  function applyTheme() {
    const th = S.settings.theme;
    document.documentElement.dataset.theme = th === "auto" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : th;
  }
  function route() {
    const h = location.hash.replace(/^#\/?/, "");
    const parts = h.split("/").filter(Boolean);
    return { page: parts[0] || "today", arg: parts[1] || null };
  }
  function render() {
    const r = route(), main = $("#main");
    $$(".nav a").forEach(a => a.classList.toggle("active", a.dataset.page === r.page || (r.page === "ex" && a.dataset.page === "skills")));
    let html = "";
    if (r.page === "today") html = viewToday(r.arg && /^\d{4}-\d{2}-\d{2}$/.test(r.arg) ? r.arg : todayStr());
    else if (r.page === "skills") html = viewSkills(r.arg);
    else if (r.page === "ex" && EX[r.arg]) html = viewEx(r.arg);
    else if (r.page === "progress") html = viewProgress();
    else if (r.page === "guide") html = viewGuide();
    else if (r.page === "settings") html = viewSettings();
    else if (r.page === "start") html = viewStart();
    else html = viewToday(todayStr());
    main.innerHTML = html;
    main.dataset.page = r.page;
    if (render._last !== location.hash) { window.scrollTo(0, 0); render._last = location.hash; }
    document.title = (r.page === "ex" && EX[r.arg] ? EX[r.arg].name + " · " : "") + "Rung by Rung — calisthenics to mastery";
  }
  function rerender() { const y = window.scrollY; render(); window.scrollTo(0, y); }

  /* ---------------- shared bits ---------------- */
  function ladderBadge(e) { return e.ladder ? '<span class="badge ladder" title="Has a Swedish ladder version">🪜 Ladder</span>' : ""; }
  function tierBadge(n) { return '<span class="badge tier t' + n + '">L' + n + "</span>"; }
  function statusPill(st) {
    const m = { done: ["✓ Mastered", "done"], current: ["▶ Current", "current"], next: ["Upcoming", "next"], locked: ["🔒 Locked", "locked"] }[st];
    return '<span class="pill ' + m[1] + '">' + m[0] + "</span>";
  }
  function videoBlock(id, name, big) {
    if (!id) return "";
    const v = V[id] || {};
    return '<div class="video' + (big ? " big" : "") + '" data-vid="' + esc(id) + '">' +
      '<button class="vplay" data-act="play" data-vid="' + esc(id) + '" aria-label="Play video: ' + esc(v.t || name) + '">' +
      '<img loading="lazy" src="' + thumb(id, big ? "hqdefault" : "mqdefault") + '" alt="">' +
      '<span class="vicon" aria-hidden="true"><svg viewBox="0 0 68 48"><path d="M66.5 7.7a8.5 8.5 0 0 0-6-6C55.2.4 34 .4 34 .4s-21.2 0-26.5 1.3a8.5 8.5 0 0 0-6 6C.2 13 .2 24 .2 24s0 11 1.3 16.3a8.5 8.5 0 0 0 6 6C12.8 47.6 34 47.6 34 47.6s21.2 0 26.5-1.3a8.5 8.5 0 0 0 6-6C67.8 35 67.8 24 67.8 24s0-11-1.3-16.3z" fill="#e33"/><path d="M27 34V14l18 10z" fill="#fff"/></svg></span></button>' +
      '<div class="vcap">' + (v.t ? "▶ " + esc(v.t) + ' <span class="muted">— ' + esc(v.c) + "</span>" : "") +
      ' · <a href="https://www.youtube.com/watch?v=' + esc(id) + '" target="_blank" rel="noopener">YouTube</a>' +
      ' · <a href="https://www.youtube.com/results?search_query=' + encodeURIComponent(name + " tutorial") + '" target="_blank" rel="noopener">more videos</a></div></div>';
  }
  function howBlock(e) {
    return '<ol class="how">' + e.how.map(x => "<li>" + esc(x) + "</li>").join("") + "</ol>" +
      '<ul class="tips">' + e.tips.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>" +
      (e.ladder ? '<div class="callout ladder"><b>🪜 On the Swedish ladder:</b> ' + esc(e.ladder) + "</div>" : "");
  }

  /* ---------------- TODAY ---------------- */
  /* Finished items fold to one line so what is left stands out. Tap a folded line to open it again.
     Display only: nothing is saved, so plans, sets and ticks are untouched. */
  const openDone = new Set();
  function cardDone(plan, c, dateStr) {
    const dr = S.drafts[dateStr]; if (!dr) return false;
    const e = effEx(dateStr, c), n = setsFor(plan, c, e), vals = (dr.sets || {})[c.slot] || [];
    for (let k = 0; k < n; k++) if (vals[k] == null) return false;
    if (c.backoff && (((dr.sets || {})[c.slot + "-bo"] || [])[0] == null)) return false;
    return n > 0;
  }
  function levelPending(plan, c, dateStr) {
    const dr = S.drafts[dateStr] || {}, e = effEx(dateStr, c);
    return !!goalHit(plan, c, dateStr) && !(dr.levelUps || []).includes(e.id) && idxOf(e.id) === lvl(e.track);
  }
  function cardItem(plan, c, dateStr, dr) { return { done: cardDone(plan, c, dateStr), pending: levelPending(plan, c, dateStr), html: exCard(plan, c, dateStr, dr) }; }
  function checkEntry(w, dateStr, dr) { return { done: !!(dr.check && dr.check[w.id]), pending: false, html: checkItem(w, dateStr, dr) }; }
  function group(items, wrap, head) { return { done: items.every(x => x.done), pending: items.some(x => x.pending), html: (head || "") + '<div class="' + wrap + '">' + items.map(x => x.html).join("") + "</div>" }; }
  function section(dateStr, key, title, sub, items, wrap, pre) {
    items = items.filter(Boolean);
    const total = items.length, all = total > 0 && items.every(x => x.done) && !items.some(x => x.pending), k = dateStr + "|sec|" + key;
    if (all && !openDone.has(k))
      return '<button class="secdone" data-act="toggle-done" data-key="' + esc(k) + '" aria-expanded="false"><span class="dtick">✓</span><span class="secname">' + esc(title) + '</span><span class="dsum">' + (total === 1 ? "done" : "all done") + '</span><span class="dchev" aria-hidden="true">▸</span></button>';
    const body = items.map(x => x.html).join("");
    return sectionHead(title, sub) + (all ? '<button class="linkbtn fold" data-act="toggle-done" data-key="' + esc(k) + '">Fold this section ▴</button>' : "") + (pre || "") + (wrap ? '<div class="' + wrap + '">' + body + "</div>" : body);
  }
  function viewToday(dateStr) {
    const today = todayStr(), plan = planFor(dateStr), dr = S.drafts[dateStr] || { sets: {}, check: {}, levelUps: [] };
    const logged = S.log[dateStr];
    const isToday = dateStr === today, isPast = dateStr < today;
    let h = "";
    if (!S.onboarded && isToday) {
      h += '<section class="card cta"><div><h2>Find your level in 2 minutes</h2><p>Answer a few questions and every path starts at the right step. Or just begin at Level 1 — the plan adjusts as you log.</p></div>' +
        '<div class="cta-actions"><a class="btn primary" href="#/start">Find my level</a><button class="btn" data-act="skip-onboard">Start at Level 1</button></div></section>';
    }
    const est = estimateMin(plan);
    const st = plan.kind === "train" ? STYLE[plan.style] : null;
    h += '<section class="hero"><div class="hero-date">' + (isToday ? "Today · " : "") + esc(prettyDate(dateStr)) + "</div>" +
      "<h1>" + esc(plan.name) + "</h1>" +
      '<div class="hero-meta">' + (st ? esc(st.label) + " · " : "") + "≈ " + est + " min" + (logged && logged.finished ? ' · <span class="ok">✓ Done</span>' : "") + "</div>" +
      (st ? '<p class="hero-note">' + esc(st.note) + "</p>" : '<p class="hero-note">A lighter day: loosen up on the ladder and let your muscles recover.</p>') +
      '<div class="hero-actions">' +
      (plan.kind === "train" ? '<div class="seg" role="group" aria-label="Session length">' + [20, 35, 50].map(m => '<button class="' + (S.settings.minutes === m ? "on" : "") + '" data-act="minutes" data-m="' + m + '">' + m + " min</button>").join("") + "</div>" : "") +
      '<button class="btn small" data-act="shuffle" data-date="' + dateStr + '" title="New warm-up, finisher and cool-down picks">↻ Shuffle extras</button></div></section>';
    h += weekStrip(dateStr);
    if (plan.notes && plan.notes.length) h += '<div class="notes">' + plan.notes.map(n => "<div>ℹ️ " + esc(n) + "</div>").join("") + "</div>";
    if (isPast && !logged) h += '<div class="notes"><div>Nothing logged on this day. This is what the plan would have been.</div></div>';
    if (dateStr > today) h += '<div class="notes"><div>Preview — the exact moves follow your levels on the day.</div></div>';

    if (plan.kind === "recovery") {
      const walkItem = S.settings.equip.walkpad
        ? { id: "r-walk", name: "Walking pad", dose: "20–30 min, easy pace", how: "Supportive shoes, relaxed pace — keep it pain-free.", vid: "1fbUlzz2zfY" }
        : { id: "r-walk", name: "Walk", dose: "20 min", how: "Easy pace, outside if you can, in supportive shoes." };
      h += section(dateStr, "rwalk", "Recovery flow", "≈ 20 min, easy", [checkEntry(walkItem, dateStr, dr)], "checklist");
      if (plan.bal) h += section(dateStr, "bal", "Balance", "slackboard next to the ladder", [cardItem(plan, plan.bal, dateStr, dr)]);
      if (plan.mob) h += section(dateStr, "mob", "Mobility", "on the ladder", [cardItem(plan, plan.mob, dateStr, dr)]);
      if ((plan.foot || []).length) h += section(dateStr, "foot", "Calf stretch", "heel dip or wall lean", plan.foot.map(id => checkEntry(FOOT[id], dateStr, dr)), "checklist");
      h += section(dateStr, "cool", "Stretch & core", "", plan.cool.map(id => checkEntry(COOL[id], dateStr, dr)).concat([checkEntry({ id: "r-core", name: "Easy core", dose: "2 × 20 s hollow hold or plank", how: "Gentle, nowhere near failure.", vid: "LlDNef_Ztsc" }, dateStr, dr)]), "checklist");
      if (plan.gtg) { const g = EX[plan.gtg]; h += '<div class="callout"><b>Optional — grease the groove:</b> 3–5 easy sets of <a href="#/ex/' + g.id + '">' + esc(g.name) + "</a> spread through the day, about half of your best. Never to failure.</div>"; }
      h += '<div class="finish"><button class="btn primary big" data-act="finish" data-date="' + dateStr + '">' + (logged && logged.finished ? "✓ Recovery done" : "Mark recovery done") + "</button></div>";
      return h;
    }

    h += section(dateStr, "warm", "Warm-up", "≈ " + Math.max(3, plan.warm.length) + " min" + ' · <a href="#" data-act="demo" data-vid="1i7RnRCvC2E" data-box="iv-warmall">follow-along video</a>',
      plan.warm.map(id => checkEntry(WARM[id], dateStr, dr)), "checklist", '<div class="inline-video demo wide" id="iv-warmall" hidden></div>');
    if (plan.bal) h += section(dateStr, "bal", "Balance", "3–4 min on the slackboard, next to the ladder", [cardItem(plan, plan.bal, dateStr, dr)]);
    if (plan.skills.length) h += section(dateStr, "skills", plan.skills.length > 1 ? "Skills" : "Skill", "practise fresh, stop before form breaks", plan.skills.map(c => cardItem(plan, c, dateStr, dr)));
    h += section(dateStr, "strength", "Strength", plan.style === "density" ? "alternate each pair" : "", plan.mains.map(c => cardItem(plan, c, dateStr, dr)));
    if ((plan.abs || []).length) h += section(dateStr, "abs", "Abs & core", "do these in your strength rests to save time", plan.abs.map(c => cardItem(plan, c, dateStr, dr)));
    if ((plan.extra || []).length) {
      const hasCalf = plan.extra.some(c => c.track === "calves"), hasGl = plan.extra.some(c => c.track === "glutes");
      h += section(dateStr, "extra", hasCalf && hasGl ? "Glutes & calves" : (hasCalf ? "Calves" : "Glutes"), hasCalf ? "calf strength every other day — plantar-fascia friendly" : "slot these into your rests too", plan.extra.map(c => cardItem(plan, c, dateStr, dr)));
    }
    if (plan.fin) {
      const f = plan.fin;
      h += section(dateStr, "fin", "Finisher", "optional", [checkEntry({ id: f.id, name: f.title, dose: "", how: f.text, link: f.ex, vid: f.vid }, dateStr, dr)], "checklist");
    }
    h += section(dateStr, "cool", "Cool-down", "mobility on the ladder", [
      plan.mob ? cardItem(plan, plan.mob, dateStr, dr) : null,
      (plan.foot || []).length ? group(plan.foot.map(id => checkEntry(FOOT[id], dateStr, dr)), "checklist", '<h3 class="subsec">Calf stretch <span class="sub">heel dip or wall lean</span></h3>') : null,
      plan.cool.length ? group(plan.cool.map(id => checkEntry(COOL[id], dateStr, dr)), "checklist") : null]);
    h += '<div class="finish"><button class="btn primary big" data-act="finish" data-date="' + dateStr + '">' + (logged && logged.finished ? "✓ Workout saved — view summary" : "Finish workout") + "</button>" +
      '<p class="muted small">Sets are saved as you tap them. Finishing adds the summary and counts the day.</p></div>';
    return h;
  }
  function sectionHead(t, sub) { return '<h2 class="sec">' + esc(t) + (sub ? ' <span class="sub">' + sub + "</span>" : "") + "</h2>"; }
  function checkItem(w, dateStr, dr) {
    const on = !!(dr.check && dr.check[w.id]), dkey = dateStr + "|" + w.id;
    if (on && !openDone.has(dkey))
      return '<div class="check on folded"><button class="cbox" data-act="check" data-date="' + dateStr + '" data-id="' + esc(w.id) + '" aria-pressed="true" aria-label="Mark ' + esc(w.name) + ' not done">✓</button>' +
        '<button class="dline" data-act="toggle-done" data-key="' + esc(dkey) + '" aria-expanded="false" aria-label="' + esc(w.name) + ', done. Show details"><span class="dname">' + esc(w.name) + '</span><span class="dchev" aria-hidden="true">▸</span></button></div>';
    const box = "iv-" + w.id;
    return '<div class="check' + (on ? " on" : "") + '"><button class="cbox" data-act="check" data-date="' + dateStr + '" data-id="' + esc(w.id) + '" aria-pressed="' + on + '" aria-label="Mark ' + esc(w.name) + ' done">' + (on ? "✓" : "") + "</button>" +
      (w.vid ? '<button class="cthumb" data-act="demo" data-vid="' + esc(w.vid) + '" data-box="' + box + '" aria-label="Show a demo of ' + esc(w.name) + '"><img loading="lazy" src="' + thumb(w.vid) + '" alt=""><span class="wplay">▶</span></button>' : "") +
      '<div class="cbody"><div class="cname">' + (w.ladder ? '<span class="lad" title="Swedish ladder">🪜</span> ' : "") + esc(w.name) + (w.dose ? ' <span class="dose">' + esc(w.dose) + "</span>" : "") + "</div>" +
      (w.how ? '<div class="chow">' + esc(w.how) + (w.link ? ' <a href="#/ex/' + w.link + '">How to</a>' : "") + "</div>" : "") + "</div>" +
      (on ? '<button class="foldbtn" data-act="toggle-done" data-key="' + esc(dkey) + '" aria-label="Fold">▴</button>' : "") +
      (w.vid ? '<div class="inline-video demo" id="' + box + '" hidden></div>' : "") + "</div>";
  }
  function demoBlock(id) {
    const v = V[id] || {};
    return '<div class="vframe"><iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + "?autoplay=1&mute=1&loop=1&playlist=" + encodeURIComponent(id) + '&playsinline=1&rel=0&modestbranding=1" title="' + esc(v.t || "Exercise demo") + '" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>' +
      '<div class="vcap">Muted, looping demo' + (v.t ? " · " + esc(v.t) + ' <span class="muted">— ' + esc(v.c) + "</span>" : "") + ' · <a href="https://www.youtube.com/watch?v=' + esc(id) + '" target="_blank" rel="noopener">open on YouTube</a></div>';
  }
  function doneCard(plan, c, dateStr, dr, dkey) {
    const e = effEx(dateStr, c), n = setsFor(plan, c, e), vals = (dr.sets || {})[c.slot] || [], nxt = nextStep(e), tr = TRACK[e.track];
    const sum = vals.slice(0, n).map(v => v + (e.type === "hold" ? "s" : "")).join(" · ");
    let h = '<article class="wcard folded" data-slot="' + c.slot + '"><button class="dline" data-act="toggle-done" data-key="' + esc(dkey) + '" aria-expanded="false" aria-label="' + esc(e.name) + ', done. Show details">' +
      '<span class="dtick">✓</span><span class="dname">' + esc(e.name) + '</span><span class="dsum">' + esc(sum) + '</span><span class="dchev" aria-hidden="true">▸</span></button>';
    if (levelPending(plan, c, dateStr)) h += '<div class="levelup"><span>🎉 Goal hit! ' + (nxt ? "Ready to move up to <b>" + esc(nxt.name) + "</b>?" : "That’s the top of the " + esc(tr.name) + " path!") + "</span>" +
      '<button class="btn primary small" data-act="levelup" data-date="' + dateStr + '" data-ex="' + e.id + '">' + (nxt ? "Move up" : "Mark mastered") + '</button><span class="muted small">or stay and own it another session</span></div>';
    else if ((dr.levelUps || []).includes(e.id)) h += '<div class="dnote">⬆️ Moved up' + (nxt ? " — next time: " + esc(nxt.name) : " — path mastered!") + "</div>";
    return h + "</article>";
  }
  function exCard(plan, c, dateStr, dr) {
    const dkey = dateStr + "|" + c.slot, finished = cardDone(plan, c, dateStr);
    if (finished && !openDone.has(dkey)) return doneCard(plan, c, dateStr, dr, dkey);
    const e = effEx(dateStr, c), swapped = e.id !== c.ex;
    const n = setsFor(plan, c, e), rest = restFor(plan, c, e);
    const A = aimsFor(e, n, dateStr), vals = (dr.sets || {})[c.slot] || [];
    const tr = TRACK[e.track], i = idxOf(e.id);
    const hit = goalHit(plan, c, dateStr), leveled = (dr.levelUps || []).includes(e.id), nxt = nextStep(e);
    let h = '<article class="wcard' + (hit ? " hit" : "") + '" data-slot="' + c.slot + '">';
    h += '<div class="wtop"><button class="wthumb" data-act="toggle-how" data-slot="' + c.slot + '" aria-label="Show how to do ' + esc(e.name) + '"><img loading="lazy" src="' + thumb(e.vid) + '" alt=""><span class="wplay">▶</span></button>';
    h += '<div class="wmain"><div class="kicker">' + (c.pair ? '<span class="pair">' + c.pair + "</span> " : "") + esc(tr.name) + " path · step&nbsp;" + (i + 1) + "/" + STEPS[e.track].length + "&nbsp;·&nbsp;" + tierBadge(e.lvl) + "</div>";
    h += '<h3><a href="#/ex/' + e.id + '">' + esc(e.name) + "</a> " + ladderBadge(e) + "</h3>";
    h += '<div class="rx">' + esc(rxText(e, n)) + " · rest " + fmtSecs(rest) + (e.tempo ? " · " + esc(e.tempo) : "") + "</div>";
    h += '<div class="aim">Today: <b>' + A.aims.map(a => a + (e.type === "hold" ? "s" : "")).join(" · ") + "</b>" +
      (A.last ? ' <span class="muted">(last time: ' + A.last.vals.map(v => v == null ? "–" : v).join(" · ") + ")</span>" : ' <span class="muted">— first time: do what you can with clean form; that is your starting point</span>') + "</div>";
    h += "</div></div>";
    if (c.note && !swapped) h += '<div class="wnote">ℹ️ ' + esc(c.note) + "</div>";
    if (swapped) h += '<div class="wnote">Swapped for today (plan said ' + esc(EX[c.ex].name) + '). <button class="linkbtn" data-act="unswap" data-date="' + dateStr + '" data-slot="' + c.slot + '">Undo</button></div>';
    h += '<div class="sets">';
    for (let k = 0; k < n; k++) {
      const v = vals[k];
      h += '<button class="set' + (v != null ? " done" : "") + (v != null && v >= e.target ? " goal" : "") + '" data-act="set" data-date="' + dateStr + '" data-slot="' + c.slot + '" data-k="' + k + '" data-aim="' + A.aims[k] + '" aria-label="Set ' + (k + 1) + '">' +
        '<span class="sn">Set ' + (k + 1) + "</span><span class=\"sv\">" + (v != null ? v + (e.type === "hold" ? "s" : "") + " ✓" : A.aims[k] + (e.type === "hold" ? "s" : "")) + "</span></button>";
    }
    if (e.type === "hold") h += '<button class="set timer" data-act="hold" data-date="' + dateStr + '" data-slot="' + c.slot + '" aria-label="Start hold timer">⏱<span class="sn">timer</span></button>';
    h += "</div>";
    if (c.backoff) {
      const b = EX[c.backoff], bv = ((dr.sets || {})[c.slot + "-bo"] || [])[0];
      h += '<div class="backoff"><span>+ Back-off set: <a href="#/ex/' + b.id + '">' + esc(b.name) + '</a>, max clean ' + unit(b) + '</span><button class="set mini' + (bv != null ? " done" : "") + '" data-act="set" data-date="' + dateStr + '" data-slot="' + c.slot + '-bo" data-k="0" data-aim="' + b.target + '">' + (bv != null ? bv + " ✓" : "log") + "</button></div>";
    }
    h += '<div class="wact"><button class="btn small ghost" data-act="toggle-how" data-slot="' + c.slot + '">How to ▾</button>' +
      (finished ? '<button class="btn small ghost" data-act="toggle-done" data-key="' + esc(dkey) + '">Fold ▴</button>' : "");
    const pv = prevStep(e), nx = nextStep(e);
    if (pv && equipOk(pv)) h += '<button class="btn small ghost" data-act="swap" data-date="' + dateStr + '" data-slot="' + c.slot + '" data-ex="' + pv.id + '" title="' + esc(pv.name) + '">Easier</button>';
    if (nx && equipOk(nx) && reqMet(nx)) h += '<button class="btn small ghost" data-act="swap" data-date="' + dateStr + '" data-slot="' + c.slot + '" data-ex="' + nx.id + '" title="' + esc(nx.name) + '">Harder</button>';
    h += "</div>";
    h += '<div class="howto" id="how-' + c.slot + '" hidden>' + videoBlock(e.vid, e.name, false) + howBlock(e) +
      '<p class="small">Move up when: <b>' + esc(e.adv) + '</b> · <a href="#/ex/' + e.id + '">Full page →</a></p></div>';
    if (hit && !leveled && idxOf(e.id) === lvl(e.track)) {
      h += '<div class="levelup"><span>🎉 Goal hit! ' + (nxt ? "Ready to move up to <b>" + esc(nxt.name) + "</b>?" : "That's the top of the " + esc(tr.name) + " path!") + "</span>" +
        '<button class="btn primary small" data-act="levelup" data-date="' + dateStr + '" data-ex="' + e.id + '">' + (nxt ? "Move up" : "Mark mastered") + '</button><span class="muted small">or stay and own it another session</span></div>';
    } else if (leveled) {
      h += '<div class="levelup done"><span>⬆️ Moved up' + (nxt ? " — next time: <b>" + esc(nxt.name) + "</b>" : " — path mastered!") + "</span></div>";
    }
    h += "</article>";
    return h;
  }
  function weekStrip(dateStr) {
    const ws = weekStart(dateStr), today = todayStr();
    let h = '<nav class="week" aria-label="This week">';
    h += '<a class="wk-nav" href="#/today/' + addDays(ws, -7) + '" aria-label="Previous week">‹</a>';
    for (let i = 0; i < 7; i++) {
      const d = addDays(ws, i), p = planFor(d), L = S.log[d], dd = parseYmd(d);
      const cls = ["wk-day", d === dateStr ? "sel" : "", d === today ? "today" : "", p.kind === "recovery" ? "rest" : "train", hasActivity(d) ? "logged" : ""].join(" ");
      h += '<a class="' + cls + '" href="#/today/' + d + '"><span class="wk-dow">' + DOW[dd.getDay()] + '</span><span class="wk-num">' + dd.getDate() + '</span><span class="wk-type">' + (p.kind === "recovery" ? "rest" : esc(p.key)) + "</span>" + (L && (L.finished || hasActivity(d)) ? '<span class="wk-dot">✓</span>' : "") + "</a>";
    }
    h += '<a class="wk-nav" href="#/today/' + addDays(ws, 7) + '" aria-label="Next week">›</a></nav>';
    return h;
  }

  /* ---------------- SKILLS (paths + levels) ---------------- */
  const ui = { filter: "All", q: "" };
  const FILTERS = ["All", "Push", "Pull", "Legs", "Core", "Feet & balance", "Skills", "Mobility", "Ladder"];
  function matches(e) {
    const f = ui.filter, tr = TRACK[e.track];
    if (f === "Ladder" && !e.ladder) return false;
    if (f !== "All" && f !== "Ladder" && tr.group !== f) return false;
    if (ui.q) { const q = ui.q.toLowerCase(); if (!(e.name + " " + e.goal + " " + e.tags.join(" ") + " " + tr.name).toLowerCase().includes(q)) return false; }
    return true;
  }
  function viewSkills(mode) {
    mode = mode === "level" ? "level" : "path";
    const total = D.EX.length, done = masteredCount();
    let h = '<section class="hero slim"><h1>Skills</h1><div class="hero-meta">' + done + " of " + total + ' steps mastered · <a href="#/start">re-check my level</a></div>' +
      '<div class="progressbar"><span style="width:' + Math.round(100 * done / total) + '%"></span></div></section>';
    h += '<div class="toolbar"><div class="seg">' +
      '<a class="' + (mode === "path" ? "on" : "") + '" href="#/skills">By path</a><a class="' + (mode === "level" ? "on" : "") + '" href="#/skills/level">By level</a></div>' +
      '<input class="search" type="search" placeholder="Search moves…" value="' + esc(ui.q) + '" data-act="search" aria-label="Search moves"></div>';
    h += '<div class="chips">' + FILTERS.map(f => '<button class="chip' + (ui.filter === f ? " on" : "") + '" data-act="filter" data-f="' + f + '">' + (f === "Ladder" ? "🪜 Ladder" : f) + "</button>").join("") + "</div>";
    h += '<div id="skills-list">' + (mode === "path" ? skillsByPath() : skillsByLevel()) + "</div>";
    return h;
  }
  function skillsByPath() {
    let h = "";
    D.TRACKS.forEach(t => {
      const st = STEPS[t.id].filter(matches);
      if (!st.length) return;
      const L = lvl(t.id), n = STEPS[t.id].length;
      const goal = SKILLS.includes(t.id) ? ((S.settings.goals || []).includes(t.id) ? '<span class="pill current">In your plan</span>' : '<button class="linkbtn" data-act="goal" data-t="' + t.id + '">+ add to my plan</button>') : "";
      h += '<section class="track"><div class="track-head"><div><h2>' + esc(t.name) + ' <span class="sub">' + esc(t.pattern) + "</span></h2><p>" + esc(t.blurb) + "</p></div>" +
        '<div class="track-prog"><div class="tp-num">' + Math.min(L, n) + "/" + n + '</div><div class="progressbar"><span style="width:' + Math.round(100 * Math.min(L, n) / n) + '%"></span></div>' + goal + "</div></div><ol class=\"steps\">";
      st.forEach(e => {
        const s = status(e);
        h += '<li class="step ' + s + '"><a href="#/ex/' + e.id + '"><span class="sicon">' + ({ done: "✓", current: "▶", next: "", locked: "🔒" }[s]) + "</span>" +
          '<span class="sname">' + esc(e.name) + "</span>" + tierBadge(e.lvl) + (e.ladder ? '<span class="lad" title="Swedish ladder version">🪜</span>' : "") +
          (!equipOk(e) ? '<span class="needs" title="Needs ' + esc(needsText(e)) + '">needs ' + esc(needsText(e)) + "</span>" : "") +
          '<span class="srx">' + esc(rxText(e)) + "</span></a></li>";
      });
      h += "</ol></section>";
    });
    return h || '<p class="muted">No moves match.</p>';
  }
  function skillsByLevel() {
    let h = "";
    D.TIERS.forEach(t => {
      const list = D.EX.filter(e => e.lvl === t.n && matches(e));
      if (!list.length) return;
      h += '<section class="tiersec"><h2>Level ' + t.n + " · " + esc(t.name) + ' <span class="sub">' + esc(t.blurb) + '</span></h2><div class="grid">';
      list.forEach(e => {
        const s = status(e);
        h += '<a class="tile ' + s + '" href="#/ex/' + e.id + '"><span class="timg"><img loading="lazy" src="' + thumb(e.vid) + '" alt="">' + (e.ladder ? '<span class="tlad">🪜</span>' : "") + "</span>" +
          '<span class="tbody"><span class="tname">' + esc(e.name) + "</span>" + '<span class="tgoal">' + esc(e.goal) + "</span>" +
          '<span class="tmeta"><span class="ttrack">' + esc(TRACK[e.track].name) + "</span>" + statusPill(s) + "</span></span></a>";
      });
      h += "</div></section>";
    });
    return h || '<p class="muted">No moves match.</p>';
  }

  /* ---------------- EXERCISE PAGE ---------------- */
  function viewEx(id) {
    const e = EX[id], tr = TRACK[e.track], i = idxOf(id), s = status(e), pv = prevStep(e), nx = nextStep(e);
    let h = '<a class="back" href="#/skills">← All skills</a>';
    h += '<section class="exhead"><div class="kicker">' + esc(tr.name) + " path · step " + (i + 1) + " of " + STEPS[e.track].length + " · Level " + e.lvl + " " + esc(TIER[e.lvl].name) + "</div>" +
      "<h1>" + esc(e.name) + " " + ladderBadge(e) + "</h1>" + statusPill(s) +
      (s === "locked" ? ' <span class="muted small">Unlocks when you reach ' + esc(reqText(e)) + "</span>" : "") + "</section>";
    h += videoBlock(e.vid, e.name, true);
    h += '<div class="goalbox"><div class="g-goal">“' + esc(e.goal) + '”</div><div class="g-rx"><div><span>Target</span><b>' + esc(rxText(e)) + "</b></div><div><span>Rest</span><b>" + fmtSecs(e.rest) + "</b></div>" + (e.tempo ? "<div><span>Tempo</span><b>" + esc(e.tempo) + "</b></div>" : "") + '</div><div class="g-adv"><span>Move up when</span> ' + esc(e.adv) + "</div></div>";
    h += '<h2 class="sec">Why it matters</h2><p>' + esc(e.why) + "</p>";
    h += '<h2 class="sec">How to do it</h2>' + howBlock(e);
    if (e.needs && e.needs.length) h += '<p class="small">Equipment: ' + e.needs.map(g => g.map(k => (S.settings.equip[k] ? "✓ " : "✗ ") + EQUIP_LABEL[k]).join(" or ")).join(" + ") + ' · <a href="#/settings">edit my equipment</a></p>';
    h += '<div class="pathnav">' + (pv ? '<a class="btn ghost" href="#/ex/' + pv.id + '">← ' + esc(pv.name) + "</a>" : "<span></span>") + (nx ? '<a class="btn ghost" href="#/ex/' + nx.id + '">' + esc(nx.name) + " →</a>" : "") + "</div>";
    h += '<div class="exact">';
    if (s !== "current") h += '<button class="btn" data-act="set-current" data-ex="' + id + '">Make this my current step</button>';
    if (s !== "done") h += '<button class="btn primary" data-act="mark-mastered" data-ex="' + id + '">Mark mastered</button>';
    else h += '<button class="btn" data-act="unmaster" data-ex="' + id + '">Not mastered after all</button>';
    h += "</div>";
    const hist = logDates().reverse().map(d => ({ d, it: (S.log[d].items || []).filter(x => x.ex === id && !x.backoff) })).filter(x => x.it.length).slice(0, 6);
    if (hist.length) h += '<h2 class="sec">Your history</h2><ul class="hist">' + hist.map(x => "<li><span>" + esc(prettyDate(x.d)) + "</span><b>" + x.it[0].vals.map(v => v == null ? "–" : v).join(" · ") + (e.type === "hold" ? " s" : "") + "</b></li>").join("") + "</ul>";
    return h;
  }

  /* ---------------- PROGRESS ---------------- */
  function viewProgress() {
    const ot = overallTier(), done = masteredCount(), total = D.EX.length;
    const dates = logDates(), workouts = dates.filter(d => S.log[d].kind === "train" && hasActivity(d)).length;
    const ws = weekStart(todayStr()), thisWeek = dates.filter(d => d >= ws && hasActivity(d)).length;
    const sets = dates.reduce((n, d) => n + (S.log[d].items || []).reduce((m, it) => m + it.vals.filter(v => v != null).length, 0), 0);
    let h = '<section class="hero slim"><h1>Progress</h1><div class="hero-meta">Level ' + ot + " · " + esc(TIER[ot].name) + " — " + done + " of " + total + " steps mastered</div></section>";
    h += '<div class="prog-top">' + ladderSvg(ot) + '<div class="stats">' +
      stat(workouts, workouts === 1 ? "workout" : "workouts") + stat(thisWeek, thisWeek === 1 ? "day active this week" : "days active this week") + stat(streak(), "streak (rest days don\u2019t break it)") + stat(sets, sets === 1 ? "set logged" : "sets logged") + "</div></div>";
    h += '<p class="muted small">Your overall level is the middle of your eight strength paths, so one weak area never hides — and one strong area never inflates it.</p>';
    ["strength", "accessory", "skill", "mobility"].forEach(kind => {
      h += '<h2 class="sec">' + ({ strength: "Strength paths", accessory: "Abs, glutes, calves & balance", skill: "Skill paths", mobility: "Mobility" }[kind]) + '</h2><div class="plist">';
      D.TRACKS.filter(t => t.kind === kind).forEach(t => {
        const L = lvl(t.id), n = STEPS[t.id].length, cur = currentEx(t.id);
        h += '<a class="prow" href="#/ex/' + cur.id + '"><span class="pname">' + esc(t.name) + '</span><span class="pcur">' + (L >= n ? "✓ Path mastered" : "Now: " + esc(cur.name)) + '</span><span class="progressbar"><span style="width:' + Math.round(100 * Math.min(L, n) / n) + '%"></span></span><span class="pnum">' + Math.min(L, n) + "/" + n + "</span></a>";
      });
      h += "</div>";
    });
    const recent = dates.slice().reverse().filter(d => hasActivity(d)).slice(0, 12);
    h += '<h2 class="sec">Recent sessions</h2>' + (recent.length ? '<ul class="hist">' + recent.map(d => {
      const L = S.log[d], n = (L.items || []).reduce((m, it) => m + it.vals.filter(v => v != null).length, 0);
      return '<li><a href="#/today/' + d + '">' + esc(prettyDate(d)) + "</a><span>" + esc(L.name || "") + "</span><b>" + (L.kind === "recovery" ? "recovery" : n + " sets") + ((L.levelUps || []).length ? " · ⬆️ " + L.levelUps.length : "") + "</b></li>";
    }).join("") + "</ul>" : '<p class="muted">No sessions yet — your first one is on the <a href="#/today">Today</a> tab.</p>');
    const pb = {};
    dates.forEach(d => (S.log[d].items || []).forEach(it => { if (it.backoff) return; const m = Math.max.apply(null, it.vals.filter(v => v != null).concat([0])); if (!pb[it.ex] || m > pb[it.ex].v) pb[it.ex] = { v: m, d }; }));
    const pbs = Object.keys(pb).filter(k => pb[k].v > 0).sort((a, b) => pb[b].d.localeCompare(pb[a].d)).slice(0, 10);
    if (pbs.length) h += '<h2 class="sec">Personal bests</h2><ul class="hist">' + pbs.map(k => '<li><a href="#/ex/' + k + '">' + esc(EX[k].name) + "</a><span>" + esc(prettyDate(pb[k].d)) + "</span><b>" + pb[k].v + (EX[k].type === "hold" ? " s" : " reps") + "</b></li>").join("") + "</ul>";
    return h;
  }
  function stat(n, label) { return '<div class="stat"><b>' + n + "</b><span>" + esc(label) + "</span></div>"; }
  function ladderSvg(cur) {
    const W = 300, H = 300, top = 18, gap = (H - top * 2) / 6;
    let s = '<svg class="bigladder" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Your level: ' + cur + ' of 7">';
    s += '<rect x="40" y="6" width="10" height="' + (H - 12) + '" rx="5" class="rail"/><rect x="130" y="6" width="10" height="' + (H - 12) + '" rx="5" class="rail"/>';
    for (let n = 1; n <= 7; n++) {
      const y = H - top - (n - 1) * gap, on = n <= cur, me = n === cur;
      s += '<rect x="44" y="' + (y - 5) + '" width="92" height="10" rx="5" class="rung' + (on ? " on" : "") + (me ? " me" : "") + '"/>';
      s += '<text x="150" y="' + (y + 4) + '" class="rl' + (me ? " me" : "") + '">' + n + " " + esc(TIER[n].name) + "</text>";
    }
    s += "</svg>";
    return '<div class="ladderwrap">' + s + "</div>";
  }

  /* ---------------- GUIDE ---------------- */
  function viewGuide() {
    return '<section class="hero slim"><h1>Guide</h1><div class="hero-meta">How Rung by Rung works, and how to use your ladder, rings, slackboard and walking pad</div></section>' +
      '<div class="prose">' +
      "<h2>How it works</h2><p>Every movement has a <b>path</b>: an ordered list of steps from easy to elite. Push-ups, handstand push-ups, dips, rows, pull-ups, squats, hamstrings and core are your eight strength paths. Abs, glutes, calves &amp; feet and slackboard balance are add-on paths that show up in every workout. Handstand, human flag, front lever, back lever, planche and muscle-up are skill paths, and ladder mobility runs through every cool-down. Each step also sits on one of seven <b>levels</b>, from Foundations to Mastery.</p>" +
      "<p>You can be on different steps on different paths — that is normal. The <b>Today</b> tab builds a fresh workout every day from the step you're on in each path, your equipment, your training days and the time you have. Every move has a photo — tap it for a demo video.</p>" +
      "<h2>Moving up</h2><ul><li>Every step has a target, e.g. <b>3 × 10</b>. Each session the app aims one rep (or a few seconds) above what you did last time.</li><li>When you hit the target on every set with clean form, a <b>Move up</b> button appears. Tap it and the next step shows up in your next workout.</li><li>Stuck? Finish sets with the easier step, slow the lowering down to 3–5 seconds, or tap <b>Easier</b> for the day. Plateaus of a few weeks are normal on the harder steps.</li><li>Not sure where you are? <a href=\"#/start\">Find your level</a>, or open any move and tap <b>Make this my current step</b>.</li></ul>" +
      "<h2>The daily plan</h2><ul><li><b>Order</b>: warm-up → slackboard balance → skill → strength → abs &amp; core → glutes &amp; calves → cool-down with ladder mobility and a calf stretch.</li><li><b>Training days</b> rotate: with up to three days a week you get Full body A, B and C; with four or more you get Push &amp; legs, Pull &amp; core, and Skills &amp; full body.</li><li><b>Strength day</b>: long rests, cleanest reps. <b>Volume day</b>: an extra back-off set. <b>Density day</b>: moves in pairs (A1/A2) to get more done in less time. Abs, glutes and calves fit into your rests between strength sets.</li><li><b>Rest days</b> get a 20-minute recovery flow: walking pad, slackboard, ladder mobility and a calf stretch. Doing it adds to your streak; skipping it never breaks one — only a missed training day does.</li><li>Tap a set when you finish it (tap again to change the number). Holds have a timer: it gives you 3 seconds to get into position, then counts up. The rest timer starts by itself and beeps when it's time to go.</li></ul>" +
      "<h2>Calf stretch for plantar fasciitis</h2><p>With <b>Daily calf stretch</b> on (Settings), every cool-down and rest day has one simple calf stretch, rotating between a <b>heel dip on a stair</b>, a <b>heel dip on the ladder's bottom rung</b> and a <b>lean against the wall</b>. Calf raises come every other training day, and the warm-ups skip jumping (the walking pad replaces jumping jacks). Stretch to a strong pull, never sharp pain, and see a physiotherapist or doctor if your heel isn't improving.</p>" +
      '<div class="vgrid">' + videoBlock("8G7Ktur20Eo", "stair calf stretch", false) + videoBlock("dEJgPRgsnnY", "wall calf stretch", false) + "</div>" +
      "<h2>Your Swedish ladder</h2><ul><li><b>Anchor it properly.</b> Bolt it into wall studs or masonry with the hardware it came with, and check the bolts every few months. Everything you do here — hangs, flags, Nordic curls, ring work — pulls on those anchors.</li><li><b>The rungs are a progression scale.</b> Count rungs from the bottom and write down which one you use: one rung lower for incline push-ups and rows, one rung higher for decline push-ups and elevated pikes.</li><li><b>Leave room.</b> Human flags need about 2 m of clear wall to the side of the ladder; leg raises and pike push-ups need space in front; muscle-ups need a ceiling far above the bar, which almost never exists indoors.</li><li><b>Tall?</b> If your feet touch the floor when you hang, bend your knees or hold your legs in front of you (an L-hang adds core work).</li><li>Wooden rungs get slippery — a little chalk helps your grip.</li></ul>" +
      "<h2>Rings &amp; dip bar on your ladder</h2><ul><li><b>Rings</b> hang from the ladder's pull-up bar; change the strap length for each move: almost touching the floor for knee tucks and pikes, knee to hip height for fallouts, waist height for rows, chest height for dips and support holds.</li><li><b>The dip-bar attachment</b> gives you support holds, dips, L-sits and V-sits, and with your back to the ladder it becomes a captain's chair for knee raises.</li><li><b>Clearance:</b> skin the cat, German hangs and back levers swing your legs behind you — rings on a wall ladder are usually too close to the wall for them, so check you have about 1.5 m clear.</li></ul>" +
      '<div class="vgrid">' + videoBlock("oSTJr6iIt-I", "Swedish ladder exercises", false) + videoBlock("RR87YKGoW54", "Stall bars strength flexibility skills", false) + "</div>" +
      "<h2>Slackboard &amp; walking pad</h2><ul><li>Set the <b>slackboard</b> right next to the ladder so a rung is always in reach. A few minutes after the warm-up is ideal — balance is best trained fresh. If the line presses into a sore arch, wear thin shoes.</li><li>The <b>walking pad</b> is your warm-up on training days and your easy 20–30 minute walk on rest days.</li></ul>" +
      '<div class="vgrid">' + videoBlock("qjV_UTtCJkE", "slackboard single leg balance", false) + videoBlock("jmWa_7mTrag", "slackboard getting started", false) + "</div>" +
      "<h2>Warm-up and recovery</h2><p>The warm-up in each workout is short and matched to the day. Wrist prep is non-negotiable on push and handstand days. Rest about 48 hours between hard sessions for the same muscles, sleep well, and treat sharp or joint pain as a stop sign: drop back a step and give it time.</p>" +
      '<div class="vgrid">' + videoBlock("1i7RnRCvC2E", "calisthenics warm up", false) + videoBlock("5OWbZ9Oxz0E", "wrist warm up calisthenics", false) + "</div>" +
      "<h2>Good to know</h2><ul><li>Your progress is saved in this browser on this device. Use <a href=\"#/settings\">Settings → Export</a> to back it up or move it to another device.</li><li>Videos belong to their creators on YouTube; each move links to more tutorials.</li><li>Inspired by Progresspedia's open <a href=\"https://progresspedia.org/courses/calisthenics/\" target=\"_blank\" rel=\"noopener\">calisthenics course</a>.</li><li>This is general fitness guidance, not medical advice.</li></ul>" +
      "</div>";
  }

  /* ---------------- SETTINGS ---------------- */
  function viewSettings() {
    const s = S.settings;
    let h = '<section class="hero slim"><h1>Settings</h1><div class="hero-meta">Changes apply to today\'s plan until you log your first set</div></section><div class="form">';
    h += '<fieldset><legend>Training days</legend><div class="days">' + [1, 2, 3, 4, 5, 6, 0].map(d => '<button class="day' + (s.days.includes(d) ? " on" : "") + '" data-act="day" data-d="' + d + '" aria-pressed="' + s.days.includes(d) + '">' + DOW[d] + "</button>").join("") +
      '</div><p class="muted small">' + s.days.length + " days a week. " + (s.days.length <= 3 ? "Full body A/B/C rotation." : "Push / pull / skills rotation.") + " Other days are recovery days.</p></fieldset>";
    h += '<fieldset><legend>Session length</legend><div class="seg">' + [20, 35, 50].map(m => '<button class="' + (s.minutes === m ? "on" : "") + '" data-act="minutes" data-m="' + m + '">' + m + " min</button>").join("") + "</div></fieldset>";
    h += '<fieldset><legend>Equipment</legend>' + EQUIP.map(q => '<label class="cb"><input type="checkbox" data-act="equip" data-k="' + q.k + '"' + (s.equip[q.k] ? " checked" : "") + "> " + esc(q.label) + "</label>").join("") + "</fieldset>";
    h += '<fieldset><legend>Calf stretch (plantar fasciitis)</legend><label class="cb"><input type="checkbox" data-act="footcare"' + (s.footcare ? " checked" : "") + '> Daily calf stretch</label><p class="muted small">One calf stretch in every cool-down and on rest days — a heel dip on a stair or the ladder\'s bottom rung, or a lean against the wall. Also keeps calf raises every other training day and jumping out of the warm-ups.</p></fieldset>';
    h += '<fieldset><legend>Skill goals</legend><p class="muted small">Your daily skill block rotates through these.</p>' + SKILLS.map(t => {
      const cur = currentEx(t), lock = !reqMet(cur) ? " — unlocks at " + reqText(cur) : (!equipOk(cur) ? " — needs " + needsText(cur) : "");
      return '<label class="cb"><input type="checkbox" data-act="goalcb" data-t="' + t + '"' + ((s.goals || []).includes(t) ? " checked" : "") + "> " + esc(TRACK[t].name) + '<span class="muted small">' + esc(lock) + "</span></label>";
    }).join("") + "</fieldset>";
    h += '<fieldset><legend>Where you are on each path</legend><div class="lvls">' + D.TRACKS.map(t => '<label><span>' + esc(t.name) + '</span><select data-act="lvl" data-t="' + t.id + '">' +
      STEPS[t.id].map((e, i) => '<option value="' + i + '"' + (lvl(t.id) === i ? " selected" : "") + ">" + (i + 1) + ". " + esc(e.name) + "</option>").join("") +
      '<option value="' + STEPS[t.id].length + '"' + (lvl(t.id) >= STEPS[t.id].length ? " selected" : "") + ">✓ Path mastered</option></select></label>").join("") + '</div><p><a class="btn small" href="#/start">Retake the level check</a></p></fieldset>';
    h += '<fieldset><legend>Appearance</legend><div class="seg">' + ["auto", "light", "dark"].map(t => '<button class="' + (s.theme === t ? "on" : "") + '" data-act="theme" data-t="' + t + '">' + t[0].toUpperCase() + t.slice(1) + "</button>").join("") + "</div></fieldset>";
    h += '<fieldset><legend>Your data</legend><p class="muted small">Everything is stored only in this browser.</p><div class="row"><button class="btn" data-act="export">Export backup</button><label class="btn">Import backup<input type="file" accept="application/json,.json" data-act="import" hidden></label><button class="btn danger" data-act="reset">Reset everything</button></div></fieldset>';
    return h + "</div>";
  }

  /* ---------------- LEVEL CHECK ---------------- */
  const QUIZ = [
    { q: "How many strict floor push-ups can you do in a row?", t: "push", opts: [["None yet", { push: "wall-push-up" }], ["1–5", { push: "incline-push-up" }], ["6–15", { push: "push-up" }], ["16–25", { push: "diamond-push-up" }], ["25+ and diamonds feel easy", { push: "decline-push-up" }], ["Archer push-ups", { push: "archer-push-up" }]] },
    { q: "Pike push-ups (hips high, head toward the floor)?", t: "hspush", opts: [["Never tried", { hspush: "downward-dog" }], ["A few with knees down", { hspush: "kneeling-pike-push-up" }], ["5–10 full pike push-ups", { hspush: "pike-push-up" }], ["10+ with feet raised", { hspush: "elevated-pike-push-up" }], ["Handstand push-ups against a wall", { hspush: "wall-hspu" }]] },
    { q: "Strict pull-ups from a dead hang?", t: "pull", opts: [["I can't hang for 20 seconds yet", { pull: "dead-hang", row: "vertical-row" }], ["I can hang, but no pull-ups", { pull: "assisted-pull-up", row: "incline-row" }], ["None, but I can lower myself slowly", { pull: "pull-up-negative", row: "incline-row" }], ["1–4", { pull: "chin-up", row: "horizontal-row" }], ["5–9", { pull: "pull-up", row: "feet-elevated-row" }], ["10 or more", { pull: "chest-to-bar", row: "archer-row" }]] },
    { q: "Dips on parallel bars?", t: "dip", opts: [["Never / no bars", { dip: "bench-dip" }], ["I can hold myself up, no dips", { dip: "negative-dip" }], ["1–9", { dip: "dip" }], ["10 or more", { dip: "straight-bar-dip" }]] },
    { q: "Legs?", t: "squat", opts: [["Deep squats are hard", { squat: "assisted-squat", hinge: "glute-bridge", glutes: "clamshell" }], ["15+ full squats, no problem", { squat: "bulgarian-split-squat", hinge: "single-leg-bridge", glutes: "bridge-march" }], ["10 Bulgarian split squats per leg", { squat: "assisted-pistol", hinge: "single-leg-rdl", glutes: "stair-step-up" }], ["Pistol squats holding on", { squat: "pistol-squat", hinge: "hamstring-walkout", glutes: "single-leg-hip-thrust" }], ["Free pistol squats", { squat: "reverse-nordic", hinge: "nordic-negative", glutes: "deficit-reverse-lunge" }]] },
    { q: "Core?", t: "core", opts: [["Plank under 30 seconds", { core: "plank" }], ["Plank 30–60 seconds", { core: "hollow-hold" }], ["Hanging knee raises", { core: "tuck-l-sit" }], ["Straight-leg hanging raises", { core: "l-sit" }], ["L-sit for 15 seconds", { core: "toes-to-bar" }]] },
    { q: "Abs?", t: "abs", opts: [["Just getting started", { abs: "dead-bug" }], ["Crunches and lying leg raises feel easy", { abs: "hollow-rock" }], ["Hanging knee raises are fine", { abs: "windshield-wiper" }], ["Hanging leg raises or ab-wheel rollouts are fine", { abs: "ring-fallout" }], ["Toes-to-bar and dragon flags", { abs: "ring-pike" }]] },
    { q: "Calf raises (and heel pain)?", t: "calves", opts: [["Heel pain right now — start gently", { calves: "calf-raise" }], ["20 two-leg calf raises, no pain", { calves: "stair-calf-raise" }], ["Single-leg calf raises on a step", { calves: "eccentric-heel-drop" }], ["Slow towel calf raises are easy", { calves: "loaded-calf-raise" }]] },
    { q: "Balance on the slackboard?", t: "balance", opts: [["New to it", { balance: "sb-assisted" }], ["30 seconds on one leg, hands free", { balance: "sb-split-squat" }], ["Squats on the line are fine", { balance: "sb-magic-minute" }], ["One-leg squats on the line", { balance: "sb-eyes-closed" }]] },
    { q: "Upside down?", t: "handstand", opts: [["Never been upside down", { handstand: "ladder-walk-up" }], ["I can do a frog stand / crow", { handstand: "headstand" }], ["Wall handstand for 30 seconds", { handstand: "chest-to-wall-handstand" }], ["I can kick up and balance briefly", { handstand: "kick-up" }], ["Freestanding for 15 seconds or more", { handstand: "freestanding-handstand" }]] }
  ];
  function viewStart() {
    const s = S.settings;
    let h = '<section class="hero slim"><h1>Find your level</h1><div class="hero-meta">Pick the closest answer — you can fine-tune any path later</div></section><form class="form quiz" id="quiz">';
    QUIZ.forEach((q, qi) => {
      const curIdx = lvl(q.t);
      let sel = -1; q.opts.forEach((o, oi) => { if (idxOf(o[1][q.t]) === curIdx) sel = oi; });
      if (!S.onboarded) sel = -1;
      h += '<fieldset><legend>' + (qi + 1) + ". " + esc(q.q) + '</legend><div class="opts">' + q.opts.map((o, oi) => '<label class="opt"><input type="radio" name="q' + qi + '" value="' + oi + '"' + (oi === sel ? " checked" : "") + "><span>" + esc(o[0]) + "</span></label>").join("") + "</div></fieldset>";
    });
    h += '<fieldset><legend>' + (QUIZ.length + 1) + '. Equipment</legend>' + EQUIP.map(q => '<label class="cb"><input type="checkbox" name="eq" value="' + q.k + '"' + (s.equip[q.k] ? " checked" : "") + "> " + esc(q.label) + "</label>").join("") + "</fieldset>";
    h += '<fieldset><legend>' + (QUIZ.length + 2) + '. Skills you want to chase</legend>' + SKILLS.map(t => '<label class="cb"><input type="checkbox" name="goal" value="' + t + '"' + ((s.goals || []).includes(t) ? " checked" : "") + "> " + esc(TRACK[t].name) + "</label>").join("") + "</fieldset>";
    h += '<fieldset><legend>' + (QUIZ.length + 3) + '. When do you train?</legend><div class="days">' + [1, 2, 3, 4, 5, 6, 0].map(d => '<label class="day"><input type="checkbox" name="day" value="' + d + '"' + (s.days.includes(d) ? " checked" : "") + "><span>" + DOW[d] + "</span></label>").join("") + '</div>' +
      '<div class="seg" style="margin-top:.6rem">' + [20, 35, 50].map(m => '<label><input type="radio" name="min" value="' + m + '"' + (s.minutes === m ? " checked" : "") + "><span>" + m + " min</span></label>").join("") + "</div></fieldset>";
    h += '<div class="finish"><button class="btn primary big" type="submit">Build my plan</button><p class="muted small">Unanswered questions start at step 1 of that path.</p></div></form>';
    return h;
  }
  function submitQuiz(form) {
    const fd = new FormData(form);
    QUIZ.forEach((q, qi) => {
      const v = fd.get("q" + qi);
      if (v == null) { if (!S.onboarded) { setLevelsFrom(Object.fromEntries(Object.keys(q.opts[0][1]).map(k => [k, q.opts[0][1][k]]))); } return; }
      setLevelsFrom(q.opts[+v][1]);
    });
    const eq = fd.getAll("eq"); EQUIP.forEach(q => { S.settings.equip[q.k] = eq.includes(q.k); });
    S.settings.goals = fd.getAll("goal");
    const days = fd.getAll("day").map(Number); if (days.length) S.settings.days = days;
    const mn = +fd.get("min"); if (mn) S.settings.minutes = mn;
    S.onboarded = true;
    unfreezeToday();
    save();
    location.hash = "#/today";
    toast("Your plan is ready — Level " + overallTier() + " · " + TIER[overallTier()].name);
  }
  function setLevelsFrom(map) { Object.keys(map).forEach(t => { S.level[t] = idxOf(map[t]); }); }
  function unfreezeToday() {
    const t = todayStr();
    Object.keys(S.plans).forEach(d => { if (d >= t && !(S.drafts[d] && hasDraftData(S.drafts[d]))) delete S.plans[d]; });
  }
  function hasDraftData(dr) { return Object.keys(dr.sets || {}).some(k => (dr.sets[k] || []).some(v => v != null)) || Object.keys(dr.check || {}).some(k => dr.check[k]); }

  /* ---------------- summary modal ---------------- */
  function showSummary(dateStr) {
    const L = S.log[dateStr]; if (!L) return;
    const n = (L.items || []).reduce((m, it) => m + it.vals.filter(v => v != null).length, 0);
    const ups = (L.levelUps || []).map(id => EX[id] ? "<li>⬆️ " + esc(EX[id].name) + " → " + esc((nextStep(EX[id]) || { name: "path mastered" }).name) + "</li>" : "").join("");
    const pbs = (L.items || []).filter(it => !it.backoff).map(it => {
      const best = Math.max.apply(null, it.vals.filter(v => v != null).concat([0]));
      const before = logDates().filter(d => d < dateStr).reduce((m, d) => Math.max(m, ...((S.log[d].items || []).filter(x => x.ex === it.ex && !x.backoff).map(x => Math.max.apply(null, x.vals.filter(v => v != null).concat([0]))))), 0);
      return best > before && before > 0 ? "<li>🏅 New best: " + esc(EX[it.ex].name) + " " + best + (EX[it.ex].type === "hold" ? " s" : " reps") + "</li>" : "";
    }).join("");
    const m = $("#modal");
    m.innerHTML = '<div class="mbox" role="dialog" aria-modal="true" aria-label="Workout summary"><h2>' + (L.kind === "recovery" ? "Recovery done 🌿" : "Workout saved 💪") + "</h2><p>" + esc(prettyDate(dateStr)) + " · " + esc(L.name) + "</p>" +
      '<div class="stats">' + stat(n, n === 1 ? "set" : "sets") + stat(L.checks || 0, "warm-up / mobility items") + stat(streak(), "streak") + "</div>" +
      (ups || pbs ? '<ul class="plain">' + ups + pbs + "</ul>" : "") +
      '<p class="muted small">Next workout: ' + esc(nextTrainingDay()) + '</p><button class="btn primary" data-act="close-modal">Nice</button></div>';
    m.hidden = false;
  }
  function nextTrainingDay() {
    let d = addDays(todayStr(), 1);
    for (let i = 0; i < 8; i++) { const p = planFor(d); if (p.kind === "train") return prettyDate(d) + " — " + p.name; d = addDays(d, 1); }
    return "pick training days in Settings";
  }

  /* ---------------- events ---------------- */
  function onClick(ev) {
    const t = ev.target.closest("[data-act]");
    if (!t) return;
    const act = t.dataset.act;
    if (["search", "equip", "goalcb", "lvl", "import", "footcare"].includes(act)) return;
    if (t.tagName === "A" && !["demo"].includes(act)) return;
    ev.preventDefault();
    const dateStr = t.dataset.date;
    switch (act) {
      case "skip-onboard": S.onboarded = true; save(); rerender(); toast("Starting at step 1 of every path. You can check your level any time."); break;
      case "minutes": S.settings.minutes = +t.dataset.m; unfreezeToday(); save(); rerender(); break;
      case "shuffle": {
        if (S.drafts[dateStr] && hasDraftData(S.drafts[dateStr]) && !confirm("You've already logged part of this day. Shuffle anyway? Logged sets stay saved.")) break;
        S.shuffle[dateStr] = (S.shuffle[dateStr] || 0) + 1; delete S.plans[dateStr]; save(); rerender(); toast("New warm-up, finisher and cool-down picks.");
        break;
      }
      case "check": {
        freeze(dateStr); const dr = draft(dateStr); dr.check[t.dataset.id] = !dr.check[t.dataset.id]; syncLog(dateStr); save(); rerender(); break;
      }
      case "set": {
        const slot = t.dataset.slot, k = +t.dataset.k;
        freeze(dateStr); const dr = draft(dateStr); const arr = dr.sets[slot] = dr.sets[slot] || [];
        if (arr[k] == null) {
          arr[k] = +t.dataset.aim; syncLog(dateStr); save();
          const plan = planFor(dateStr), c = cards(plan).find(x => x.slot === slot.replace(/-bo$/, ""));
          if (c && !/-bo$/.test(slot)) { const e = effEx(dateStr, c); const n = setsFor(plan, c, e); if (arr.filter(v => v != null).length < n) startRest(restFor(plan, c, e), "· " + e.name); else stopTimer(); }
          rerender();
        } else {
          editSet(t, dateStr, slot, k);
        }
        break;
      }
      case "hold": { const plan = planFor(dateStr), c = cards(plan).find(x => x.slot === t.dataset.slot); startHold(dateStr, t.dataset.slot, effEx(dateStr, c).name); break; }
      case "hold-stop": {
        if (!timer || timer.kind !== "hold") break;
        if (Date.now() < timer.start) { stopTimer(); break; }
        const secs = Math.round((Date.now() - timer.start) / 1000), d = timer.dateStr, slot = timer.slot;
        stopTimer(); freeze(d);
        const plan = planFor(d), c = cards(plan).find(x => x.slot === slot), e = effEx(d, c), n = setsFor(plan, c, e);
        const dr = draft(d), arr = dr.sets[slot] = dr.sets[slot] || [];
        let k = 0; while (k < n && arr[k] != null) k++;
        if (k >= n) { toast("All sets already logged — tap a set to change it."); break; }
        arr[k] = secs; syncLog(d); save(); rerender(); toast("Logged " + secs + " s for set " + (k + 1));
        if (arr.filter(v => v != null).length < n) startRest(restFor(plan, c, e), "· " + e.name);
        break;
      }
      case "timer-add": if (timer && timer.kind === "rest") timer.end += 15000; tick(); break;
      case "timer-close": stopTimer(); break;
      case "toggle-done": { const k = t.dataset.key; if (openDone.has(k)) openDone.delete(k); else openDone.add(k); rerender(); break; }
      case "toggle-how": { const box = $("#how-" + t.dataset.slot); if (box) { box.hidden = !box.hidden; $$('[data-act="toggle-how"][data-slot="' + t.dataset.slot + '"]').forEach(b => { if (b.classList.contains("btn")) b.textContent = box.hidden ? "How to ▾" : "Hide ▴"; }); } break; }
      case "play": { const id = t.dataset.vid, wrap = t.closest(".video"); wrap.querySelector(".vplay").outerHTML = '<div class="vframe"><iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0&modestbranding=1" title="YouTube video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>'; break; }
      case "demo": { const box = document.getElementById(t.dataset.box); if (box) { if (box.hidden) { box.innerHTML = demoBlock(t.dataset.vid); box.hidden = false; } else { box.hidden = true; box.innerHTML = ""; } } break; }
      case "swap": { freeze(dateStr); (S.swaps[dateStr] = S.swaps[dateStr] || {})[t.dataset.slot] = t.dataset.ex; const dr = draft(dateStr); delete dr.sets[t.dataset.slot]; syncLog(dateStr); save(); rerender(); toast("Swapped to " + EX[t.dataset.ex].name + " for today."); break; }
      case "unswap": { const sw = S.swaps[dateStr] || {}; delete sw[t.dataset.slot]; const dr = draft(dateStr); delete dr.sets[t.dataset.slot]; syncLog(dateStr); save(); rerender(); break; }
      case "levelup": {
        const e = EX[t.dataset.ex], i = idxOf(e.id);
        setLevel(e.track, Math.max(lvl(e.track), i + 1));
        const dr = draft(dateStr); if (!dr.levelUps.includes(e.id)) dr.levelUps.push(e.id); syncLog(dateStr); save(); rerender();
        const nx = nextStep(e); toast(nx ? "Moved up! Next time: " + nx.name : "Path mastered: " + TRACK[e.track].name + " 🏆");
        break;
      }
      case "finish": {
        freeze(dateStr); draft(dateStr);
        if (!S.log[dateStr]) syncLog(dateStr);
        if (!S.log[dateStr]) { const p = planFor(dateStr); S.log[dateStr] = { kind: p.kind, key: p.key, name: p.name, items: [], checks: 0, levelUps: [], ts: Date.now() }; }
        S.log[dateStr].finished = true; save(); stopTimer(); rerender(); showSummary(dateStr); break;
      }
      case "close-modal": $("#modal").hidden = true; break;
      case "filter": ui.filter = t.dataset.f; rerender(); break;
      case "goal": { const g = S.settings.goals || (S.settings.goals = []); if (!g.includes(t.dataset.t)) g.push(t.dataset.t); unfreezeToday(); save(); rerender(); toast(TRACK[t.dataset.t].name + " added to your skill rotation."); break; }
      case "set-current": { const e = EX[t.dataset.ex]; setLevel(e.track, idxOf(e.id)); unfreezeToday(); save(); rerender(); toast(e.name + " is now your current step on the " + TRACK[e.track].name + " path."); break; }
      case "mark-mastered": { const e = EX[t.dataset.ex]; setLevel(e.track, Math.max(lvl(e.track), idxOf(e.id) + 1)); unfreezeToday(); save(); rerender(); toast("Marked mastered: " + e.name); break; }
      case "unmaster": { const e = EX[t.dataset.ex]; setLevel(e.track, idxOf(e.id)); unfreezeToday(); save(); rerender(); break; }
      case "day": { const d = +t.dataset.d, days = S.settings.days; const i = days.indexOf(d); if (i >= 0) { if (days.length > 1) days.splice(i, 1); else toast("Keep at least one training day."); } else days.push(d); unfreezeToday(); save(); rerender(); break; }
      case "theme": S.settings.theme = t.dataset.t; save(); applyTheme(); rerender(); break;
      case "export": {
        const blob = new Blob([JSON.stringify(S, null, 1)], { type: "application/json" });
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "rung-by-rung-backup-" + todayStr() + ".json"; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000); break;
      }
      case "reset": if (confirm("Delete all progress, levels and settings on this device?")) { localStorage.removeItem(KEY); S = load(); applyTheme(); location.hash = "#/today"; rerender(); toast("Reset. Fresh start!"); } break;
    }
  }
  function editSet(btn, dateStr, slot, k) {
    const dr = draft(dateStr), arr = dr.sets[slot];
    const input = document.createElement("input");
    input.type = "number"; input.inputMode = "numeric"; input.min = "0"; input.max = "999"; input.value = arr[k]; input.className = "setedit";
    input.setAttribute("aria-label", "Change set " + (k + 1) + " (empty to clear)");
    btn.replaceWith(input); input.focus(); input.select();
    let doneOnce = false;
    const commit = () => {
      if (doneOnce) return; doneOnce = true;
      const v = input.value.trim();
      if (v === "") arr[k] = null; else { const n = Math.max(0, Math.min(999, Math.round(+v))); arr[k] = isNaN(n) ? arr[k] : n; }
      syncLog(dateStr); save(); rerender();
    };
    input.addEventListener("blur", commit);
    input.addEventListener("keydown", e => { if (e.key === "Enter") input.blur(); if (e.key === "Escape") { doneOnce = true; rerender(); } });
  }
  function onChange(ev) {
    const t = ev.target, act = t.dataset.act;
    if (act === "equip") { S.settings.equip[t.dataset.k] = t.checked; unfreezeToday(); save(); rerender(); }
    else if (act === "footcare") { S.settings.footcare = t.checked; unfreezeToday(); save(); rerender(); }
    else if (act === "goalcb") { const g = S.settings.goals || (S.settings.goals = []); const i = g.indexOf(t.dataset.t); if (t.checked && i < 0) g.push(t.dataset.t); if (!t.checked && i >= 0) g.splice(i, 1); unfreezeToday(); save(); rerender(); }
    else if (act === "lvl") { setLevel(t.dataset.t, +t.value); unfreezeToday(); save(); toast(TRACK[t.dataset.t].name + ": " + (+t.value >= STEPS[t.dataset.t].length ? "mastered" : STEPS[t.dataset.t][+t.value].name)); }
    else if (act === "import" && t.files && t.files[0]) {
      const r = new FileReader();
      r.onload = () => { try { const s = JSON.parse(r.result); if (!s || s.v !== 1 || !s.level || !s.settings) throw new Error("bad"); localStorage.setItem(KEY, JSON.stringify(s)); S = load(); applyTheme(); rerender(); toast("Backup restored."); } catch (e) { toast("That file isn't a Rung by Rung backup."); } };
      r.readAsText(t.files[0]);
    }
  }
  function onInput(ev) {
    const t = ev.target;
    if (t.dataset.act === "search") { ui.q = t.value; const box = $("#skills-list"); if (box) box.innerHTML = route().arg === "level" ? skillsByLevel() : skillsByPath(); }
  }

  /* ---------------- boot ---------------- */
  document.addEventListener("click", onClick);
  document.addEventListener("change", onChange);
  document.addEventListener("input", onInput);
  document.addEventListener("submit", ev => { if (ev.target.id === "quiz") { ev.preventDefault(); submitQuiz(ev.target); } });
  document.addEventListener("keydown", ev => { if (ev.key === "Escape" && !$("#modal").hidden) $("#modal").hidden = true; });
  $("#modal").addEventListener("click", ev => { if (ev.target.id === "modal") $("#modal").hidden = true; });
  window.addEventListener("hashchange", render);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
  applyTheme();
  render();
  if (MIGRATED) { save(); setTimeout(() => toast("New in your plan: rings & dip bar, slackboard, walking pad, abs, glutes and daily plantar-fasciitis care."), 400); }
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

  /* test hook */
  window.RBR = { state: () => S, genPlan, planFor, estimateMin, EX, STEPS, WARM, COOL, FOOT, overallTier, todayStr };
})();
