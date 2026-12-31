import { GAMES, BUNDLES } from './games.js';
import { TITLES } from './titles.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const by = Object.fromEntries(GAMES.map(g => [g.id, g]));
const pr = new Intl.PluralRules('lt');
const w = (n, a, b, c) => ({ one: a, few: b }[pr.select(n)] ?? c);
const eur = v => v.toFixed(2).replace('.', ',') + '\u00a0€';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const FREE = 50, SHIP = { box: 2.49, home: 3.99, self: 0 };

/* ---------- būsena ---------- */
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} };
let cart = Object.fromEntries(Object.entries(load('kruva', {})).filter(([k, v]) => by[k] && v > 0));
const f = { n: null, t: null, m: null, lt: false, sort: '' };
let open3 = null; // atidaryta dėžė hero krūvoje

const PEOPLE = ['', 'Tik aš', 'Dviese', 'Trise', 'Keturiese', 'Penkiese', 'Šešiese', 'Septyniese', 'Aštuoniese ar daugiau'];
const PAWN = ['#E8202E', '#2447D8', '#FFC919', '#0F9A5B', '#FF5C9E', '#7A1FE0', '#FF7A00', '#14161C'];
const TIMES = [[20, '20 min.', 'Kol išverda bulvės'], [45, '45 min.', 'Kol iškepa pyragas'], [90, '1,5 val.', 'Kaip filmas, tik visi kalbasi'], [999, 'Visas vakaras', 'Laikrodį nusukam į sieną']];
const MOODS = [['juoktis', 'Norim juoktis'], ['galvoti', 'Norim pagalvoti'], ['kartu', 'Norim laimėti kartu'], ['vaikai', 'Žaidžia vaikai']];

/* ---------- smulkmenos ---------- */
export const range = ([a, b]) => a === b ? `${a}` : `${a}–${b}`;
const dur = t => t >= 60 && t % 30 === 0 ? `${String(t / 60).replace('.', ',')} val.` : `${t} min.`;
const pawnSvg = '<svg viewBox="0 0 24 34" aria-hidden="true"><path d="M12 1a7 7 0 0 1 4.300 12.500C17 19 19 24 22 28.500c1 1.700.3 4.500-2 4.500H4c-2.300 0-3-2.800-2-4.500C5 24 7 19 7.700 13.500A7 7 0 0 1 12 1Z"/></svg>';
const tl = (id, k) => { const t = TITLES[id][k]; return `<svg class="t-${k}" viewBox="0 0 ${t.w} ${t.h}" style="aspect-ratio:${t.w}/${t.h}" aria-hidden="true"><path d="${t.d}"/></svg>` };
const thick = g => g.t <= 20 ? 1 : g.t <= 45 ? 2 : g.t <= 90 ? 3 : 4;
const cover = (g, size = 480, eager) => `<img src="img/covers/${g.id}-${size}.webp" width="${size}" height="${size}" alt="${g.title}" ${eager ? '' : 'loading="lazy"'} decoding="async">`;
const facts = g => `<span class="facts"><span><b>${range(g.p)}</b> ${w(g.p[1], 'žaidėjas', 'žaidėjai', 'žaidėjų')}</span><span><b>${dur(g.t)}</b></span><span>nuo <b>${g.a} m.</b></span>${g.lt ? '<span class="ltt" title="Yra lietuviškas leidimas">LT</span>' : ''}</span>`;
const qty = () => Object.values(cart).reduce((a, b) => a + b, 0);
const sub = () => Object.entries(cart).reduce((s, [k, v]) => s + by[k].price * v, 0);
const disc = () => { // kiekviena pilna paruošta krūva -10 %
  let left = { ...cart }, d = 0;
  for (const b of BUNDLES) { const n = Math.min(...b.ids.map(i => left[i] || 0)); if (n) { d += n * .1 * b.ids.reduce((s, i) => s + by[i].price, 0); b.ids.forEach(i => left[i] -= n) } }
  return Math.round(d * 100) / 100;
};
const goods = () => sub() - disc();

/* ---------- filtras: niekada nepalieka tuščios krūvos ---------- */
function match() {
  const P = g => !f.n || (g.p[0] <= f.n && g.p[1] >= f.n), T = g => !f.t || f.t === 999 || g.t <= f.t, M = g => !f.m || g.mood.includes(f.m);
  const all = f.lt ? GAMES.filter(g => g.lt) : GAMES;
  let note = '', list = all.filter(g => P(g) && T(g) && M(g));
  if (!list.length && f.lt && (list = GAMES.filter(g => P(g) && T(g) && M(g))).length) return { list, note: 'Lietuviško leidimo tokiam vakarui neturim. Šie tinka, tik taisyklės užsienio kalba.' };
  const pick = fn => { const l = all.filter(fn); return l.length || !f.lt ? l : GAMES.filter(fn) };
  if (!list.length && f.m) { list = pick(g => P(g) && T(g)); if (list.length) note = 'Tokiai nuotaikai nieko neradom. Bet pagal žmones ir laiką šie tinka.' }
  if (!list.length) { list = pick(P); note = 'Tokiam žaidėjų skaičiui tokio trumpo žaidimo neturim. Šiems prireiks daugiau laiko.' }
  if (note && f.lt && !list.some(g => g.lt)) note += ' Lietuviško leidimo jie neturi.';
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
  $('#lucky').onclick = lucky;
  $('#active').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.x === 'all') { f.n = f.t = f.m = null; f.lt = $('#ltonly').checked = false } else f[b.dataset.x] = null; render() };
}
function set(k, v) { f[k] = f[k] === v ? null : v; open3 = null; render() }

function render() {
  const { list, note } = match(), any = f.n || f.t || f.m || f.lt;
  $$('#pawns button').forEach((b, i) => { b.classList.toggle('on', !!f.n && i < f.n); b.setAttribute('aria-pressed', f.n === i + 1) });
  $$('#times button').forEach(b => b.setAttribute('aria-pressed', f.t === +b.dataset.t));
  $$('#moods button').forEach(b => b.setAttribute('aria-pressed', f.m === b.dataset.m));
  $('#nval').textContent = f.n ? PEOPLE[f.n] : '';
  $('#tval').textContent = f.t ? TIMES.find(t => t[0] === f.t)[2] : '';
  const c = `${list.length} ${w(list.length, 'žaidimas tinka', 'žaidimai tinka', 'žaidimų tinka')}`;
  $('#gobtn').textContent = any ? `Rodyti ${list.length} ${w(list.length, 'žaidimą', 'žaidimus', 'žaidimų')}` : `Rodyti visus ${GAMES.length} ${w(GAMES.length, 'žaidimą', 'žaidimus', 'žaidimų')}`;
  $('#h2cat').textContent = any ? c : `Krūvoj ${GAMES.length} ${w(GAMES.length, 'žaidimas', 'žaidimai', 'žaidimų')}`;
  $('#active').innerHTML = [f.n && ['n', PEOPLE[f.n]], f.t && ['t', f.t === 999 ? 'Visas vakaras' : 'Iki ' + (f.t === 90 ? '1,5 val.' : f.t + ' min.')], f.m && ['m', MOODS.find(m => m[0] === f.m)[1]]].filter(Boolean).map(([k, l]) => `<button type="button" data-x="${k}" aria-label="Išjungti filtrą: ${l}">${l}<span aria-hidden="true">×</span></button>`).join('') + (any ? '<button type="button" class="all" data-x="all">Rodyti visus</button>' : '');
  $('#relaxed').hidden = !note; $('#relaxed').textContent = note;
  grid(list); pile(list);
}

/* ---------- katalogas ---------- */
const cards = new Map();
function card(g) {
  if (cards.has(g.id)) return cards.get(g.id);
  const li = document.createElement('li'); li.className = 'card'; li.dataset.id = g.id; li.style.cssText = `--c:${g.c};--ink:${g.ink};--th:${thick(g)}`;
  li.innerHTML = `<a class="boxlink" href="#/z/${g.id}" tabindex="-1" aria-hidden="true"><span class="box">${cover(g)}<span class="edge"></span></span></a>
    <h3><a href="#/z/${g.id}">${g.title}</a></h3><p>${g.hook}</p>${facts(g)}
    <div class="buy"><b>${eur(g.price)}</b><button class="add" type="button" data-add="${g.id}" aria-label="Įdėti į krūvą: ${g.title}">Į krūvą</button></div>`;
  cards.set(g.id, li); return li;
}
function grid(list) { flip($('#grid'), () => $('#grid').replaceChildren(...list.map(card))) }

/* ---------- hero krūva 3D ---------- */
let P3 = null, mode = 'wait', held = null; // mode: wait | 3d | dom
const txt = (g, k) => { const t = TITLES[g.id][k]; return { p: new Path2D(t.d), w: t.w, h: t.h } };
function spineTex(g) { // dėžės šonas: piešinio kampas, pavadinimas, žaidėjai ir laikas
  const W = innerWidth < 700 ? 1280 : 2048, H = Math.round(W * g.h * .88 / g.w), c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = W; c.height = H;
  const paint = img => {
    x.fillStyle = g.c; x.fillRect(0, 0, W, H);
    const a = Math.min(H * 1.25, W * .24);
    if (img) { const s = img.naturalWidth, q = s * .62, r = q * H / a; x.drawImage(img, s * .19, g.pos === 'top' ? s - Math.min(r, s) - s * .06 : s * .06, q, Math.min(r, s * .9), 0, 0, a, H) }
    const t = txt(g, 'l'), m = W * .2, k = Math.min(H * .46 / t.h, (W - a - m - W * .08) / t.w);
    x.save(); x.fillStyle = g.ti || g.ink; x.translate(a + (W - a - m - t.w * k) / 2, (H - t.h * k) / 2); x.scale(k, k); x.fill(t.p); x.restore();
    const f = Math.min(H * .2, W * .026); x.fillStyle = g.ink; x.textAlign = 'right'; x.textBaseline = 'middle'; x.font = `700 ${f}px Onest, sans-serif`;
    x.fillText(`${range(g.p)} žaid.`, W - W * .035, H / 2 - f * .68); x.fillText(dur(g.t), W - W * .035, H / 2 + f * .68);
    return c;
  };
  return new Promise(ok => { const i = new Image; i.onload = () => ok(paint(i)); i.onerror = () => ok(paint()); i.src = `img/covers/${g.id}-1000.webp` });
}
const byWeight = l => [...l].sort((a, b) => b.w - a.w || b.h - a.h).map(g => g.id); // didelės apačioje
function hasGL() { try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false } }
async function start3d() {
  const dom = () => { if (mode !== 'wait') return; mode = 'dom'; $('#pile').hidden = false; pile(match().list) };
  if (!hasGL()) return dom();
  const late = setTimeout(dom, 5000);
  try {
    const [{ createPile }] = await Promise.all([import('./3d/pile3d.js'), document.fonts.load('700 20px Onest')]);
    if (mode !== 'wait') return; clearTimeout(late);
    const c = $('#pile3'), tall = innerWidth < 1000; c.hidden = false;
    P3 = createPile(c, {
      catalog: GAMES.map(g => ({ id: g.id, title: g.title, color: g.c, ink: g.ink, w: g.w, d: g.w, h: g.h, cover: `img/covers/${g.id}-1000.webp`, spine: () => spineTex(g) })),
      show: byWeight(shown(match().list)), onSelect: pulled, padTop: tall ? .015 : .05, padBottom: tall ? .1 : .09,
      hold: () => innerHeight < 520 ? { x: 0, y: .4, size: .5, width: .6 } : innerWidth < 1000 ? innerWidth < 600 ? { x: 0, y: .34, size: .6, width: .72 } : { x: 0, y: .3, size: .56, width: .62 } : { x: 0, y: .22, size: .58, width: .7 },
    });
    mode = '3d'; $('#hint3').hidden = false; aria3(); window.pile3 = P3;
  } catch (e) { console.warn(e); $('#pile3').hidden = true; P3 = null; mode = 'wait'; clearTimeout(late); dom() }
}
function aria3() { $('#pile3').setAttribute('aria-label', 'Krūva: ' + shown(match().list).map(g => g.title).join(', ') + '. Rodyklėmis rinkis dėžę, Enter ją ištraukia.') }
function pulled(id) {
  held = id; const e = $('#pull'), g = by[id]; $('#hint3').hidden = !!id; e.hidden = !id; if (!id) return;
  e.setAttribute('aria-label', g.title);
  e.innerHTML = `<button class="close" type="button" data-unpull aria-label="Padėti atgal">×</button><h2>${g.title}</h2><p>${g.hook}</p>${facts(g)}<div class="buy"><b>${eur(g.price)}</b><button class="btn" type="button" data-add="${g.id}" aria-label="Įdėti į krūvą: ${g.title}">Į krūvą</button><a class="more" href="#/z/${g.id}">Plačiau</a></div>`;
}
const shown = list => (f.n || f.t || f.m || f.lt) ? list.slice(0, 8) : HERO.map(i => by[i]);

/* ---------- hero krūva be 3D ---------- */
const HERO = ['codenames', 'kittens', 'carcassonne', 'azul', 'ttr', 'dixit', 'wingspan', 'catan'].filter(i => by[i]);
function pile(list) {
  if (mode === 'wait') return;
  if (P3) { if (held) { P3.deselect(); pulled(null) } P3.setVisible(byWeight(shown(list))); return aria3() }
  const show = shown(list);
  if (!open3 || !show.some(g => g.id === open3)) open3 = show[0].id;
  flip($('#pile'), () => {
    $('#pile').innerHTML = show.map((g, i) => {
      const o = g.id === open3;
      return `<li data-id="${g.id}" class="${o ? 'open' : ''}" style="--c:${g.c};--ink:${g.ink};--th:${thick(g)};--w:${(.62 + g.w / 30 * .36).toFixed(3)};--dx:${[0, 1.2, -1, .6, -1.4, .9, -.4, 1][i % 8]}">
      <button class="spine" type="button" data-open="${g.id}" aria-expanded="${o}" aria-label="${g.title}, ${range(g.p)} ${w(g.p[1], 'žaidėjas', 'žaidėjai', 'žaidėjų')}, ${dur(g.t)}, ${eur(g.price)}">
        <span class="crop" style="background-image:url(img/covers/${g.id}-480.webp);background-position:50% ${g.pos === 'top' ? 88 : 18}%"></span>
        ${tl(g.id, 'l')}${tl(g.id, 'b')}<span class="meta"><b>${range(g.p)}</b> žaid.<br><b>${dur(g.t)}</b></span></button>
      ${o ? `<div class="pulled"><a href="#/z/${g.id}">${cover(g, 480, 1)}</a><div><p>${g.hook}</p>${facts(g)}<div class="buy"><b>${eur(g.price)}</b><button class="add" type="button" data-add="${g.id}" aria-label="Įdėti į krūvą: ${g.title}">Į krūvą</button><a class="more" href="#/z/${g.id}">Plačiau</a></div></div></div>` : ''}</li>`;
    }).join('');
  });
}
function lucky() {
  const { list } = match(), pool = list.filter(g => g.id !== (P3 ? held : open3)), g = pool[Math.floor(Math.random() * pool.length)] || list[0];
  if (!P3) return location.hash = `#/z/${g.id}`;
  if ($('#stage').getBoundingClientRect().top < 60) $('#stage').scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
  P3.setVisible(byWeight([g, ...shown(list).filter(x => x !== g)].slice(0, 8))); P3.select(g.id); pulled(g.id);
}

/* ---------- krūvos ---------- */
function bundles() {
  $('#bgrid').innerHTML = BUNDLES.map(b => {
    const s = b.ids.reduce((a, i) => a + by[i].price, 0);
    return `<article class="bundle" style="--c:${b.c}"><div class="bcovers">${b.ids.map(i => `<a href="#/z/${i}">${cover(by[i])}</a>`).join('')}</div>
    <h3>${b.name}</h3><p>${b.text}</p><p class="bn">${b.n}</p><div class="buy"><span><b>${eur(s * .9)}</b> <small>atskirai ${eur(s)}</small></span><button class="btn" type="button" data-bundle="${b.id}">Visą krūvą</button></div></article>`;
  }).join('');
}

/* ---------- žaidimo puslapis ---------- */
function pairOf(g) {
  const ok = x => x.id !== g.id && x.p[0] <= g.p[1] && x.p[1] >= g.p[0];
  if (g.t >= 45) return [GAMES.filter(x => ok(x) && x.t <= 20).sort((a, b) => Math.abs(a.a - g.a) - Math.abs(b.a - g.a))[0], 'Apšilimui, kol visi susirinks'];
  return [GAMES.filter(x => ok(x) && x.t > g.t && x.mood.some(m => g.mood.includes(m))).sort((a, b) => a.t - b.t)[0] || GAMES.filter(ok)[0], 'Kai norėsis ko nors ilgesnio'];
}
function sheet(id) {
  const g = by[id], [p, why] = pairOf(g), s = $('#sheet'); document.body.append($('#toast'));
  s.style.cssText = `--c:${g.c};--ink:${g.ink}`;
  s.innerHTML = `<div class="sin"><button class="close" type="button" data-close aria-label="Uždaryti">×</button>
    <div class="scover"><span class="box" style="--th:${thick(g)}">${cover(g, 1000, 1)}<span class="edge"></span></span></div>
    <div class="sbody">
      <h2 id="sheettitle" tabindex="-1" autofocus>${g.title}</h2><p class="lang">${g.lt ? `<b>LT</b> Yra lietuviškas leidimas${g.alt ? ` „${g.alt}“` : ''}` : 'Leidimas užsienio kalba'}</p><p class="shook">${g.hook}</p>
      <dl class="big"><div><dt>Žaidėjai</dt><dd>${range(g.p)}</dd></div><div><dt>Trukmė</dt><dd>${dur(g.t)}</dd></div><div><dt>Amžius</dt><dd>${g.a}+</dd></div><div><dt>Išmoksi per</dt><dd>${g.learn} min.</dd></div></dl>
      <div class="sbuy"><b>${eur(g.price)}</b><button class="btn" type="button" data-add="${g.id}">Į krūvą</button><small>${g.price >= FREE ? 'Pristatysim nemokamai.' : 'Pristatymas nuo 2,49 €, krūvai nuo 50 € nemokamas.'} Grąžinti gali per 14 dienų.</small></div>
      <h3>Kaip žaidžiama</h3><ol class="how">${g.how.map(h => `<li>${h}</li>`).join('')}</ol>
      <div class="fit"><div><h3>Tiks, jei</h3><p>${g.yes}</p></div><div><h3>Netiks, jei</h3><p>${g.no}</p></div></div>
      <h3>Kas dėžėje</h3><ul class="inbox">${g.box.map(b => `<li>${b}</li>`).join('')}</ul>
      <h3>${why}</h3><div class="pair"><a href="#/z/${p.id}">${cover(p)}</a><div><a href="#/z/${p.id}"><b>${p.title}</b></a><p>${p.hook}</p></div><button class="add" type="button" data-add="${p.id}" aria-label="Įdėti į krūvą: ${p.title}">${eur(p.price)}, į krūvą</button></div>
      <p class="art">Sukūrė ${g.by}. Leidėjas: ${g.pub}.${g.photo ? '' : ' Viršelį nupiešėm patys, tikra dėžė atrodo kitaip.'}</p>
    </div></div>`;
  if (!s.open) s.showModal(); s.scrollTop = 0; document.title = `${g.title}. Krūva`;
}

/* ---------- krepšelis ---------- */
function setQty(id, n) { if (n > 0) cart[id] = Math.min(n, 9); else delete cart[id]; save('kruva', cart); cartUi() }
function cartUi() {
  const n = qty(), b = $('#cartbtn');
  $('.cartpile', b).innerHTML = Object.entries(cart).flatMap(([k, v]) => Array(v).fill(k)).slice(-5).map(k => `<i style="background:${by[k].c}"></i>`).join('') || '<i class="none"></i>';
  $('.cartsum', b).textContent = n ? eur(goods()) : '';
  b.setAttribute('aria-label', n ? `Tavo krūva, ${n} ${w(n, 'žaidimas', 'žaidimai', 'žaidimų')}, ${eur(goods())}` : 'Tavo krūva, tuščia');
  if ($('#drawer').open) drawer();
  if (!$('#checkout').hidden && $('#checkout form')) summary();
}
const shipLine = () => { const l = FREE - goods(); return `<div class="free"><i style="width:${Math.min(100, goods() / FREE * 100)}%"></i></div><p class="freetxt">${l <= 0 ? 'Pristatysim nemokamai.' : l < 5 ? `Iki nemokamo pristatymo trūksta ${eur(l)}. Būtų gaila.` : `Dar ${eur(l)}, ir pristatysim nemokamai.`}</p>` };
function rows() {
  return Object.entries(cart).map(([k, v]) => { const g = by[k]; return `<li style="--c:${g.c};--ink:${g.ink}" data-id="${k}"><a href="#/z/${k}" class="crop" style="background-image:url(img/covers/${k}-480.webp);background-position:50% ${g.pos === 'top' ? 88 : 18}%" tabindex="-1" aria-hidden="true"></a><span class="rt"><b>${g.title}</b><span>${eur(g.price * v)}</span></span><span class="step"><button type="button" data-dec="${k}" aria-label="Vienu mažiau: ${g.title}">−</button><b>${v}</b><button type="button" data-inc="${k}"${v >= 9 ? ' disabled' : ''} aria-label="Vienu daugiau: ${g.title}">+</button></span></li>` }).join('');
}
const sums = co => `<p class="sum"><span>Žaidimai</span><b>${eur(goods() + disc())}</b></p>${disc() ? `<p class="sum"><span>Krūvos nuolaida</span><b>−${eur(disc())}</b></p>${co ? '' : `<p class="sum"><span>Iš viso</span><b>${eur(goods())}</b></p>`}` : ''}`;
function drawer() {
  const n = qty(), d = $('#drawer');
  d.innerHTML = `<div class="din"><header><h2 id="drawertitle">Tavo krūva</h2><button class="close" type="button" data-close aria-label="Uždaryti krūvą">×</button></header>
  ${n ? `<p class="dsub">${n === 1 ? 'Vienas žaidimas. Krūvos pradžia.' : n < 4 ? 'Jau panašu į krūvą.' : n < 7 ? 'Rimta krūva.' : 'Čia jau ne krūva, čia kalnas.'}</p><ul class="rows">${rows()}</ul>
  <div class="dfoot">${shipLine()}${sums()}<a class="btn wide" href="#/uzsakymas">Užsakyti</a></div>`
      : `<div class="empty"><div class="ghost" aria-hidden="true"><i></i><i></i><i></i></div><p><b>Tavo krūva tuščia.</b><br>Nuo kažko reikia pradėti.</p><button class="btn" type="button" data-close data-go="#/visi">Rinktis žaidimą</button></div>`}</div>`;
}
function add(id, from) {
  setQty(id, (cart[id] || 0) + 1);
  toast(`„${by[id].title}“ jau tavo krūvoj.`, true); fly(id, from);
}
function fly(id, from) {
  const b = $('#cartbtn'), up = P3 && from?.closest('.pull') ? P3.screenRect(id) : null, o3 = $('#pile3').getBoundingClientRect(), src = up ? { src: `img/covers/${id}-480.webp`, getBoundingClientRect: () => new DOMRect(up.x + o3.x, up.y + o3.y, up.width, up.height) } : from?.closest('.card,.sin,.pulled,.pair,.bundle')?.querySelector('img');
  if (src && !calm.matches && !$('#sheet').open) {
    const a = src.getBoundingClientRect(), z = $('.cartpile', b).getBoundingClientRect(), i = document.createElement('div');
    i.className = 'fly'; i.style.cssText = `left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px;background:${by[id].c} url(${src.src}) center/cover`;
    document.body.append(i);
    i.animate([{ transform: 'none' }, { transform: `translate(${(z.left - a.left) * .6}px,${(z.top - a.top) - 40}px) scale(.35)`, offset: .6 }, { transform: `translate(${z.left - a.left}px,${z.top - a.top}px) scale(${z.width / a.width},${8 / a.height})` }], { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)' }).onfinish = () => { i.remove(); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump') };
  } else { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump') }
}
let tt; function toast(t, link) {
  const e = $('#toast'), host = $('#sheet').open ? $('#sheet') : document.body; host.append(e);
  e.innerHTML = `<span>${t}</span>${link ? '<button type="button" data-cart>Žiūrėti krūvą</button>' : ''}`; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 3500);
}

/* ---------- užsakymas ---------- */
let ship = 'box'; const typed = {};
function checkout() {
  const m = $('#checkout');
  if (!qty()) { m.innerHTML = `<div class="done"><h1>Tavo krūva tuščia.</h1><p>Nuo kažko reikia pradėti.</p><a class="btn" href="#/visi">Rinktis žaidimą</a></div>`; return }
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
      <label><input type="radio" name="pay" value="bank" checked><span>Per banką</span></label>
      <label><input type="radio" name="pay" value="cash"><span>Atsiimant</span></label></div>
      <p class="hint">Pasirink bet kurį. Vis tiek nieko nenuskaitysim.</p></fieldset>
    <button class="btn wide" type="submit"></button></form>
    <aside><h2>Tavo krūva</h2><ul class="rows"></ul><div class="sums"></div></aside></div>`;
  const fm = $('form', m); fm.ship.value = ship; addr(); summary();
  fm.onchange = e => { if (e.target.name === 'ship') { ship = e.target.value; addr(); summary() } };
  fm.onsubmit = e => { e.preventDefault(); if (valid(fm)) { const s = { nr: 'K' + Math.floor(1000 + Math.random() * 9000), c: Object.keys(cart) }; cart = {}; save('kruva', cart); cartUi(); done(s) } };
  fm.addEventListener('focusout', e => { if (e.target.value && e.target.closest('label')?.querySelector('em')) check(e.target) });
}
function addr() {
  const old = $('#addr [name=place]'); if (old) typed[old.dataset.k] = [old.value, $('#addr [name=zip]')?.value];
  $('#addr').innerHTML = ship === 'box' ? `<label>Miestas ir paštomatas<input name="place" placeholder="Pvz., Kaunas, prie „Akropolio“"><em></em></label>` : `<label>Gatvė, namas, miestas<input name="place" autocomplete="street-address"><em></em></label><label>Pašto kodas<input name="zip" inputmode="numeric" autocomplete="postal-code"><em></em></label>`;
  const p = $('#addr [name=place]'), v = typed[ship] || []; p.dataset.k = ship; p.value = v[0] || ''; if ($('#addr [name=zip]')) $('#addr [name=zip]').value = v[1] || '';
}
const RULE = { name: [v => v.trim().length > 3, 'Įrašyk vardą ir pavardę.'], email: [v => /^\S+@\S+\.\S{2,}$/.test(v), 'El. pašto adrese kažko trūksta. Pavyzdys: vardas@pastas.lt'], tel: [v => v.replace(/\D/g, '').length >= 8, 'Telefono numeris per trumpas. Pavyzdys: +370 600 00000'], place: [v => v.trim().length > 2, 'Įrašyk, kur vežti.'], zip: [v => /^(LT-?)?\d{5}$/i.test(v.trim()), 'Pašto kodą sudaro 5 skaitmenys.'] };
function check(i) { const r = RULE[i.name]; if (!r) return true; const ok = r[0](i.value); i.setAttribute('aria-invalid', !ok); i.closest('label').querySelector('em').textContent = ok ? '' : r[1]; return ok }
function valid(fm) { const bad = $$('input', fm).filter(i => !check(i)); bad[0]?.focus(); return !bad.length }
const shipCost = k => goods() >= FREE ? 0 : SHIP[k];
function summary() {
  const m = $('#checkout'); if (!qty()) return checkout();
  $('.rows', m).innerHTML = rows(); const s = shipCost(ship), t = goods() + s;
  $$('[data-ship]', m).forEach(e => e.textContent = shipCost(e.dataset.ship) ? eur(shipCost(e.dataset.ship)) : 'Nemokamai');
  $('.sums', m).innerHTML = `${shipLine()}${sums(1)}<p class="sum"><span>Pristatymas</span><b>${s ? eur(s) : 'Nemokamai'}</b></p><p class="sum tot"><span>Iš viso su PVM</span><b>${eur(t)}</b></p>`;
  $('form .btn', m).textContent = `Pateikti bandomąjį užsakymą, ${eur(t)}`;
}
function done(s) {
  $('#checkout').innerHTML = `<div class="done"><div class="parcel" aria-hidden="true">${s.c.slice(0, 7).map(k => `<i style="background:${by[k].c}"></i>`).join('')}</div><h1 tabindex="-1">Viskas, krūva surinkta.</h1><p>Bandomasis užsakymas Nr. ${s.nr} pateiktas. Pinigų nenuskaitėm ir nieko neišsiųsim, nes parduotuvė bandomoji. Bet skonis tavo geras.</p><a class="btn" href="#/visi">Rinkti naują krūvą</a></div>`;
  scrollTo(0, 0); $('#checkout h1').focus();
}

/* ---------- maršrutai ---------- */
const TITLE = document.title; let inApp = 0, booted = false;
function route() {
  const [, r, id] = location.hash.split('/'), s = $('#sheet'), d = $('#drawer'), was = s.open; if (d.open) d.close();
  const co = r === 'uzsakymas'; $('#home').hidden = co; $('#checkout').hidden = !co;
  if (r === 'z' && by[id]) { if (d.open) d.close(); sheet(id); return }
  if (s.open) { s.dataset.silent = 1; s.close() } document.title = TITLE;
  if (co) { if (d.open) d.close(); checkout(); scrollTo(0, 0); return }
  if (was) return; // iš žaidimo lango grįžtam ten, kur buvom
  if (!r) return booted && scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
  const t = { visi: '#zaidimai', kruvos: '#kruvos', pagalba: '#pagalba' }[r];
  if (t) { $(t).scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' }); $(t).focus({ preventScroll: true }) }
}
addEventListener('hashchange', () => { inApp++; $('#toast').classList.remove('on'); route() });
function closeSheet() { // Atgal grąžina ten, kur buvai
  if (inApp) history.back(); else { history.replaceState(null, '', '#/'); route() }
}
$('#sheet').addEventListener('cancel', e => { e.preventDefault(); closeSheet() });

document.addEventListener('click', e => {
  const t = e.target, a = k => t.closest(`[data-${k}]`), l = t.closest('a[href^="#/"]'), h = l?.getAttribute('href');
  if (l && !e.ctrlKey && !e.metaKey && !e.shiftKey) { // ta pati nuoroda veikia ir antrą kartą, o iš žaidimo į žaidimą istorija neauga
    if (h === (location.hash || '#/')) { e.preventDefault(); return route() }
    if (h.startsWith('#/z/') && $('#sheet').open) { e.preventDefault(); history.replaceState(null, '', h); return route() }
  }
  let b;
  if (t === $('#sheet')) return closeSheet();
  if (t === $('#drawer')) return $('#drawer').close();
  if (b = a('add')) return add(b.dataset.add, b);
  if (b = a('bundle')) { const x = BUNDLES.find(x => x.id === b.dataset.bundle); x.ids.forEach(i => cart[i] = Math.min(9, (cart[i] || 0) + 1)); save('kruva', cart); cartUi(); toast(`„${x.name}“ jau tavo krūvoj. 10 % pigiau.`, true); return fly(x.ids[0], b) }
  if (b = a('inc')) { const k = b.dataset.inc; setQty(k, cart[k] + 1); return $(`[data-inc="${k}"]`, $('#drawer').open ? $('#drawer') : document)?.focus() }
  if (b = a('dec')) { const k = b.dataset.dec; setQty(k, cart[k] - 1); const o = $('#drawer').open ? $('#drawer') : $('#checkout'); return ($(`[data-dec="${k}"]`, o) || $('[data-dec]', o) || $('.close, .btn', o))?.focus() }
  if (a('unpull')) { P3.deselect(); pulled(null); return $('#pile3').focus({ preventScroll: true }) }
  if (b = a('open')) { open3 = b.dataset.open; pile(match().list); return $(`[data-open="${open3}"]`).focus({ preventScroll: true }) }
  if (a('cart') || t.closest('#cartbtn')) { drawer(); if (!$('#drawer').open) { history.pushState({ cart: 1 }, ''); $('#drawer').showModal() } return }
  if (b = a('close')) { const d = b.closest('dialog'); if (d.id === 'sheet') return closeSheet(); if (b.dataset.go && b.dataset.go !== location.hash) { location.hash = b.dataset.go; return } d.close() }
});

// telefono „Atgal“ uždaro krepšelį, o ne parduotuvę
$('#drawer').addEventListener('close', () => { if (history.state?.cart) history.back() });
addEventListener('popstate', () => { const d = $('#drawer'); if (history.state?.cart) { if (!d.open) history.replaceState(null, '') } else if (d.open) d.close() });

controls(); render(); bundles(); cartUi(); route(); booted = true; start3d();
