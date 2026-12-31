import { GAMES as ALL, BUNDLES as SETS } from './games.js';
const GAMES = ALL.filter(g => !g.hold), BUNDLES = SETS.filter(b => b.ids.every(i => GAMES.some(g => g.id === i)));

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const by = Object.fromEntries(GAMES.map(g => [g.id, g]));
const pr = new Intl.PluralRules('lt');
const w = (n, a, b, c) => ({ one: a, few: b }[pr.select(n)] ?? c);
const eur = v => v.toFixed(2).replace('.', ',') + '\u00a0€';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const FREE = 50, SHIP = { box: 2.49, home: 3.99, self: 0 };

/* ---------- būsena ---------- */
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } };
const mem = (k, v) => { try { if (v === undefined) return JSON.parse(sessionStorage.getItem('kruva-' + k)); sessionStorage.setItem('kruva-' + k, JSON.stringify(v)) } catch { return null } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} };
let cart = Object.fromEntries(Object.entries(load('kruva', {})).filter(([k, v]) => by[k] && v > 0));
const f = { n: null, t: null, m: null, k: '', q: '', lt: false, sort: '' };
let open3 = null; // atidaryta dėžė hero krūvoje

const PEOPLE = ['', 'Tik aš', 'Dviese', 'Trise', 'Keturiese', 'Penkiese', 'Šešiese', 'Septyniese', 'Aštuoniese ar daugiau'];
const PAWN = ['#E8202E', '#2447D8', '#14161C', '#0F9A5B', '#E0357F', '#7A1FE0', '#0B8DB0', '#14161C'];
const TIMES = [[20, '20 min.', 'Kol išverda bulvės'], [45, '45 min.', 'Kol iškepa pyragas'], [90, '1,5 val.', 'Kaip filmas, tik visi kalbasi'], [999, 'Visas vakaras', 'Laikrodį nusukam į sieną']];
const MOODS = [['juoktis', 'Norim juoktis'], ['galvoti', 'Norim pagalvoti'], ['kartu', 'Norim laimėti kartu'], ['vaikai', 'Žaidžia vaikai']];

const DUO = ['duel', 'morels', 'skyteam', 'azul', 'carcassonne', 'cascadia', 'beacon', 'lanterns', 'barenpark', 'verdant', 'kingdomino'];
const CATS = [ // progos pradžiai ir katalogui
  ['dviem', 'Dviem', g => DUO.includes(g.id), (a, b) => a.p[1] - b.p[1]],
  ['seimai', 'Šeimai', g => g.a <= 8 && g.p[1] >= 4],
  ['kompanijai', 'Didelei kompanijai', g => g.p[1] >= 6, (a, b) => a.p[0] - b.p[0]],
  ['pirmokams', 'Su pirmokais', g => g.a <= 7, (a, b) => a.a - b.a],
  ['kartu', 'Visi prieš žaidimą', g => g.mood.includes('kartu')],
  ['lietuviskai', 'Lietuviškai', g => g.lt],
];
const CATPIC = { dviem: 'duel', seimai: 'ttr', kompanijai: 'dixit', pirmokams: 'carcassonne', kartu: 'pandemic', lietuviskai: 'catan' };
const START = ['catan', 'ttr', 'codenames', 'azul', 'dixit', 'cascadia', 'carcassonne', 'wingspan', 'duel', 'pandemic'];
const KEYS = { vilkolakiai: 'vilkolakiai vilkolakis mafija', wingspan: 'paukščiai', ttr: 'traukiniai bilietas', kittens: 'katinai kačiukai katės', catan: 'katanas kolonistai', codenames: 'slapyvardžiai', carcassonne: 'karkasonas', pandemic: 'pandemija', mars: 'marsas', spyfall: 'šnipas', morels: 'grybai fungi', barenpark: 'meškos lokiai', zicke: 'vištos', motte: 'kandis', trucker: 'galaktika', cascadia: 'kaskadija', azul: 'plytelės', beacon: 'švyturys', verdant: 'augalai', lanterns: 'žibintai', burgle: 'plėšikai', skyteam: 'lėktuvas', kingdomino: 'domino' };
const fold = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/* ---------- smulkmenos ---------- */
export const range = ([a, b]) => a === b ? `${a}` : `${a}–${b}`;
const dur = t => t >= 60 && t % 30 === 0 ? `${String(t / 60).replace('.', ',')} val.` : `${t} min.`;
const pawnSvg = '<svg viewBox="0 0 24 34" aria-hidden="true"><path d="M12 1a7 7 0 0 1 4.300 12.500C17 19 19 24 22 28.500c1 1.700.3 4.500-2 4.500H4c-2.300 0-3-2.800-2-4.500C5 24 7 19 7.700 13.500A7 7 0 0 1 12 1Z"/></svg>';
const thick = g => g.t <= 20 ? 1 : g.t <= 45 ? 2 : g.t <= 90 ? 3 : 4;
// tikros nuotraukos: box = dėžė, front = viršelis tiesiai, spine = dėžės šonas, playN = žaidimas ant stalo
const pic = (id, k) => `img/p/${id}-${k}.webp`;
const has = g => g.foto?.box ? 'box' : 'front';
const cover = (g, size = 480, eager) => `<img class="k-${has(g)}" src="${pic(g.id, `${has(g)}-${size}`)}" width="${size}" height="${size}" alt="${g.title}, žaidimo dėžė" ${eager ? '' : 'loading="lazy"'} decoding="async">`;
const facts = g => `<span class="facts"><span><b>${range(g.p)}</b> ${w(g.p[1], 'žaidėjas', 'žaidėjai', 'žaidėjų')}</span><span><b>${dur(g.t)}</b></span><span>nuo <b>${g.a} metų</b></span><span class="${g.lt ? 'ltt' : 'oth'}">${g.lt ? 'Lietuviškai' : g.lang === 'Vokiečių ir anglų' ? 'Vokiškai ir angliškai' : g.lang === 'Vokiečių' ? 'Vokiškai' : 'Angliškai'}</span></span>`;
const qty = () => Object.values(cart).reduce((a, b) => a + b, 0);
const sub = () => Object.entries(cart).reduce((s, [k, v]) => s + by[k].price * v, 0);
const disc = () => { // kiekviena pilna paruošta krūva -10 %
  let left = { ...cart }, d = 0;
  for (const b of BUNDLES) { const n = Math.min(...b.ids.map(i => left[i] || 0)); if (n) { d += n * .1 * b.ids.reduce((s, i) => s + by[i].price, 0); b.ids.forEach(i => left[i] -= n) } }
  return Math.round(d * 100) / 100;
};
const goods = () => sub() - disc();

/* ---------- paieška: atleidžia klaidas ir tarpus ---------- */
function near(a, b, max) { // Levenšteinas su riba, b gali būti ilgesnis už a
  let r = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(r[j] + 1, n[j - 1] + 1, r[j - 1] + (a[i - 1] !== b[j - 1])); r = n }
  return Math.min(...r.slice(Math.max(0, a.length - max))) <= max;
}
function find(q) {
  const flat = t => fold(t).replace(/[^a-z0-9]+/g, ' ').trim(), all = flat(q).split(' ').filter(Boolean), W = all.filter(x => !/^(stalo|zaidim)/.test(x)), one = W.join('');
  if (!W.length) return all.length ? GAMES : [];
  const yr = fold(q).match(/(\d+)\s*(m\b|met)/); if (yr) return GAMES.filter(g => g.a <= +yr[1]).sort((a, b) => b.a - a.a);
  if (/^dovan/.test(W[0])) return GAMES.filter(g => g.learn <= 10 && g.t <= 60 && g.a <= 10);
  const hit = tol => GAMES.filter(g => {
    const T = flat([g.title, g.alt, KEYS[g.id], g.pub.replace(/lietuviškai išleido/g, ''), g.by].join(' ')), ws = T.split(' ');
    if (one.length > 3 && flat(g.title).replace(/ /g, '').includes(one)) return true;
    return W.every(x => /^lietuv/.test(x) ? g.lt : ws.some(t => x.length < 3 ? t.startsWith(x) : t.includes(x)) || tol && x.length > 3 && ws.some(t => t.length > 3 && near(x, t, x.length > 6 ? 2 : 1)));
  });
  const L = hit(false); return L.length ? L : hit(true);
}

/* ---------- filtras: niekada nepalieka tuščios krūvos ---------- */
function match() {
  const c = CATS.find(c => c[0] === f.k), by2 = l => f.sort ? [...l].sort((a, b) => a[f.sort] - b[f.sort]) : l;
  if (f.q) {
    const L = find(f.q), l = f.lt ? L.filter(g => g.lt) : L;
    if (l.length) return { list: by2(l), note: '' };
    if (L.length) return { list: by2(L), note: 'Lietuviškai tokio neturim. Rodom leidimą kita kalba.' };
    return { list: by2(GAMES), note: `Pagal „${f.q.trim()}“ nieko neradom. Štai visi žaidimai, kuriuos turim.`, none: 1 };
  }
  if (c) { const l = GAMES.filter(g => c[2](g) && (!f.lt || g.lt)); return { list: by2(c[3] ? l.sort(c[3]) : l), note: l.length ? '' : 'Lietuviškų tokiai progai dar neturim.' } }
  const P = g => !f.n || (g.p[0] <= f.n && g.p[1] >= f.n), T = g => !f.t || f.t === 999 || g.t <= f.t, M = g => !f.m || g.mood.includes(f.m);
  const all = f.lt ? GAMES.filter(g => g.lt) : GAMES;
  let note = '', list = all.filter(g => P(g) && T(g) && M(g));
  if (!list.length && f.lt && (list = GAMES.filter(g => P(g) && T(g) && M(g))).length) return { list: by2(list), note: 'Lietuviško leidimo tokiam vakarui neturim. Šie tinka, tik taisyklės kita kalba.', near: 1 };
  if (!list.length) { // artimiausi: vaikų niekada nesiūlom suaugusių žaidimų
    const S = l => l.sort((a, b) => a.t - b.t).slice(0, 6), kids = f.m === 'vaikai', any = fn => { const l = all.filter(fn); return l.length ? l : GAMES.filter(fn) };
    if (f.m && !kids && (list = any(g => P(g) && T(g))).length) note = f.n === 1 ? 'Tokios nuotaikos žaidimo vienam neturim. Šie tinka pagal laiką.' : 'Tokios nuotaikos žaidimo jums neturim. Šie tinka pagal žmones ir laiką.';
    else if ((list = S(any(g => P(g) && M(g)))).length) note = 'Per tiek laiko nespėsit. Šie trunka ilgiau, trumpiausi viršuje.';
    else if (kids) { list = S(any(g => T(g) && M(g))); if (!list.length) list = S(any(M)); note = 'Tokiam būriui su vaikais vieno žaidimo neužteks. Šie tinka mažesnei kompanijai.' }
    else { list = S(any(P)); note = f.n === 1 ? 'Tokio žaidimo vienam neturim. Šie arčiausiai.' : 'Tokio žaidimo tiek žmonių neturim. Šie arčiausiai.' }
    return { list, note, near: 1 };
  }
  if (f.t === 999 && list.length && Math.max(...list.map(g => g.t)) <= 45) note = 'Visas vakaras čia išeis tik iš kelių partijų. Spėsit.';
  if (f.t === 999) list = [...list].sort((a, b) => b.t - a.t);
  if (f.sort) list = [...list].sort((a, b) => a[f.sort] - b[f.sort]);
  return { list, note };
}

/* ---------- FLIP ---------- */
function flip(box, change) {
  if (calm.matches || !box.animate) return change();
  const a = new Map([...box.children].map(e => [e.dataset.id, e.getBoundingClientRect()]));
  change();
  [...box.children].forEach(e => {
    const o = a.get(e.dataset.id), n = e.getBoundingClientRect();
    if (n.top > innerHeight + 400 && (!o || o.top > innerHeight + 400)) return;
    if (!o) return e.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
    const dx = o.left - n.left, dy = o.top - n.top;
    if (dx || dy) e.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,0,.1,1)' });
  });
}

/* ---------- klausimai ---------- */
function controls() {
  $('#pawns').innerHTML = PAWN.map((c, i) => `<button type="button" style="--c:${c}" data-n="${i + 1}" aria-label="${PEOPLE[i + 1]}">${pawnSvg}<span>${i === 7 ? '8+' : i + 1}</span></button>`).join('');
  $('#times').innerHTML = TIMES.map(([t, l], i) => `<button type="button" data-t="${t}" style="--h:${i + 1}"><i></i><span>${l}</span></button>`).join('');
  $('#moods').innerHTML = MOODS.map(([m, l]) => `<button type="button" data-m="${m}">${l}</button>`).join('');
  $('#pawns').onclick = e => { const b = e.target.closest('button'); if (b) set('n', +b.dataset.n) };
  $('#times').onclick = e => { const b = e.target.closest('button'); if (b) set('t', +b.dataset.t) };
  $('#moods').onclick = e => { const b = e.target.closest('button'); if (b) set('m', b.dataset.m) };
  $('#sort').onchange = e => { f.sort = e.target.value; render() };
  $('#ltonly').onchange = e => { f.lt = e.target.checked; render() };
  $('#lucky').onclick = lucky; $('#showres').onclick = () => $('#zaidimai').scrollIntoView({ behavior: smooth() });
  $('#active').onclick = e => { const b = e.target.closest('button'); if (!b) return; const x = b.dataset.x; if (x === 'all') f.n = f.t = f.m = null; else if (x !== 'lt') f[x] = null; if (x === 'all' || x === 'lt') { f.lt = $('#ltonly').checked = false; if (location.hash === '#/visi/lietuviskai') history.replaceState(null, '', '#/visi') } render() };
  $('#q').oninput = e => { // paieška lieka adrese, tad veikia ir atnaujinus puslapį
    const v = e.target.value, h = v.trim() ? '#/paieska/' + encodeURIComponent(v.trim()) : '#/visi';
    if (page !== 'shop' || quiz) return v.trim() && go(h);
    history.replaceState(null, '', h); f.q = v.trim() ? v : ''; f.k = ''; render(); if (scrollY > 0) scrollTo({ top: 0, behavior: 'instant' });
  };
  $('#q').onfocus = e => e.target.select();
  $('.find').onsubmit = e => { e.preventDefault(); const v = $('#q').value.trim(); $('#q').blur(); if (page !== 'shop' || quiz) go(v ? '#/paieska/' + encodeURIComponent(v) : '#/visi') };
  $('#cats').innerHTML = CATS.map(([k, l, fn]) => { const L = GAMES.filter(fn), g = GAMES.includes(by[CATPIC[k]]) ? by[CATPIC[k]] : L[0]; return `<a href="#/visi/${k}" data-lt="${k === 'lietuviskai' ? 1 : 0}"><img src="${pic(g.id, 'front-480')}" alt="" width="480" height="480" decoding="async"><b>${l}</b><small>${L.length} ${w(L.length, 'žaidimas', 'žaidimai', 'žaidimų')}</small></a>` }).join('');
  $('#chips').innerHTML = `<a href="#/padek" class="hlp">Padėk išsirinkti</a><a href="#/visi">Visi</a>` + CATS.filter(c => c[0] !== 'lietuviskai').map(([k, l]) => `<a href="#/visi/${k}">${l}</a>`).join('');
  $('#sgrid').append(...START.filter(i => by[i]).slice(0, 8).map(i => card(by[i], 1)));
}
function set(k, v) { f[k] = f[k] === v ? null : v; open3 = null; render() }

function render() {
  const { list, note, near, none } = match(), any = f.n || f.t || f.m || f.lt;
  $$('#pawns button').forEach((b, i) => { b.classList.toggle('on', !!f.n && i < f.n); b.setAttribute('aria-pressed', f.n === i + 1) });
  $$('#times button').forEach(b => b.setAttribute('aria-pressed', f.t === +b.dataset.t));
  $$('#moods button').forEach(b => b.setAttribute('aria-pressed', f.m === b.dataset.m));
  $('#nval').textContent = f.n ? PEOPLE[f.n] : '';
  $('#tval').textContent = f.t ? TIMES.find(t => t[0] === f.t)[2] : '';
  const c = `${list.length} ${w(list.length, 'žaidimas', 'žaidimai', 'žaidimų')}`, k = CATS.find(c => c[0] === f.k);
  $('#h2cat').textContent = quiz ? (near ? 'Tiksliai tinkančių nėra' : any ? `${f.n === 1 ? 'Tau' : 'Jums'} tinka ${c}` : 'Kol kas tinka visi') : f.q ? (none ? 'Tokio žaidimo neturim' : `Radom ${list.length} ${w(list.length, 'žaidimą', 'žaidimus', 'žaidimų')}`) : k ? k[1] : f.lt ? 'Lietuviški žaidimai' : 'Visi žaidimai'; $('.cathead').classList.toggle('small', !!f.q || quiz);
  $$('#chips a').forEach(a => a.toggleAttribute('aria-current', !f.q && a.getAttribute('href') === (f.k ? '#/visi/' + f.k : '#/visi')));
  $('#active').innerHTML = [f.n && ['n', PEOPLE[f.n]], f.t && ['t', f.t === 999 ? 'Visas vakaras' : 'Iki ' + (f.t === 90 ? '1,5 val.' : f.t + ' min.')], f.m && ['m', MOODS.find(m => m[0] === f.m)[1]], f.lt && ['lt', 'Tik lietuviškai']].filter(Boolean).map(([k, l]) => `<button type="button" data-x="${k}" aria-label="Išjungti filtrą: ${l}">${l}<span aria-hidden="true">×</span></button>`).join('') + (any ? '<button type="button" class="all" data-x="all">Rodyti visus</button>' : '');
  $('#relaxed').hidden = !note; $('#relaxed').textContent = note;
  $('#showres').textContent = near ? 'Rodyti artimiausius' : `Rodyti ${list.length} ${w(list.length, 'žaidimą', 'žaidimus', 'žaidimų')}`;
  grid(list); mark(); if (quiz) mem('ans', { n: f.n, t: f.t, m: f.m });
}

/* ---------- katalogas ---------- */
const cards = new Map();
function card(g, fresh) {
  if (!fresh && cards.has(g.id)) return cards.get(g.id);
  const li = document.createElement('li'); li.className = 'card'; li.dataset.id = g.id; li.style.cssText = `--c:${g.c};--ink:${g.ink};--th:${thick(g)}`;
  li.innerHTML = `<a class="boxlink" href="#/z/${g.id}" tabindex="-1" aria-hidden="true"><span class="ph">${cover(g)}</span></a>
    <h3><a href="#/z/${g.id}">${g.title}</a></h3><p>${g.hook}</p>${facts(g)}
    <div class="buy"><b>${eur(g.price)}</b><button class="add" type="button" data-add="${g.id}" aria-label="Į krepšelį: ${g.title}">Į krepšelį</button></div>`;
  if (!fresh) cards.set(g.id, li); return li;
}
function grid(list) { flip($('#grid'), () => $('#grid').replaceChildren(...list.map(card))) }

/* ---------- hero krūva 3D ---------- */
let P3 = null, mode = 'wait', held = null, pageTall = false; // mode: wait | 3d | dom
const byWeight = l => [...l].sort((a, b) => b.w - a.w || b.h - a.h).map(g => g.id); // didelės apačioje
function hasGL() { try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false } }
async function start3d() {
  const dom = () => { if (mode !== 'wait') return; mode = 'dom'; $('#pile3').classList.add('no'); $('#stage').classList.add('flat'); $('#pile').hidden = false; pile() };
  if (!hasGL()) return dom();
  const late = setTimeout(dom, 5000);
  try {
    const [{ createPile }] = await Promise.all([import('./3d/pile3d.js')]);
    if (mode !== 'wait') return; clearTimeout(late);
    const c = $('#pile3'), tall = innerWidth < 1000; pageTall = tall; c.hidden = false;
    P3 = createPile(c, {
      catalog: GAMES.map(g => ({ id: g.id, title: g.title, color: g.c, ink: g.ink, w: g.w, d: g.d || g.w, h: g.h, cover: pic(g.id, 'front-1000'), spine: pic(g.id, 'spine') })),
      show: byWeight(HERO.map(i => by[i])), onSelect: pulled, padTop: tall ? .02 : .04, padBottom: tall ? .1 : .07,
      hold: () => innerWidth < 1000 ? { x: 0, y: .22, size: .62, width: .74 } : { x: 0, y: .04, size: .74, width: .4 },
    });
    mode = '3d'; $('#hint3').hidden = false; aria3(); window.pile3 = P3;
  } catch (e) { console.warn(e); $('#pile3').hidden = true; P3 = null; mode = 'wait'; clearTimeout(late); dom() }
}
function aria3() { $('#pile3').setAttribute('aria-label', 'Krūva: ' + HERO.map(i => by[i].title).join(', ') + '. Rodyklėmis rinkis dėžę, Enter ją ištraukia.') }
function pulled(id) {
  held = id; $('#stage').classList.toggle('held', !!id); const e = $('#pull'), g = by[id]; $('#hint3').hidden = !!id; e.hidden = !id; if (!id) return;
  e.setAttribute('aria-label', g.title);
  e.innerHTML = `<button class="close" type="button" data-unpull aria-label="Padėti atgal">×</button><h2>${g.title}</h2><p>${g.hook}</p>${facts(g)}<div class="buy"><b>${eur(g.price)}</b><button class="btn" type="button" data-add="${g.id}" aria-label="Į krepšelį: ${g.title}">Į krepšelį</button><a class="more" href="#/z/${g.id}">Plačiau</a></div>`; mark();
}

/* ---------- hero krūva be 3D ---------- */
const HERO = ['codenames', 'kittens', 'carcassonne', 'azul', 'ttr', 'dixit', 'wingspan', 'catan', 'mars'].filter(i => by[i]).slice(0, 8);
function pile() {
  if (mode !== 'dom') return;
  const show = HERO.map(i => by[i]);
  if (!open3 || !show.some(g => g.id === open3)) open3 = show[0].id;
  flip($('#pile'), () => {
    $('#pile').innerHTML = show.map((g, i) => {
      const o = g.id === open3;
      return `<li data-id="${g.id}" class="${o ? 'open' : ''}" style="--c:${g.c};--ink:${g.ink};--th:${thick(g)};--w:${(.62 + g.w / 30 * .36).toFixed(3)};--dx:${[0, 1.2, -1, .6, -1.4, .9, -.4, 1][i % 8]}">
      <button class="spine" type="button" style="background-image:url(${pic(g.id, 'spine')})" data-open="${g.id}" aria-expanded="${o}" aria-label="${g.title}, ${range(g.p)} ${w(g.p[1], 'žaidėjas', 'žaidėjai', 'žaidėjų')}, ${dur(g.t)}, ${eur(g.price)}">
        <span class="meta"><b>${range(g.p)}</b> žaid.<br><b>${dur(g.t)}</b></span></button>
      ${o ? `<div class="pulled"><a href="#/z/${g.id}">${cover(g, 480, 1)}</a><div><p>${g.hook}</p>${facts(g)}<div class="buy"><b>${eur(g.price)}</b><button class="add" type="button" data-add="${g.id}" aria-label="Į krepšelį: ${g.title}">Į krepšelį</button><a class="more" href="#/z/${g.id}">Plačiau</a></div></div></div>` : ''}</li>`;
    }).join('');
  });
}
let last, luck = false; function lucky() {
  const { list } = match(), pool = list.filter(g => g.id !== last), g = pool[Math.floor(Math.random() * pool.length)] || list[0];
  last = g.id; luck = true; const h = `#/z/${g.id}`; if ($('#sheet').open) { history.replaceState(null, '', h); route() } else go(h);
}

/* ---------- krūvos ---------- */
function bundles() {
  $('#bgrid').innerHTML = BUNDLES.map(b => {
    const s = b.ids.reduce((a, i) => a + by[i].price, 0);
    return `<article class="bundle" style="--c:${b.c}"><div class="bcovers">${b.ids.map(i => `<a href="#/z/${i}"><img src="${pic(i, 'front-480')}" alt="${by[i].title}" loading="lazy" decoding="async"></a>`).join('')}</div>
    <h3>${b.name}</h3><p>${b.text}</p><p class="bn">${b.ids.map(i => `${by[i].title}${by[i].lt ? ' <span class="ltt">LT</span>' : ''}`).join('<br>')}</p><p>${b.n}</p><div class="buy"><span><b>${eur(s * .9)}</b> <small>atskirai ${eur(s)}</small></span><button class="btn" type="button" data-bundle="${b.id}">Įdėti visus tris</button></div></article>`;
  }).join('');
}

/* ---------- žaidimo puslapis ---------- */
function pairOf(g) { // siūlom tik tai, ką gali žaisti ta pati kompanija
  const lo = Math.max(2, g.p[0]), ok = x => x.id !== g.id && x.p[0] <= lo && x.p[1] >= g.p[1] && x.a <= g.a + 2, L0 = GAMES.filter(ok), Lt = L0.filter(x => x.lt), L = g.lt && Lt.length ? Lt : L0;
  if (g.t >= 45) return [L.filter(x => x.t <= 20).sort((a, b) => Math.abs(a.a - g.a) - Math.abs(b.a - g.a))[0], 'Apšilimui, kol visi susirinks'];
  return [L.filter(x => x.t >= g.t * 1.5 && x.mood.some(m => g.mood.includes(m))).sort((a, b) => a.t - b.t)[0], 'Kai norėsis ko nors ilgesnio'];
}
const READ = ['Žaidžiant skaityti nereikia.', 'Kortelėse šiek tiek teksto.', 'Kortelėse daug teksto.'];
function gallery(g) {
  const L = [[pic(g.id, has(g) + '-1000'), `${g.title}, žaidimo dėžė`, pic(g.id, has(g) + '-480')], ...(g.foto?.wh || []).map((_, i) => [pic(g.id, 'play' + (i + 1)), `${g.title}, žaidimas ir jo dalys`])];
  return `<div class="gmain" id="gmain" tabindex="0" role="group" aria-label="Nuotraukos">${L.map(([s, a], i) => `<figure><img src="${s}" alt="${a}" ${i ? 'loading="lazy"' : ''} decoding="async"></figure>`).join('')}</div>${L.length > 1 ? `<div class="gthumbs">${L.map(([s, , t], i) => `<button type="button" data-shot="${i}" aria-label="Nuotrauka ${i + 1} iš ${L.length}" aria-pressed="${!i}"><img src="${t || s}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div>` : ''}`;
}
function sheet(id) {
  const g = by[id], [p, why] = pairOf(g), s = $('#sheet'); document.body.append($('#toast'));
  s.style.cssText = `--c:${g.c};--ink:${g.ink}`;
  s.innerHTML = `<div class="sin"><button class="scart" type="button" data-cart${qty() ? '' : ' hidden'}>Krepšelis <b>${eur(goods())}</b></button><button class="close" type="button" data-close aria-label="Uždaryti">×</button>
    <div class="scover">${gallery(g)}</div>
    <div class="sbody">
      ${luck ? `<p class="luck">${match().near ? 'Tiksliai tinkančio nėra, šis arčiausiai.' : 'Išrinkom šitą.'} <button type="button" data-again>Rinkti kitą</button></p>` : ''}<h2 id="sheettitle" tabindex="-1" autofocus>${g.title}</h2><p class="lang">${g.lt ? `<b>LT</b> Lietuviškas leidimas${g.alt ? ` „${g.alt}“` : ''}` : `${g.lang} kalba. ${READ[g.txt]}`}</p><p class="shook">${g.hook}</p>
      <dl class="big"><div><dt>Žaidėjai</dt><dd>${range(g.p)}</dd></div><div><dt>Trukmė</dt><dd>${dur(g.t)}</dd></div><div><dt>Amžius</dt><dd>${g.a}+</dd></div><div><dt>Išmoksi per</dt><dd>${g.learn} min.</dd></div></dl>
      <div class="sbuy"><b>${eur(g.price)}</b><button class="btn" type="button" data-add="${g.id}">Į krepšelį</button><small>${goods() + (cart[g.id] ? 0 : g.price) >= FREE ? 'Pristatysim nemokamai.' : `Paštomatas ${eur(SHIP.box)}, kurjeris ${eur(SHIP.home)}, užsakymams nuo 50 € nemokamai.`} Atkeliaus per 1–2 darbo dienas. Nežaistą grąžinsi per 14 dienų.</small></div>
      <h3>Kaip žaidžiama</h3><ol class="how">${g.how.map(h => `<li>${h}</li>`).join('')}</ol>
      <div class="fit"><div><h3>Tiks, jei</h3><p>${g.yes}</p></div><div><h3>Netiks, jei</h3><p>${g.no}</p></div></div>
      <h3>Kas dėžėje</h3><ul class="inbox">${g.box.map(b => `<li>${b}</li>`).join('')}</ul>
      ${p ? `<h3>${why}</h3><div class="pair"><a href="#/z/${p.id}">${cover(p)}</a><div><a href="#/z/${p.id}"><b>${p.title}</b></a><p>${p.hook}</p></div><button class="add" type="button" data-add="${p.id}" aria-label="Į krepšelį: ${p.title}">${eur(p.price)}, į krepšelį</button></div>` : ''}
      <p class="art">Sukūrė ${g.by}. Leidėjas: ${g.pub}${/[.!]$/.test(g.pub) ? '' : '.'} Nuotraukos leidėjų ir platintojų.${g.foto?.other ? ` ${g.foto.other}` : ''}</p>
    </div></div>`;
  if (!s.open) s.showModal(); s.scrollTop = 0; luck = false; mark();
  const m = $('#gmain'); m.onscroll = () => { const n = Math.round(m.scrollLeft / m.clientWidth); $$('.gthumbs button', s).forEach((b, i) => b.setAttribute('aria-pressed', i === n)) }; document.title = `${g.title}. Krūva`;
}

/* ---------- krepšelis ---------- */
let seen = []; // eilutės nešokinėja: išimtas žaidimas lieka vietoje, kol uždarai krūvą
const reseen = () => seen = Object.keys(cart);
function sync() { const c = load('kruva', {}); for (const k in cart) delete cart[k]; for (const k in c) if (by[k] && c[k] > 0) cart[k] = Math.min(9, c[k]) }
addEventListener('storage', e => { if (e.key !== 'kruva') return; sync(); for (const k in cart) if (!seen.includes(k)) seen.push(k); cartUi(); if (!$('#checkout').hidden && $('#checkout form') && !qty()) checkout() });
function setQty(id, n) { sync(); if (n > 0) cart[id] = Math.min(n, 9); else delete cart[id]; if (!seen.includes(id)) seen.push(id); save('kruva', cart); cartUi() }
function mark() { // antras paspaudimas nebededa kopijos, o atidaro krepšelį
  $$('[data-add]').forEach(b => { const on = !!cart[b.dataset.add]; b.dataset.txt ||= b.textContent; b.dataset.lab ||= b.getAttribute('aria-label') || b.textContent; b.classList.toggle('in', on); b.textContent = on ? 'Jau krepšelyje' : b.dataset.txt; b.setAttribute('aria-label', on ? `${by[b.dataset.add].title}: jau krepšelyje, atidaryti` : b.dataset.lab) });
  $$('[data-bundle]').forEach(b => { const on = BUNDLES.find(x => x.id === b.dataset.bundle).ids.every(i => cart[i]); b.classList.toggle('in', on); b.textContent = on ? 'Jau krepšelyje' : 'Įdėti visus tris' });
}
function cartUi() {
  const n = qty(), b = $('#cartbtn');
  $('.cartpile', b).innerHTML = Object.entries(cart).flatMap(([k, v]) => Array(v).fill(k)).slice(-5).map(k => `<i style="background:${by[k].c}"></i>`).join('') || '<i class="none"></i>';
  $('.cartsum', b).textContent = n ? eur(goods()) : '';
  b.setAttribute('aria-label', n ? `Krepšelis, ${n} ${w(n, 'žaidimas', 'žaidimai', 'žaidimų')}, ${eur(goods())}` : 'Krepšelis, tuščias');
  mark(); if ($('.scart')) $('.scart').hidden = !n, $('.scart b').textContent = eur(goods());
  if ($('#drawer').open) drawer();
  if (!$('#checkout').hidden && $('#checkout form')) summary();
}
const shipLine = d => { const l = FREE - goods(); return `<div class="free"><i style="width:${Math.min(100, goods() / FREE * 100)}%"></i></div><p class="freetxt">${l <= 0 ? 'Pristatysim nemokamai.' : l < 5 ? `Iki nemokamo pristatymo trūksta ${eur(l)}. Būtų gaila.` : `Dar ${eur(l)}, ir pristatysim nemokamai.`}${d && l > 0 ? ` Dabar: paštomatas ${eur(SHIP.box)}, kurjeris ${eur(SHIP.home)}.` : ''}</p>` };
function rows() {
  return seen.map(k => { const g = by[k], v = cart[k];
    if (!v) return `<li class="gone" data-id="${k}"><span class="rt">${g.title} išimtas</span><button type="button" class="undo" data-inc="${k}">Grąžinti</button></li>`;
    return `<li data-id="${k}"><a href="#/z/${k}" class="crop" tabindex="-1" aria-hidden="true"><img src="${pic(k, has(g) + '-480')}" alt=""></a><span class="rt"><a href="#/z/${k}"><b>${g.title}</b></a><span>${v > 1 ? `${v} × ${eur(g.price)} = ` : ''}<b>${eur(g.price * v)}</b></span><button type="button" class="rm" data-rm="${k}" aria-label="Išimti: ${g.title}">Išimti</button></span><span class="step"><button type="button" data-dec="${k}"${v < 2 ? ' disabled' : ''} aria-label="Vienu mažiau: ${g.title}">−</button><b>${v}</b><button type="button" data-inc="${k}"${v >= 9 ? ' disabled title="Daugiau nei 9 iš karto neparduodam"' : ''} aria-label="Vienu daugiau: ${g.title}">+</button></span></li>` }).join('');
}
const sums = co => `<p class="sum"><span>Žaidimai</span><b>${eur(goods() + disc())}</b></p>${disc() ? `<p class="sum"><span>Rinkinio nuolaida</span><b>−${eur(disc())}</b></p>${co ? '' : `<p class="sum"><span>Iš viso</span><b>${eur(goods())}</b></p>`}` : ''}`;
function drawer() {
  const n = qty(), d = $('#drawer');
  d.innerHTML = `<div class="din"><header><h2 id="drawertitle">Krepšelis</h2><button class="close" type="button" data-close aria-label="Uždaryti krepšelį">×</button></header>
  ${n || seen.length ? `<p class="dsub">${!n ? 'Krepšelis tuščias.' : ''}${!n ? '' : n === 1 ? 'Vienas žaidimas. Krūvos pradžia.' : n < 4 ? 'Jau panašu į krūvą.' : n < 7 ? 'Rimta krūva.' : 'Čia jau ne krūva, čia kalnas.'}</p><ul class="rows">${rows()}</ul>
  ${n ? `<div class="dfoot">${shipLine(1)}${sums()}<a class="btn wide" href="#/uzsakymas">Užsakyti</a></div>` : ''}`
      : `<div class="empty"><div class="ghost" aria-hidden="true"><i></i><i></i><i></i></div><p><b>Krepšelis tuščias.</b><br>Nuo kažko reikia pradėti.</p><button class="btn" type="button" data-close data-go="#/visi">Rinktis žaidimą</button></div>`}</div>`;
}
function openCart() { if (!$('#drawer').open) reseen(); drawer(); if (!$('#drawer').open) { history.pushState({ cart: 1 }, ''); $('#drawer').showModal() } }
function add(id, from) {
  setQty(id, (cart[id] || 0) + 1);
  toast(`„${by[id].title}“ jau krepšelyje.`, true); fly(id, from);
}
function fly(id, from) {
  const b = $('#cartbtn'), up = P3 && from?.closest('.pull') ? P3.screenRect(id) : null, o3 = $('#pile3').getBoundingClientRect(), src = up ? { src: pic(id, 'front-480'), getBoundingClientRect: () => new DOMRect(up.x + o3.x, up.y + o3.y, up.width, up.height) } : from?.closest('.card,.sin,.pulled,.pair,.bundle')?.querySelector('img');
  if (src && !calm.matches && !$('#sheet').open) {
    const a = src.getBoundingClientRect(), art = pic(id, 'front-480'), z = $('.cartpile', b).getBoundingClientRect(), i = document.createElement('div');
    i.className = 'fly'; i.style.cssText = `left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px;background:${by[id].c} url(${art}) center/cover`;
    document.body.append(i);
    i.animate([{ transform: 'none' }, { transform: `translate(${(z.left - a.left) * .6}px,${(z.top - a.top) - 40}px) scale(.35)`, offset: .6 }, { transform: `translate(${z.left - a.left}px,${z.top - a.top}px) scale(${z.width / a.width},${8 / a.height})` }], { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)' }).onfinish = () => { i.remove(); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump') };
  } else { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump') }
}
let tt; function toast(t, link) {
  const e = $('#toast'), host = $('#sheet').open ? $('#sheet') : document.body; host.append(e);
  e.innerHTML = `<span>${t}</span>${link ? '<button type="button" data-cart>Atidaryti krepšelį</button>' : ''}`; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 3500);
}

/* ---------- užsakymas ---------- */
const LOCKERS = ['Vilnius, „Akropolis“', 'Vilnius, „Panorama“', 'Vilnius, geležinkelio stotis', 'Kaunas, „Akropolis“', 'Kaunas, „Mega“', 'Klaipėda, „Akropolis“', 'Šiauliai, „Tilžė“', 'Panevėžys, „Babilonas“', 'Alytus, „Arena“', 'Marijampolė, autobusų stotis', 'Utena, autobusų stotis', 'Telšiai, autobusų stotis'];
let ship = 'box'; const typed = {}, kept = {};
function checkout() {
  const m = $('#checkout');
  if (!qty()) { m.innerHTML = `<div class="done"><h1>Krepšelis tuščias.</h1><p>Nuo kažko reikia pradėti.</p><a class="btn" href="#/visi">Rinktis žaidimą</a></div>`; return }
  m.innerHTML = `<h1>Užsakymas</h1><p class="note"><b>Čia bandomoji parduotuvė.</b> Pinigų nenuskaitysim, žaidimų neišsiųsim, o tai, ką įrašysi, niekur nekeliaus. Gali rašyti ir išgalvotus duomenis.</p>
  <div class="co"><form novalidate autocomplete="on">
    <fieldset><legend>Kontaktai</legend>
      <label>Vardas ir pavardė<input name="name" autocomplete="name"><em></em></label>
      <label>El. paštas<input name="email" type="email" inputmode="email" autocomplete="email"><em></em></label>
      <label>Telefonas<input name="tel" type="tel" inputmode="tel" autocomplete="tel" placeholder="+370"><em></em></label></fieldset>
    <fieldset><legend>Pristatymas</legend><div class="opts">
      <label><input type="radio" name="ship" value="box"><span>Į paštomatą<small>1–2 darbo dienos</small></span><b data-ship="box"></b></label>
      <label><input type="radio" name="ship" value="home"><span>Kurjeris į namus<small>1–2 darbo dienos</small></span><b data-ship="home"></b></label></div>
      <div id="addr"></div></fieldset>
    <fieldset><legend>Apmokėjimas</legend><div class="opts">
      <label><input type="radio" name="pay" value="bank" checked><span>Per banką dabar</span></label>
      <label><input type="radio" name="pay" value="cash"><span>Kortele atsiimant</span></label></div>
      <p class="hint">Pasirink bet kurį. Vis tiek nieko nenuskaitysim.</p></fieldset>
    <button class="btn wide" type="submit"></button></form>
    <aside><h2>Krepšelis</h2><ul class="rows"></ul><div class="sums"></div></aside></div>`;
  const fm = $('form', m); fm.ship.value = ship; if (kept.pay) fm.pay.value = kept.pay; for (const k of ['name', 'email', 'tel']) fm[k].value = kept[k] || ''; addr(); summary();
  fm.oninput = e => { const i = e.target; if (i.name === 'place' || i.name === 'zip') typed[ship] = [$('#addr [name=place]').value, $('#addr [name=zip]')?.value]; else kept[i.name] = i.value };
  fm.onchange = e => { if (e.target.name === 'ship') { ship = e.target.value; addr(); summary() } };
  fm.onsubmit = e => { e.preventDefault(); if (valid(fm)) { const s = { nr: 'K' + Math.floor(1000 + Math.random() * 9000), g: Object.entries(cart), sum: goods() + shipCost(ship), ship, to: [fm.place.value, fm.zip?.value].filter(Boolean).join(', '), mail: fm.email.value }; cart = {}; seen = []; save('kruva', cart); cartUi(); done(s) } };
  fm.addEventListener('focusout', e => { if (e.target.value && e.target.closest('label')?.querySelector('em')) check(e.target) });
}
function addr() {
  const old = $('#addr [name=place]'); if (old) typed[old.dataset.k] = [old.value, $('#addr [name=zip]')?.value];
  $('#addr').innerHTML = ship === 'box' ? `<label>Miestas ir paštomatas<input name="place" list="lockers" autocomplete="off" placeholder="Pradėk rašyti miestą"><datalist id="lockers">${LOCKERS.map(l => `<option>${l}</option>`).join('')}</datalist><em></em></label>` : `<label>Gatvė, namas, miestas<input name="place" autocomplete="street-address"><em></em></label><label>Pašto kodas<input name="zip" inputmode="numeric" autocomplete="postal-code"><em></em></label>`;
  const p = $('#addr [name=place]'), v = typed[ship] || []; p.dataset.k = ship; p.value = v[0] || ''; if ($('#addr [name=zip]')) $('#addr [name=zip]').value = v[1] || '';
}
const RULE = { name: [v => /\S+\s+\S+/.test(v.trim()), 'Trūksta pavardės.', 'Įrašyk vardą ir pavardę.'], email: [v => /^\S+@\S+\.\S{2,}$/.test(v), 'El. pašto adrese kažko trūksta. Pavyzdys: vardas@pastas.lt', 'Įrašyk el. paštą.'], tel: [v => v.replace(/\D/g, '').length >= 8, 'Telefono numeris per trumpas. Pavyzdys: +370 600 00000', 'Įrašyk telefono numerį.'], place: [v => v.trim().length > 2, 'Įrašyk, kur vežti.', 'Įrašyk, kur vežti.'], zip: [v => /^(LT-?)?\d{5}$/i.test(v.trim()), 'Pašto kodą sudaro 5 skaitmenys.', 'Įrašyk pašto kodą.'] };
function check(i) { const r = RULE[i.name]; if (!r) return true; const e0 = !i.value.trim(), ok = r[0](i.value); i.setAttribute('aria-invalid', !ok); i.closest('label').querySelector('em').textContent = ok ? '' : e0 ? r[2] : r[1]; return ok }
function valid(fm) { const bad = $$('input', fm).filter(i => !check(i)); bad[0]?.focus(); return !bad.length }
const shipCost = k => goods() >= FREE ? 0 : SHIP[k];
function summary() {
  const m = $('#checkout'); if (!qty() && !seen.length) return checkout();
  $('.rows', m).innerHTML = rows(); const s = shipCost(ship), t = goods() + s;
  $$('[data-ship]', m).forEach(e => e.textContent = shipCost(e.dataset.ship) ? eur(shipCost(e.dataset.ship)) : 'Nemokamai');
  $('.sums', m).innerHTML = `${shipLine()}${sums(1)}<p class="sum"><span>Pristatymas</span><b>${s ? eur(s) : 'Nemokamai'}</b></p><p class="sum tot"><span>Iš viso su PVM</span><b>${eur(t)}</b></p>`;
  $('form .btn', m).disabled = !qty(); $('form .btn', m).textContent = !qty() ? 'Krepšelis tuščias' : `Pateikti bandomąjį užsakymą, ${eur(t)}`;
}
const esc = t => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt()};`);
function done(s) {
  $('#checkout').innerHTML = `<div class="done"><h1 tabindex="-1">Viskas, krūva surinkta.</h1><p>Bandomasis užsakymas Nr. ${s.nr} pateiktas. Pinigų nenuskaitėm ir nieko neišsiųsim, nes parduotuvė bandomoji. Bet skonis tavo geras.</p>
  <ul class="olist">${s.g.map(([k, v]) => `<li><img src="${pic(k, has(by[k]) + '-480')}" alt=""><span>${by[k].title}${v > 1 ? `, ${v} vnt.` : ''}</span><b>${eur(by[k].price * v)}</b></li>`).join('')}</ul>
  <dl class="osum"><div><dt>Iš viso su pristatymu</dt><dd>${eur(s.sum)}</dd></div><div><dt>${s.ship === 'box' ? 'Paštomatas' : 'Kurjeris'}</dt><dd>${esc(s.to)}</dd></div><div><dt>Pristatymo trukmė</dt><dd>1–2 darbo dienos</dd></div></dl><a class="btn" href="#/visi">Į parduotuvę</a></div>`;
  scrollTo(0, 0); $('#checkout h1').focus();
}

/* ---------- maršrutai ---------- */
const TITLE = document.title; let inApp = 0, booted = false;
let skip = false, page = 'home', quiz = false, link = true, ans = mem('ans') || { n: null, t: null, m: null }, under = '#/'; const pos = {};
history.scrollRestoration = 'manual';
const go = h => { link = true; location.hash = h };
const smooth = () => calm.matches ? 'auto' : 'smooth';
function show(p) { // puslapiai: pradžia, katalogas, užsakymas; kiekvienas atsimena savo vietą
  const old = page; page = p; for (const k of ['home', 'shop', 'checkout']) $('#' + k).hidden = k !== p;
  document.body.dataset.page = p; if (old !== p) scrollTo({ top: link ? 0 : pos[p] || 0, behavior: 'instant' });
}
addEventListener('scroll', () => { pos[page] = scrollY }, { passive: true });
function route() {
  const [, r, id] = location.hash.split('/'), s = $('#sheet'), d = $('#drawer'), was = s.open, viaLink = link; if (d.open) d.close();
  if (r === 'z' && by[id]) { sheet(id); link = false; return }
  if (s.open) s.close(); const h = location.hash || '#/', moved = h !== under; under = h; mem('under', h);
  document.title = (r === 'uzsakymas' ? 'Užsakymas. Krūva' : r === 'padek' ? 'Padėk išsirinkti. Krūva' : r === 'kruvos' ? 'Rinkiniai. Krūva' : r === 'pagalba' ? 'Pristatymas ir klausimai. Krūva' : r === 'visi' ? `${CATS.find(c => c[0] === id)?.[1] || 'Visi žaidimai'}. Krūva` : TITLE);
  if (r && !['visi', 'padek', 'paieska', 'uzsakymas', 'kruvos', 'pagalba'].includes(r) || r === 'visi' && id && !CATS.some(c => c[0] === id)) toast('Tokio puslapio nėra, bet žaidimų yra.');
  const p = r === 'uzsakymas' ? 'checkout' : ['visi', 'padek', 'paieska'].includes(r) ? 'shop' : 'home', same = page === p;
  if (was && same && !moved) { link = false; return } // iš žaidimo lango grįžtam ten, kur buvom
  if (p === 'shop') {
    if (quiz && r !== 'padek') ans = { n: f.n, t: f.t, m: f.m };
    const back = !quiz; quiz = r === 'padek'; $('#quiz').hidden = !quiz; $('#chips').hidden = quiz; f.q = f.k = '';
    if (quiz) { if (back) Object.assign(f, ans) }
    else { f.n = f.t = f.m = null; if (r === 'paieska') { try { f.q = decodeURIComponent(id || '') } catch {} } else if (id === 'lietuviskai') { if (viaLink || !booted) f.lt = true; if (viaLink) f.sort = $('#sort').value = '' } else if (CATS.some(c => c[0] === id)) f.k = id; $('#ltonly').checked = f.lt }
    if (document.activeElement !== $('#q')) $('#q').value = f.q;
    render();
  } else { f.q = ''; $('#q').value = '' }
  show(p); link = false;
  if (p === 'checkout') { reseen(); return checkout() }
  if (skip) { skip = false; return $('#zaidimai').focus() }
  if (!booted && !r) return;
  const t = { kruvos: '#kruvos', pagalba: '#pagalba' }[r];
  if (t) { if (viaLink) $(t).scrollIntoView({ behavior: same ? smooth() : 'instant' });
    if (!booted) { let stop = false; for (const v of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(v, () => stop = true, { once: true, passive: true }); const fix = () => { if (!stop && location.hash === `#/${r}`) $(t).scrollIntoView({ behavior: 'instant' }) }; const ro = new ResizeObserver(fix); ro.observe($('#home')); setTimeout(() => ro.disconnect(), 5000) } // kol kraunasi šriftai ir nuotraukos, vieta nepabėga
    return $(t).focus({ preventScroll: true }) }
  if (same && viaLink) scrollTo({ top: 0, behavior: smooth() });
}
addEventListener('hashchange', () => { inApp++; $('#toast').classList.remove('on'); route() });
function closeSheet() { // Atgal grąžina ten, kur buvai
  if (inApp) history.back(); else { history.replaceState(null, '', mem('under') || '#/'); route() }
}
$('#sheet').addEventListener('cancel', e => { e.preventDefault(); closeSheet() });

document.addEventListener('click', e => {
  const t = e.target, a = k => t.closest(`[data-${k}]`), l = t.closest('a[href^="#/"]'), h = l?.getAttribute('href');
  if (l && !e.ctrlKey && !e.metaKey && !e.shiftKey) { // ta pati nuoroda veikia ir antrą kartą, o iš žaidimo į žaidimą istorija neauga
    link = true; if (l.classList.contains('skip')) skip = true;
    if ($('#drawer').open) { e.preventDefault(); inApp++; history.replaceState(null, '', h); return route() } // krepšelis istorijoje nepalieka tuščio žingsnio
    if (l.dataset.lt === '0') { f.lt = false; f.sort = $('#sort').value = '' } // iš pradžios plytelės visada matai tiek, kiek parašyta
    if (h === (location.hash || '#/')) { e.preventDefault(); return route() }
    if (h.startsWith('#/z/') && $('#sheet').open) { e.preventDefault(); history.replaceState(null, '', h); route(); return $('#sheet .close').focus({ preventScroll: true }) }
  }
  let b;
  if (t === $('#sheet')) return closeSheet();
  if (t === $('#drawer')) return $('#drawer').close();
  if (b = a('shot')) { const m = $('#gmain'); return m.scrollTo({ left: b.dataset.shot * m.clientWidth, behavior: calm.matches ? 'auto' : 'smooth' }) }
  if ((b = t.closest('.in')) && (b.dataset.add || b.dataset.bundle)) return openCart();
  if (b = a('add')) return add(b.dataset.add, b);
  if (b = a('bundle')) { const x = BUNDLES.find(x => x.id === b.dataset.bundle); x.ids.forEach(i => setQty(i, (cart[i] || 0) + 1)); toast(`„${x.name}“ jau krepšelyje. 10 % pigiau.`, true); return fly(x.ids[0], b) }
  if (b = a('inc')) { const k = b.dataset.inc; setQty(k, (cart[k] || 0) + 1); return $(`[data-inc="${k}"]`, $('#drawer').open ? $('#drawer') : document)?.focus() }
  if (b = a('rm')) { const k = b.dataset.rm; setQty(k, 0); return $(`li[data-id="${k}"] .undo`)?.focus() }
  if (b = a('dec')) { const k = b.dataset.dec; setQty(k, cart[k] - 1); const o = $('#drawer').open ? $('#drawer') : $('#checkout'); return ($(`[data-dec="${k}"]`, o) || $('[data-dec]', o) || $('.close, .btn', o))?.focus() }
  if (a('again')) return lucky();
  if (a('unpull')) { P3.deselect(); pulled(null); return $('#pile3').focus({ preventScroll: true }) }
  if (b = a('open')) { open3 = b.dataset.open; pile(); return $(`[data-open="${open3}"]`).focus({ preventScroll: true }) }
  if (a('cart') || t.closest('#cartbtn')) return openCart();
  if (b = a('close')) { const d = b.closest('dialog'); if (d.id === 'sheet') return closeSheet(); if (b.dataset.go && b.dataset.go !== location.hash) { go(b.dataset.go); return } d.close() }
});

// telefono „Atgal“ uždaro krepšelį, o ne parduotuvę
$('#drawer').addEventListener('close', () => { if (history.state?.cart) history.back() });
addEventListener('popstate', () => { const d = $('#drawer'); if (history.state?.cart) { if (!d.open) history.replaceState(null, '') } else if (d.open) d.close() });

controls(); render(); bundles(); cartUi(); route(); booted = true; start3d();
