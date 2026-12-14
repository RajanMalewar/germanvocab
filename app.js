/* Wortschatz – German vocabulary trainer. No build step, no network. */
(() => {
'use strict';

const LEVELS = ['A1', 'A2', 'B1', 'B2'];
const DAY = 86400000;
const K = { custom: 'gv_custom', prog: 'gv_progress', set: 'gv_settings', meta: 'gv_meta' };

// ---------- storage ----------
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

let custom = load(K.custom, []);          // [{id,de,en,art,pl,level,topic}]
let prog = load(K.prog, {});              // id -> {ef,reps,int,due,lapses,seen,wrong}
let settings = Object.assign({ levels: ['A1', 'A2', 'B1', 'B2'], topic: '', dir: 'de', newPerDay: 15 }, load(K.set, {}));
let meta = Object.assign({ day: '', newToday: 0, studyDays: [] }, load(K.meta, {}));

const today = () => new Date().toISOString().slice(0, 10);
function touchDay() { if (meta.day !== today()) { meta.day = today(); meta.newToday = 0; save(K.meta, meta); } }
touchDay();

// ---------- helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const hash = s => { let h = 5381; for (const c of s) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200); }
const isNoun = w => !!w.art;
const withArt = w => (w.art ? w.art + ' ' : '') + w.de;
const artHtml = w => w.art ? `<span class="art-${w.art}">${w.art}</span> ${esc(w.de)}` : esc(w.de);
const pluralText = w => !w.art ? '' : (!w.pl || w.pl === '-') ? 'no plural' : 'die ' + w.pl;

function speak(text) {
  if (!('speechSynthesis' in window)) return toast('Speech not supported in this browser');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'de-DE'; u.rate = 0.9;
  const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.startsWith('de')); if (v) u.voice = v;
  speechSynthesis.speak(u);
}

// ---------- words ----------
function parseStarter() {
  const out = [];
  for (const [topic, block] of Object.entries(window.STARTER_TOPICS || {})) {
    for (const line of block.split('\n')) {
      if (!line.trim()) continue;
      const [de, en, art, pl, level] = line.split('|').map(s => (s || '').trim());
      out.push({ id: 's_' + hash(art + ' ' + de), de, en, art, pl, level: level || 'A1', topic, custom: false });
    }
  }
  return out;
}
const starter = parseStarter();
const allWords = () => starter.concat(custom.map(w => ({ ...w, custom: true })));
const topics = () => [...new Set(allWords().map(w => w.topic))];
function pool() {
  return allWords().filter(w => settings.levels.includes(w.level) && (!settings.topic || w.topic === settings.topic));
}

// ---------- SM-2 spaced repetition ----------
const GRADES = [{ q: 1, label: 'Again', cls: 'bad' }, { q: 3, label: 'Hard', cls: 'warn' }, { q: 4, label: 'Good', cls: 'good' }, { q: 5, label: 'Easy', cls: 'primary' }];
function nextState(s, q) {
  s = Object.assign({ ef: 2.5, reps: 0, int: 0, due: 0, lapses: 0 }, s);
  const n = { ...s };
  if (q < 3) { n.reps = 0; n.int = 0; n.lapses++; n.due = Date.now() + 10 * 60000; }
  else {
    n.reps = s.reps + 1;
    if (n.reps === 1) n.int = q === 5 ? 3 : 1;
    else if (n.reps === 2) n.int = q === 3 ? 3 : 6;
    else n.int = Math.round(s.int * s.ef * (q === 3 ? 0.7 : q === 5 ? 1.3 : 1));
    n.int = Math.max(1, n.int);
    n.due = Date.now() + n.int * DAY;
  }
  n.ef = Math.max(1.3, s.ef + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  n.seen = (s.seen || 0) + 1;
  return n;
}
const fmtInt = n => n.int === 0 ? '10 min' : n.int === 1 ? '1 day' : n.int < 30 ? n.int + ' days' : n.int < 365 ? Math.round(n.int / 30) + ' mo' : (n.int / 365).toFixed(1) + ' yr';

// ---------- navigation & filters ----------
function show(view) {
  $$('#nav button').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  $$('main > section').forEach(s => s.classList.toggle('hidden', s.id !== 'view-' + view));
  ({ study: startStudy, words: renderWords, stats: renderStats, quiz: () => {}, add: renderTopicList })[view]();
}
$('#nav').addEventListener('click', e => { if (e.target.dataset.view) show(e.target.dataset.view); });

function renderFilters() {
  $('#levelBoxes').innerHTML = LEVELS.map(l => `<label><input type="checkbox" value="${l}" ${settings.levels.includes(l) ? 'checked' : ''}>${l}</label>`).join(' ');
  const t = topics();
  if (settings.topic && !t.includes(settings.topic)) settings.topic = '';
  $('#topicFilter').innerHTML = `<option value="">All topics</option>` + t.map(x => `<option ${x === settings.topic ? 'selected' : ''}>${esc(x)}</option>`).join('');
  $('#poolInfo').textContent = pool().length + ' words selected';
  renderStudyLevel();
}
// Level picker in the Study panel; kept in sync with the level checkboxes in the header.
const LEVEL_PRESETS = [
  ['All levels', LEVELS], ['A1', ['A1']], ['A2', ['A2']], ['B1', ['B1']], ['B2', ['B2']],
  ['A1 + A2', ['A1', 'A2']], ['A2 + B1', ['A2', 'B1']], ['B1 + B2', ['B1', 'B2']], ['Up to B1', ['A1', 'A2', 'B1']]
];
function renderStudyLevel() {
  const key = l => LEVELS.filter(x => l.includes(x)).join(',');
  const cur = key(settings.levels);
  const inTopic = allWords().filter(w => !settings.topic || w.topic === settings.topic);
  const count = ls => inTopic.filter(w => ls.includes(w.level)).length;
  let opts = LEVEL_PRESETS.map(([label, ls]) => `<option value="${key(ls)}" ${key(ls) === cur ? 'selected' : ''}>${label} (${count(ls)})</option>`).join('');
  if (!LEVEL_PRESETS.some(([, ls]) => key(ls) === cur))
    opts += `<option value="${cur}" selected>${cur ? cur.replace(/,/g, ' + ') : 'none'} (${count(settings.levels)})</option>`;
  $('#studyLevel').innerHTML = opts;
}
$('#studyLevel').addEventListener('change', e => {
  settings.levels = e.target.value ? e.target.value.split(',') : []; save(K.set, settings); refresh();
});
$('#levelBoxes').addEventListener('change', () => {
  settings.levels = $$('#levelBoxes input:checked').map(i => i.value); save(K.set, settings); refresh();
});
$('#topicFilter').addEventListener('change', e => { settings.topic = e.target.value; save(K.set, settings); refresh(); });
function refresh() {
  renderFilters();
  const v = $('#nav button.active').dataset.view;
  if (v === 'study') startStudy(); else if (v === 'words') renderWords(); else if (v === 'stats') renderStats();
}

// ---------- study ----------
let queue = [], cur = null, revealed = false, sessionTotal = 0, sessionDone = 0;
$('#studyDir').value = settings.dir;
$('#newPerDay').value = settings.newPerDay;
$('#studyDir').addEventListener('change', e => { settings.dir = e.target.value; save(K.set, settings); renderCard(); });
$('#newPerDay').addEventListener('change', e => { settings.newPerDay = Math.max(0, +e.target.value || 0); save(K.set, settings); startStudy(); });

function startStudy() {
  touchDay();
  const now = Date.now(), p = pool();
  const due = shuffle(p.filter(w => prog[w.id] && prog[w.id].due <= now)).sort((a, b) => prog[a.id].due - prog[b.id].due);
  const fresh = p.filter(w => !prog[w.id]);
  // Introduce new words in level order (A1 first), random within level.
  const newOnes = LEVELS.flatMap(l => shuffle(fresh.filter(w => w.level === l))).slice(0, Math.max(0, settings.newPerDay - meta.newToday));
  queue = due.concat(newOnes).map(w => w.id);
  sessionTotal = queue.length; sessionDone = 0;
  next();
}
function next() {
  const byId = Object.fromEntries(allWords().map(w => [w.id, w]));
  queue = queue.filter(id => byId[id]);
  cur = queue.length ? byId[queue[0]] : null;
  revealed = false;
  renderCard();
}
function renderCard() {
  const el = $('#studyCard');
  const p = pool(), now = Date.now();
  const dueCount = p.filter(w => prog[w.id] && prog[w.id].due <= now).length;
  $('#studyInfo').innerHTML = `<b>${queue.length}</b> left in this session · ${dueCount} due · ${p.filter(w => !prog[w.id]).length} not yet learned · new today ${meta.newToday}/${settings.newPerDay}`;
  $('#studyBar').style.width = sessionTotal ? (100 * sessionDone / sessionTotal) + '%' : '0';
  if (!cur) {
    const later = p.filter(w => prog[w.id]).map(w => prog[w.id].due).sort((a, b) => a - b)[0];
    el.innerHTML = `<div class="prompt">Fertig! 🎉</div><div class="sub">Nothing due right now${later ? ' · next review ' + new Date(later).toLocaleString() : ''}.</div>
      <div class="row" style="justify-content:center;margin-top:12px"><button class="btn" id="moreNew">Learn 10 more new words</button><button class="btn" id="goQuiz">Take a quiz</button></div>`;
    $('#moreNew').onclick = () => { settings.newPerDay = meta.newToday + 10; $('#newPerDay').value = settings.newPerDay; save(K.set, settings); startStudy(); };
    $('#goQuiz').onclick = () => show('quiz');
    return;
  }
  const w = cur, isNew = !prog[w.id], front = settings.dir === 'de';
  const tags = `<div><span class="tag">${esc(w.level)}</span> <span class="tag">${esc(w.topic)}</span>${isNew ? ' <span class="tag" style="color:var(--accent)">new</span>' : ''}</div>`;
  const deBlock = `<div class="prompt">${artHtml(w)}</div>${w.art ? `<div class="sub">Plural: ${esc(pluralText(w))}</div>` : ''}`;
  const enBlock = `<div class="prompt">${esc(w.en)}</div>`;
  let html = tags + (front ? `<div class="prompt">${artHtml(w)}</div>` : enBlock);
  if (!revealed) {
    html += `<div style="margin-top:16px"><button class="btn primary" id="reveal">Show answer <kbd>Space</kbd></button> <button class="btn" id="say">🔊</button></div>`;
  } else {
    html += `<hr style="border:0;border-top:1px solid var(--line);width:60%;margin:12px auto">` + (front ? `<div class="answer">${esc(w.en)}</div>${w.art ? `<div class="sub">Plural: ${esc(pluralText(w))}</div>` : ''}` : deBlock);
    html += `<div class="grades">` + GRADES.map((g, i) => `<button class="btn ${g.cls}" data-q="${g.q}">${g.label} <kbd>${i + 1}</kbd><small>${fmtInt(nextState(prog[w.id], g.q))}</small></button>`).join('') + `</div>
      <div><button class="btn" id="say">🔊 Listen</button></div>`;
  }
  el.innerHTML = html;
  $('#reveal')?.addEventListener('click', reveal);
  $('#say')?.addEventListener('click', () => speak(withArt(w)));
  $$('.grades button', el).forEach(b => b.onclick = () => grade(+b.dataset.q));
}
function reveal() { if (!cur || revealed) return; revealed = true; renderCard(); if (settings.dir === 'en') speak(withArt(cur)); }
function grade(q) {
  if (!cur || !revealed) return;
  if (!prog[cur.id]) { meta.newToday++; }
  prog[cur.id] = nextState(prog[cur.id], q);
  if (!meta.studyDays.includes(today())) meta.studyDays.push(today());
  save(K.prog, prog); save(K.meta, meta);
  queue.shift();
  if (q < 3) queue.splice(Math.min(queue.length, 3 + (Math.random() * 3 | 0)), 0, cur.id); // see it again soon
  else sessionDone++;
  next();
}
document.addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if ($('#view-study').classList.contains('hidden')) {
    if (!$('#view-quiz').classList.contains('hidden')) quizKey(e);
    return;
  }
  if (e.code === 'Space') { e.preventDefault(); reveal(); }
  else if (/^[1-4]$/.test(e.key) && revealed) grade(GRADES[+e.key - 1].q);
  else if (e.key.toLowerCase() === 's' && cur) speak(withArt(cur));
});

// ---------- answer checking ----------
const fold = s => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
const clean = s => String(s).trim().replace(/\s+/g, ' ').replace(/[.!?…]+$/, '');
function variants(de) {
  // "WG (Wohngemeinschaft)" -> ["WG (Wohngemeinschaft)", "WG", "Wohngemeinschaft"]; "a / b" -> both
  const v = new Set([clean(de)]);
  const m = de.match(/^(.*?)\s*\((.*)\)\s*$/); if (m) { v.add(clean(m[1])); v.add(clean(m[2])); }
  de.split(/\s*[\/,]\s*/).forEach(x => x && v.add(clean(x)));
  return [...v];
}
// returns 'exact' | 'case' | 'umlaut' | false
function matchWord(input, de) {
  input = clean(input);
  for (const v of variants(de)) {
    if (input === v) return 'exact';
    if (input.toLowerCase() === v.toLowerCase()) return 'case';
    if (fold(input) === fold(v)) return 'umlaut';
  }
  return false;
}
function splitArticle(input) {
  const m = clean(input).match(/^(der|die|das)\s+(.+)$/i);
  return m ? { art: m[1].toLowerCase(), word: m[2] } : { art: '', word: clean(input) };
}

// ---------- quiz ----------
let quiz = null;
$('#quizSetup').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) startQuiz(b.dataset.mode); });
$('#quizQuit').onclick = () => finishQuiz();

const MODE_NAMES = { 'de-en': 'German → English', 'en-de': 'English → German', type: 'Type the German', article: 'der, die or das?', plural: 'Plural forms', mistakes: 'My mistakes' };
function startQuiz(mode) {
  let p = pool();
  if (mode === 'article') p = p.filter(w => isNoun(w) && !/ /.test(w.de) && w.de !== w.pl);
  if (mode === 'plural') p = p.filter(w => isNoun(w) && w.pl && w.pl !== '-' && w.de !== w.pl);
  if (mode === 'mistakes') p = allWords().filter(w => prog[w.id]?.wrong > 0).sort((a, b) => prog[b.id].wrong - prog[a.id].wrong);
  if (p.length < (mode.includes('-') ? 4 : 1)) return toast(mode === 'mistakes' ? 'No mistakes recorded yet – take a quiz first.' : 'Not enough words in the current filter.');
  const n = +$('#quizLen').value;
  const items = (mode === 'mistakes' ? p.slice(0, n) : shuffle(p).slice(0, n));
  quiz = { mode: mode === 'mistakes' ? 'type' : mode, name: MODE_NAMES[mode], items: shuffle(items), i: 0, score: 0, wrong: [], answered: false, pool: p.length >= 4 ? p : pool() };
  $('#quizSetup').classList.add('hidden'); $('#quizDone').classList.add('hidden'); $('#quizRun').classList.remove('hidden');
  renderQ();
}
function renderQ() {
  const q = quiz, w = q.items[q.i], el = $('#quizCard');
  q.answered = false;
  $('#quizTitle').textContent = `${q.name} · ${q.i + 1} / ${q.items.length}`;
  $('#quizScore').textContent = `✔ ${q.score}`;
  $('#quizBar').style.width = (100 * q.i / q.items.length) + '%';
  const tag = `<div><span class="tag">${esc(w.level)}</span> <span class="tag">${esc(w.topic)}</span></div>`;
  if (q.mode === 'de-en' || q.mode === 'en-de') {
    const toDe = q.mode === 'en-de';
    const same = x => toDe ? withArt(x) : x.en;
    const distract = shuffle(q.pool.filter(x => x.id !== w.id && same(x) !== same(w)));
    // prefer distractors of the same kind (noun vs non-noun)
    distract.sort((a, b) => (isNoun(b) === isNoun(w)) - (isNoun(a) === isNoun(w)));
    const opts = shuffle([w, ...distract.slice(0, 3)]);
    el.innerHTML = tag + `<div class="prompt">${toDe ? esc(w.en) : artHtml(w)}</div>
      <div class="options">${opts.map((o, i) => `<button class="btn" data-id="${o.id}"><kbd>${i + 1}</kbd> ${toDe ? artHtml(o) : esc(o.en)}</button>`).join('')}</div>
      <div class="feedback" id="fb"></div>`;
    if (!toDe) speak(withArt(w));
    $$('.options button', el).forEach(b => b.onclick = () => answerMC(b.dataset.id));
  } else if (q.mode === 'article') {
    el.innerHTML = tag + `<div class="prompt">___ ${esc(w.de)}</div><div class="sub">${esc(w.en)}</div>
      <div class="row" style="justify-content:center;margin-top:16px">${['der', 'die', 'das'].map((a, i) => `<button class="btn art-${a}" style="min-width:90px;font-size:18px" data-a="${a}"><kbd>${i + 1}</kbd> ${a}</button>`).join('')}</div>
      <div class="feedback" id="fb"></div>`;
    $$('[data-a]', el).forEach(b => b.onclick = () => answerArticle(b.dataset.a));
  } else {
    const plural = q.mode === 'plural';
    el.innerHTML = tag + (plural
      ? `<div class="prompt">${artHtml(w)}</div><div class="sub">${esc(w.en)} — what is the plural?</div>`
      : `<div class="prompt">${esc(w.en)}</div><div class="sub">${isNoun(w) ? 'Noun – type it with der / die / das' : 'Type the German'}</div>`) +
      `<form class="typebox" id="tf"><input type="text" id="ti" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${plural ? 'die …' : isNoun(w) ? 'der/die/das …' : ''}"><button class="btn primary">Check</button></form>
      <div class="umlauts">${['ä', 'ö', 'ü', 'ß', 'Ä', 'Ö', 'Ü'].map(c => `<button type="button" class="btn" data-ch="${c}">${c}</button>`).join('')}</div>
      <div class="feedback" id="fb"></div>`;
    const ti = $('#ti');
    $$('[data-ch]', el).forEach(b => b.onclick = () => { const s = ti.selectionStart, e = ti.selectionEnd; ti.value = ti.value.slice(0, s) + b.dataset.ch + ti.value.slice(e); ti.focus(); ti.setSelectionRange(s + 1, s + 1); });
    $('#tf').onsubmit = ev => { ev.preventDefault(); if (q.answered) return nextQ(); plural ? answerPlural(ti.value) : answerType(ti.value); };
    ti.focus();
  }
}
function record(w, ok) {
  const s = prog[w.id];
  if (!ok) { prog[w.id] = Object.assign({ ef: 2.5, reps: 0, int: 0, due: 0, lapses: 0 }, s, { wrong: ((s && s.wrong) || 0) + 1 }); if (s && s.reps) prog[w.id].due = Date.now(); }
  else if (s && s.wrong) s.wrong = Math.max(0, s.wrong - 1);
  if (!meta.studyDays.includes(today())) meta.studyDays.push(today());
  save(K.prog, prog); save(K.meta, meta);
}
function feedback(ok, html, cls) {
  const q = quiz, w = q.items[q.i];
  q.answered = true;
  if (ok) q.score++; else q.wrong.push(w);
  record(w, ok);
  const fb = $('#fb'); fb.className = 'feedback ' + (cls || (ok ? 'ok' : 'no')); fb.innerHTML = html +
    `<div style="margin-top:10px"><button class="btn primary" id="nextQ">${q.i + 1 < q.items.length ? 'Next' : 'Finish'} <kbd>Enter</kbd></button> <button class="btn" id="sayQ">🔊</button></div>`;
  $('#nextQ').onclick = nextQ; $('#sayQ').onclick = () => speak(withArt(w));
  $('#quizScore').textContent = `✔ ${q.score}`;
  if (q.mode !== 'de-en') speak(q.mode === 'plural' ? 'die ' + w.pl : withArt(w));
  if (!$('#ti')) $('#nextQ').focus();
}
function answerMC(id) {
  const q = quiz; if (q.answered) return;
  const w = q.items[q.i], ok = id === w.id;
  $$('.options button').forEach(b => { if (b.dataset.id === w.id) b.classList.add('correct'); else if (b.dataset.id === id) b.classList.add('wrong'); b.disabled = true; });
  feedback(ok, ok ? 'Richtig!' : `Falsch – ${artHtml(w)} = ${esc(w.en)}`);
}
function answerArticle(a) {
  const q = quiz; if (q.answered) return;
  const w = q.items[q.i], ok = a === w.art;
  $$('[data-a]').forEach(b => { b.disabled = true; if (b.dataset.a === w.art) b.style.outline = '2px solid var(--good)'; });
  feedback(ok, (ok ? 'Richtig! ' : 'Falsch – ') + `${artHtml(w)} · plural: ${esc(pluralText(w))}`);
}
function answerType(input) {
  if (!clean(input)) return;
  const w = quiz.items[quiz.i];
  const { art, word } = splitArticle(input);
  const m = matchWord(isNoun(w) ? word : clean(input), w.de);
  const correct = artHtml(w);
  if (!m) return feedback(false, `Falsch – correct: <b>${correct}</b>`);
  if (isNoun(w) && art !== w.art) return feedback(false, art ? `Word right, wrong article: it's <b>${correct}</b>` : `Word right, but nouns need their article: <b>${correct}</b>`);
  if (m === 'exact') return feedback(true, `Richtig! ${correct}`);
  if (m === 'umlaut') return feedback(true, `Accepted – but mind the spelling: <b>${correct}</b>`, 'meh');
  return feedback(true, isNoun(w) ? `Accepted – German nouns are capitalised: <b>${correct}</b>` : `Accepted – watch capitalisation: <b>${correct}</b>`, 'meh');
}
function answerPlural(input) {
  if (!clean(input)) return;
  const w = quiz.items[quiz.i];
  const { art, word } = splitArticle(input);
  const m = matchWord(word, w.pl), correct = `<span class="art-die">die</span> ${esc(w.pl)}`;
  if (!m) return feedback(false, `Falsch – plural: <b>${correct}</b>`);
  if (art && art !== 'die') return feedback(false, `Form right, but plural article is always <b>die</b>: ${correct}`);
  if (m === 'exact') return feedback(true, `Richtig! ${correct}`);
  return feedback(true, `Accepted – mind spelling/capitals: <b>${correct}</b>`, 'meh');
}
function nextQ() { if (!quiz || !quiz.answered) return; quiz.i++; if (quiz.i >= quiz.items.length) finishQuiz(); else renderQ(); }
function finishQuiz() {
  if (!quiz) return;
  const q = quiz, total = q.i + (q.answered && q.i < q.items.length ? 1 : 0);
  $('#quizRun').classList.add('hidden');
  const d = $('#quizDone'); d.classList.remove('hidden');
  const pct = total ? Math.round(100 * q.score / total) : 0;
  d.innerHTML = `<h3 style="margin-top:0">${esc(q.name)} – ${q.score} / ${total} (${pct}%)</h3>
    ${q.wrong.length ? `<p class="muted">Review these (they've been added to "My mistakes" and are due again in Study):</p>
    <table><tr><th>German</th><th>English</th><th>Plural</th></tr>${q.wrong.map(w => `<tr><td>${artHtml(w)}</td><td>${esc(w.en)}</td><td>${esc(pluralText(w))}</td></tr>`).join('')}</table>` : '<p>Perfekt – no mistakes! 🎉</p>'}
    <div class="row" style="margin-top:14px"><button class="btn primary" id="again">Same quiz again</button><button class="btn" id="back">Choose another</button></div>`;
  const mode = Object.keys(MODE_NAMES).find(k => MODE_NAMES[k] === q.name);
  $('#again').onclick = () => startQuiz(mode);
  $('#back').onclick = () => { d.classList.add('hidden'); $('#quizSetup').classList.remove('hidden'); };
  quiz = null;
}
function quizKey(e) {
  if (!quiz) return;
  if (e.key === 'Enter' && quiz.answered) { e.preventDefault(); return nextQ(); }
  if (quiz.answered) return;
  if ((quiz.mode === 'de-en' || quiz.mode === 'en-de') && /^[1-4]$/.test(e.key)) { const b = $$('.options button')[+e.key - 1]; if (b) b.click(); }
  if (quiz.mode === 'article' && /^[1-3]$/.test(e.key)) answerArticle(['der', 'die', 'das'][+e.key - 1]);
}
// Enter inside the typing input after answering → next question (handled by form submit).

// ---------- word list ----------
$('#search').addEventListener('input', renderWords);
$('#onlyCustom').addEventListener('change', renderWords);
function status(w) {
  const s = prog[w.id];
  if (!s) return '<span class="muted">new</span>';
  if (s.int >= 21) return '<span style="color:var(--good)">mastered</span>';
  if (s.due <= Date.now()) return '<span style="color:var(--warn)">due</span>';
  return `learning · ${new Date(s.due).toLocaleDateString()}`;
}
function renderWords() {
  const qs = fold($('#search').value.trim());
  let list = pool();
  if ($('#onlyCustom').checked) list = list.filter(w => w.custom);
  if (qs) list = list.filter(w => fold(w.de + ' ' + w.en + ' ' + w.pl).includes(qs));
  const shown = list.slice(0, 500);
  $('#wordTable').innerHTML = `<p class="muted small">${list.length} words${list.length > 500 ? ' (showing 500)' : ''}</p>
    <table><tr><th>German</th><th>Plural</th><th>English</th><th>Level</th><th>Topic</th><th>Status</th><th></th></tr>
    ${shown.map(w => `<tr><td>${artHtml(w)} <button class="btn" style="padding:0 6px" data-say="${w.id}" title="Listen">🔊</button></td><td>${esc(w.art ? (w.pl === '-' ? '—' : w.pl) : '')}</td><td>${esc(w.en)}</td><td>${esc(w.level)}</td><td>${esc(w.topic)}</td><td class="small">${status(w)}</td>
      <td style="white-space:nowrap">${w.custom ? `<button class="btn" style="padding:2px 8px" data-edit="${w.id}">Edit</button> <button class="btn bad" style="padding:2px 8px" data-del="${w.id}">✕</button>` : ''}</td></tr>`).join('')}</table>`;
}
$('#wordTable').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  const w = allWords().find(x => x.id === (t.dataset.say || t.dataset.edit || t.dataset.del));
  if (!w) return;
  if (t.dataset.say) speak(withArt(w));
  if (t.dataset.del && confirm(`Delete "${withArt(w)}"?`)) { custom = custom.filter(x => x.id !== w.id); delete prog[w.id]; save(K.custom, custom); save(K.prog, prog); renderFilters(); renderWords(); }
  if (t.dataset.edit) startEdit(w);
});

// ---------- add / edit ----------
let editing = null;
function renderTopicList() { $('#topicList').innerHTML = topics().map(t => `<option value="${esc(t)}">`).join(''); }
function startEdit(w) {
  editing = w.id; show('add');
  const f = $('#addForm');
  for (const k of ['de', 'en', 'art', 'pl', 'level', 'topic']) f.elements[k].value = w[k] || '';
  $('#addTitle').textContent = 'Edit word'; $('#addSubmit').textContent = 'Save changes'; $('#addCancel').classList.remove('hidden');
  f.elements.de.focus();
}
function endEdit() { editing = null; $('#addForm').reset(); $('#addTitle').textContent = 'Add a word'; $('#addSubmit').textContent = 'Add word'; $('#addCancel').classList.add('hidden'); }
$('#addCancel').onclick = endEdit;
function normalizeWord(o) {
  let de = clean(o.de || ''), art = String(o.art || '').trim().toLowerCase();
  const sp = splitArticle(de); if (sp.art && !art) { art = sp.art; de = sp.word; } else if (sp.art && sp.art === art) de = sp.word;
  if (!['der', 'die', 'das'].includes(art)) art = '';
  let pl = String(o.pl || '').trim().replace(/^die\s+/i, '');
  if (art && !pl) pl = '-';
  if (!art) pl = '';
  let level = String(o.level || 'B1').trim().toUpperCase(); if (!LEVELS.includes(level)) level = 'B1';
  return { de, en: String(o.en || '').trim(), art, pl, level, topic: String(o.topic || '').trim() || 'My words' };
}
$('#addForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, w = normalizeWord(Object.fromEntries(['de', 'en', 'art', 'pl', 'level', 'topic'].map(k => [k, f.elements[k].value])));
  if (!w.de || !w.en) return toast('German and English are required');
  if (editing) { const i = custom.findIndex(x => x.id === editing); if (i >= 0) custom[i] = { ...custom[i], ...w }; toast('Saved'); endEdit(); }
  else {
    if (allWords().some(x => x.de === w.de && x.art === w.art && x.en === w.en)) return toast('That word is already in the list');
    custom.push({ id: 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...w });
    toast(`Added: ${withArt(w)}`); f.reset(); f.elements.level.value = w.level; f.elements.topic.value = w.topic; f.elements.de.focus();
  }
  save(K.custom, custom);
  // make sure the new word's level/topic is visible in the filter
  if (!settings.levels.includes(w.level)) { settings.levels.push(w.level); save(K.set, settings); }
  renderFilters(); renderTopicList();
});

// ---------- import / export ----------
function parseCSV(text) {
  const first = text.split(/\r?\n/).find(l => l.trim()) || '';
  const delim = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  row.push(f); rows.push(row);
  return rows.filter(r => r.some(x => x.trim()));
}
const KEYMAP = { german: 'de', deutsch: 'de', de: 'de', word: 'de', english: 'en', englisch: 'en', en: 'en', translation: 'en', meaning: 'en', article: 'art', artikel: 'art', art: 'art', gender: 'art', plural: 'pl', pl: 'pl', level: 'level', cefr: 'level', niveau: 'level', topic: 'topic', category: 'topic', thema: 'topic' };
function importText(text) {
  text = text.replace(/^﻿/, '').trim();
  if (!text) return toast('Nothing to import');
  let recs;
  if (/^[\[{]/.test(text)) {
    let data; try { data = JSON.parse(text); } catch (err) { return toast('Invalid JSON: ' + err.message); }
    if (data && data.custom && data.progress) return restoreBackup(data);
    if (!Array.isArray(data)) data = data.words || [data];
    recs = data.map(o => { const r = {}; for (const [k, v] of Object.entries(o)) { const m = KEYMAP[k.toLowerCase()]; if (m) r[m] = v; } return r; });
  } else {
    const rows = parseCSV(text);
    let header = rows[0].map(h => KEYMAP[h.trim().toLowerCase()]);
    let body = rows.slice(1);
    if (!header.includes('de') || !header.includes('en')) { header = ['de', 'en', 'art', 'pl', 'level', 'topic']; body = rows; } // no header row
    recs = body.map(r => Object.fromEntries(header.map((k, i) => [k, (r[i] || '').trim()]).filter(([k]) => k)));
  }
  let added = 0, skipped = 0;
  const existing = new Set(allWords().map(w => w.art + '|' + w.de + '|' + w.en));
  for (const r of recs) {
    const w = normalizeWord(r);
    const key = w.art + '|' + w.de + '|' + w.en;
    if (!w.de || !w.en || existing.has(key)) { skipped++; continue; }
    existing.add(key);
    custom.push({ id: 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), ...w });
    if (!settings.levels.includes(w.level)) settings.levels.push(w.level);
    added++;
  }
  save(K.custom, custom); save(K.set, settings);
  renderFilters(); renderTopicList();
  toast(`Imported ${added} word${added === 1 ? '' : 's'}${skipped ? `, skipped ${skipped} (duplicate/incomplete)` : ''}`);
  return added;
}
$('#importBtn').onclick = () => { if (importText($('#importText').value)) $('#importText').value = ''; };
$('#importFile').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(importText); e.target.value = ''; };

function download(name, text, type) {
  // On phones, offer the share sheet (save to Files/Drive, send to yourself) instead of a download.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare) {
    const file = new File([text], name, { type });
    if (navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).catch(err => { if (err.name !== 'AbortError') saveFile(name, text, type); });
      return;
    }
  }
  saveFile(name, text, type);
}
function saveFile(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const csvCell = v => /[",;\n]/.test(v = String(v ?? '')) ? '"' + v.replace(/"/g, '""') + '"' : v;
const toCSV = list => '﻿german,english,article,plural,level,topic\n' + list.map(w => [w.de, w.en, w.art, w.pl, w.level, w.topic].map(csvCell).join(',')).join('\n');
const strip = w => ({ german: w.de, english: w.en, article: w.art, plural: w.pl, level: w.level, topic: w.topic });
$('#expCustomCsv').onclick = () => custom.length ? download('my-german-words.csv', toCSV(custom), 'text/csv') : toast('You have no own words yet');
$('#expCustomJson').onclick = () => custom.length ? download('my-german-words.json', JSON.stringify(custom.map(strip), null, 2), 'application/json') : toast('You have no own words yet');
$('#expAllCsv').onclick = () => download('german-words-all.csv', toCSV(allWords()), 'text/csv');
$('#expBackup').onclick = () => download(`wortschatz-backup-${today()}.json`, JSON.stringify({ app: 'wortschatz', version: 1, custom, progress: prog, settings, meta }, null, 2), 'application/json');
$('#restoreFile').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { try { restoreBackup(JSON.parse(t)); } catch (err) { toast('Invalid backup file'); } }); e.target.value = ''; };
function restoreBackup(d) {
  if (!d || !Array.isArray(d.custom) || typeof d.progress !== 'object') return toast('Not a Wortschatz backup');
  if (!confirm('Replace your current words and progress with this backup?')) return;
  custom = d.custom; prog = d.progress; settings = Object.assign(settings, d.settings || {}); meta = Object.assign(meta, d.meta || {});
  save(K.custom, custom); save(K.prog, prog); save(K.set, settings); save(K.meta, meta);
  toast('Backup restored'); refresh(); renderTopicList();
}

// ---------- stats ----------
function streak() {
  const days = new Set(meta.studyDays); let n = 0; const d = new Date();
  if (!days.has(today())) d.setDate(d.getDate() - 1);
  while (days.has(d.toISOString().slice(0, 10))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function renderStats() {
  const all = allWords(), now = Date.now();
  const learned = all.filter(w => prog[w.id]?.reps > 0), mastered = all.filter(w => prog[w.id]?.int >= 21);
  const due = all.filter(w => prog[w.id] && prog[w.id].due <= now);
  const tomorrow = all.filter(w => prog[w.id] && prog[w.id].due <= now + DAY);
  $('#statsGrid').innerHTML = [
    ['Words total', all.length], ['Your own words', custom.length], ['Learned', learned.length], ['Mastered (21d+)', mastered.length],
    ['Due now', due.length], ['Due within 24h', tomorrow.length], ['Day streak 🔥', streak()], ['Days studied', meta.studyDays.length]
  ].map(([k, v]) => `<div class="stat"><b>${v}</b><span class="muted small">${k}</span></div>`).join('');
  const row = (label, ws) => {
    const l = ws.filter(w => prog[w.id]?.reps > 0).length, m = ws.filter(w => prog[w.id]?.int >= 21).length, pct = ws.length ? Math.round(100 * l / ws.length) : 0;
    return `<tr><td>${esc(label)}</td><td>${ws.length}</td><td>${l}</td><td>${m}</td><td style="width:35%"><div class="progress"><div style="width:${pct}%"></div></div></td></tr>`;
  };
  const head = '<tr><th></th><th>Words</th><th>Learned</th><th>Mastered</th><th>Progress</th></tr>';
  $('#levelTable').innerHTML = `<table>${head}${LEVELS.map(l => row(l, all.filter(w => w.level === l))).join('')}</table>`;
  $('#topicTable').innerHTML = `<table>${head}${topics().map(t => row(t, all.filter(w => w.topic === t))).join('')}</table>`;
}
$('#resetProgress').onclick = () => { if (confirm('Reset all review progress? Your own words are kept.')) { prog = {}; meta = { day: today(), newToday: 0, studyDays: [] }; save(K.prog, prog); save(K.meta, meta); renderStats(); toast('Progress reset'); } };

// ---------- init ----------
renderFilters();
renderTopicList();
startStudy();
})();
