'use strict';
/* Echo Player — рендерер. Без фреймворков: адаптивный интерфейс. */
const api = window.api;
const $ = (s, r = document) => r.querySelector(s);
const ic = (n) => `<svg class="ic"><use href="#i-${n}"/></svg>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
const errMsg = (e) => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const shuffleArr = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------------------------------------------------------------- состояние
const S = {
  user: null, liked: new Set(),
  queue: [], index: -1, mode: 'normal', wave: { station: 'user:onyourwave', batchId: null, p: null },
  shuffle: false, repeat: 'off',
  history: load('echo.history', []),
  local: [], stations: null,
  settings: Object.assign({ dynbg: true, quality: 'high', volume: 0.8, muted: false, scFallback: true }, load('echo.settings', {})),
  tab: 'media', section: 'player', prevSection: 'player', view: 'player', navTok: 0, searchTok: 0,
};
const P = { token: 0, hls: null, started: false, back: [], errors: 0, netRetry: 0, lastSec: -1, seekDrag: false };
const audio = $('#audio');
const cur = () => S.queue[S.index] || null;
// трек можно играть: доступен в Яндексе или включена замена через SoundCloud
const canPlay = (t) => t.available !== false || (t.source === 'ym' && S.settings.scFallback);
const isCur = (t) => { const c = cur(); return !!c && c.id === t.id; };

function saveSettings() { save('echo.settings', S.settings); }
function applySettings() {
  document.body.classList.toggle('nodyn', !S.settings.dynbg);
  audio.volume = S.settings.volume;
  audio.muted = !!S.settings.muted;
  paint($('#vol'), audio.muted ? 0 : S.settings.volume);
  $('#btnMute').innerHTML = ic(audio.muted || S.settings.volume === 0 ? 'mute' : 'volume');
}

let toastT;
function toast(m) {
  const el = $('#toast');
  el.textContent = m; el.style.display = 'block';
  clearTimeout(toastT); toastT = setTimeout(() => { el.style.display = 'none'; }, 3400);
}

// ---------------------------------------------------------------- слайдеры
function paint(el, f) {
  f = Math.min(1, Math.max(0, f || 0));
  el.firstElementChild.style.width = f * 100 + '%';
  el.lastElementChild.style.left = f * 100 + '%';
}
function slider(el, onInput, onCommit) {
  let drag = false;
  const frac = (e) => { const r = el.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
  el.addEventListener('pointerdown', (e) => { drag = true; el.setPointerCapture(e.pointerId); onInput(frac(e)); });
  el.addEventListener('pointermove', (e) => { if (drag) onInput(frac(e)); });
  const end = (e) => { if (!drag) return; drag = false; onCommit && onCommit(frac(e)); };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}

// ---------------------------------------------------------------- воспроизведение
let hlsPromise = null;
const loadHls = () => hlsPromise || (hlsPromise = new Promise((res) => {
  const s = document.createElement('script');
  s.src = '../node_modules/hls.js/dist/hls.min.js';
  s.onload = () => res(window.Hls); s.onerror = () => res(null);
  document.head.appendChild(s);
}));

async function setSource({ url, kind }) {
  if (P.hls) { P.hls.destroy(); P.hls = null; }
  if (kind === 'hls') {
    const Hls = await loadHls();
    if (Hls && Hls.isSupported()) {
      const h = new Hls({ enableWorker: false, maxBufferLength: 30, maxMaxBufferLength: 60 });
      P.netRetry = 0;
      h.on(Hls.Events.ERROR, (_, d) => {
        if (!d.fatal) return;
        if (d.type === Hls.ErrorTypes.MEDIA_ERROR) h.recoverMediaError();
        else if (d.type === Hls.ErrorTypes.NETWORK_ERROR && P.netRetry++ < 2) h.startLoad();
        else { toast('Ошибка потока, пропускаю трек'); next(true); }
      });
      h.attachMedia(audio);
      h.loadSource(url);
      P.hls = h;
      return;
    }
  }
  audio.src = url;
}

function finalize(ended) {
  const t = cur();
  if (!t || !P.started) return;
  P.started = false;
  const sec = Math.floor(audio.currentTime || 0);
  if (t.source === 'ym' && S.user && t._via !== 'sc') {
    if (sec >= 5) api.ym('playAudio', t, sec, t.duration).catch(() => {});
    if (S.mode === 'wave') api.ym('waveFeedback', S.wave.station, ended ? 'trackFinished' : 'skip', t.id, sec, S.wave.batchId).catch(() => {});
  }
}

// Яндекс -> при недоступности (или ошибке потока) ищем трек в SoundCloud
async function resolveYm(t) {
  t._via = null;
  let ymErr = null;
  if (t.available !== false) {
    try { return await api.ym('streamUrl', t.id, S.settings.quality); } catch (e) { ymErr = e; }
  } else ymErr = new Error('Трек недоступен в Яндекс Музыке');
  if (!S.settings.scFallback) throw ymErr;
  try {
    const r = await api.sc('findStream', { title: t.title, artist: t.artist, duration: t.duration });
    t._via = 'sc'; t._scMatch = r.match;
    toast('Играю через SoundCloud: ' + (r.match.artist || '') + ' — ' + r.match.title);
    return r;
  } catch (e) { throw new Error(errMsg(ymErr) + '; ' + errMsg(e)); }
}

async function playIndex(i) {
  const t = S.queue[i];
  if (!t) return;
  finalize(false);
  const token = ++P.token;
  S.index = i; P.started = false; P.lastSec = -1;
  renderTrack(t, token);
  renderStrip(); markCurrent();
  try {
    let src;
    if (t.source === 'local') src = { url: t.url, kind: 'file' };
    else if (t.source === 'jf') src = await api.jelly.stream(t);
    else src = await resolveYm(t);
    if (token !== P.token) return;
    if (t._via === 'sc') $('#badge').textContent = (S.mode === 'wave' ? 'Моя волна · ' : '') + 'SoundCloud (замена)';
    await setSource(src);
    if (token !== P.token) return;
    await audio.play();
  } catch (e) {
    if (token !== P.token || (e && e.name === 'AbortError')) return;
    toast('Не удалось воспроизвести: ' + errMsg(e));
    if (++P.errors < 4) setTimeout(() => { if (token === P.token) next(true); }, 800);
  }
}

function setQueue(tracks, start = 0) {
  finalize(false);
  S.mode = 'normal'; S.queue = tracks.slice(); P.back = [];
  updateModeButtons();
  playIndex(start);
}

function enqueue(t) {
  if (!S.queue.length) { setQueue([t], 0); return; }
  S.queue.splice(S.index + 1, 0, t);
  renderStrip();
  toast('Следующим в очереди: ' + t.title);
}

async function next(auto) {
  if (!S.queue.length) return;
  if (auto && S.repeat === 'one') { P.started = false; audio.currentTime = 0; audio.play(); return; }
  let i;
  if (S.shuffle && S.mode !== 'wave' && S.queue.length > 1) {
    do { i = Math.floor(Math.random() * S.queue.length); } while (i === S.index);
  } else {
    i = S.index + 1;
    if (i >= S.queue.length) {
      if (S.mode === 'wave') {
        await ensureWaveBuffer(true);
        if (S.index + 1 >= S.queue.length) return;
        i = S.index + 1;
      } else if (S.repeat === 'all' || !auto) i = 0;
      else { audio.pause(); return; }
    }
  }
  P.back.push(S.index);
  playIndex(i);
}

function prev() {
  if (!S.queue.length) return;
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  if (P.back.length) { playIndex(P.back.pop()); return; }
  if (S.index > 0) playIndex(S.index - 1);
  else if (S.repeat === 'all') playIndex(S.queue.length - 1);
  else audio.currentTime = 0;
}

function togglePlay() {
  if (!cur()) { startDefault(); return; }
  if (audio.paused) audio.play().catch(() => {}); else audio.pause();
}
function seekBy(d) { if (isFinite(audio.duration)) audio.currentTime = Math.min(audio.duration, Math.max(0, audio.currentTime + d)); }
function setVolume(v) {
  v = Math.min(1, Math.max(0, v));
  S.settings.volume = v; S.settings.muted = false; applySettings(); saveSettings();
}
function toggleMute() { S.settings.muted = !S.settings.muted; applySettings(); saveSettings(); }
function toggleShuffle() {
  if (S.mode === 'wave') { toast('В «Моей волне» перемешивание не нужно'); return; }
  S.shuffle = !S.shuffle; updateModeButtons();
}
function toggleRepeat() { S.repeat = { off: 'all', all: 'one', one: 'off' }[S.repeat]; updateModeButtons(); }
function updateModeButtons() {
  $('#btnShuffle').classList.toggle('on', S.shuffle && S.mode !== 'wave');
  $('#btnRepeat').classList.toggle('on', S.repeat !== 'off');
  $('#btnRepeat').innerHTML = ic(S.repeat === 'one' ? 'repeat-one' : 'repeat');
}

// ---- Моя волна
async function startWave(station = 'user:onyourwave') {
  if (!S.user && !(await doLogin())) return;
  try {
    toast('Запускаю волну…');
    const r = await api.ym('waveStart', station);
    if (!r.tracks.length) { toast('Волна пока пуста'); return; }
    finalize(false);
    S.mode = 'wave'; S.wave = { station, batchId: r.batchId, p: null };
    S.queue = r.tracks; P.back = []; S.shuffle = false;
    updateModeButtons();
    S.tab = 'media'; renderTabs(); go('wave');
    playIndex(0);
  } catch (e) { toast(errMsg(e)); }
}

function ensureWaveBuffer(force) {
  if (S.mode !== 'wave') return Promise.resolve();
  if (S.wave.p) return S.wave.p;
  if (!force && S.queue.length - S.index > 2) return Promise.resolve();
  S.wave.p = (async () => {
    try {
      const last = S.queue[S.queue.length - 1];
      const r = await api.ym('waveTracks', S.wave.station, last.id);
      S.wave.batchId = r.batchId;
      const have = new Set(S.queue.map((q) => q.id));
      S.queue.push(...r.tracks.filter((t) => !have.has(t.id)));
      if (S.index > 30) { // не копим историю волны в памяти
        const drop = S.index - 10;
        S.queue.splice(0, drop); S.index -= drop;
        P.back = P.back.map((x) => x - drop).filter((x) => x >= 0);
      }
      renderStrip();
    } catch (e) { /* повторим при следующем треке */ }
    S.wave.p = null;
  })();
  return S.wave.p;
}

function startDefault() {
  if (S.user) startWave();
  else { S.tab = 'library'; renderTabs(); go('local'); toast('Добавьте музыку или войдите в Яндекс'); }
}

// события audio
audio.addEventListener('playing', () => {
  P.errors = 0;
  $('#btnPlay').innerHTML = ic('pause');
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
  if (!P.started) {
    P.started = true;
    const t = cur();
    if (t) {
      addHistory(t);
      if (S.mode === 'wave' && t.source === 'ym' && t._via !== 'sc') api.ym('waveFeedback', S.wave.station, 'trackStarted', t.id, 0, S.wave.batchId).catch(() => {});
      ensureWaveBuffer(false);
    }
  }
});
audio.addEventListener('pause', () => {
  $('#btnPlay').innerHTML = ic('play');
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
});
audio.addEventListener('ended', () => { finalize(true); next(true); });
audio.addEventListener('loadedmetadata', () => { $('#tDur').textContent = fmt(dur()); updatePosition(); });
audio.addEventListener('seeked', updatePosition);
audio.addEventListener('timeupdate', () => {
  if (P.seekDrag) return;
  const sec = Math.floor(audio.currentTime);
  if (sec === P.lastSec) return; // обновляем раз в секунду — экономим CPU
  P.lastSec = sec;
  const d = dur();
  $('#tCur').textContent = fmt(audio.currentTime);
  paint($('#seek'), d ? audio.currentTime / d : 0);
});
function dur() { const t = cur(); return isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (t ? t.duration : 0); }
function updatePosition() {
  try { if (isFinite(audio.duration)) navigator.mediaSession.setPositionState({ duration: audio.duration, position: audio.currentTime, playbackRate: 1 }); } catch { /* ignore */ }
}

// ---------------------------------------------------------------- отрисовка трека
const thumbHtml = (t) => { const u = t.thumb || t.cover; return u ? `<img loading="lazy" decoding="async" src="${esc(u)}" alt="">` : `<div class="ph">${ic('music')}</div>`; };

function renderTrack(t, token) {
  $('#tArtist').textContent = t.title;
  $('#tTitle').textContent = t.artist || t.album || '';
  syncTransport();
  if (lyricsOpen) loadLyrics();
  $('#badge').textContent = S.mode === 'wave' ? 'Моя волна' : (t.source === 'ym' ? 'Яндекс Музыка' : t.source === 'jf' ? 'Jellyfin' : 'Локальный файл');
  $('#tCur').textContent = '0:00'; $('#tDur').textContent = fmt(t.duration);
  paint($('#seek'), 0);
  $('#btnLike').style.visibility = t.source === 'ym' ? 'visible' : 'hidden';
  updateLikeBtn();
  document.title = `${t.artist ? t.artist + ' — ' : ''}${t.title}`;
  setCover(t, token);
}

async function setCover(t, token) {
  const img = $('#cover');
  let data = null;
  if (t.cover) data = await api.imgData(t.cover);
  if (token !== P.token) return;
  if (data) img.src = data; else if (t.cover) img.src = t.cover; else img.removeAttribute('src');
  setBg(data);
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title, artist: t.artist, album: t.album, artwork: data ? [{ src: data, sizes: '400x400' }] : [],
    });
  }
}

// динамический фон: 24x24 пикселя обложки -> два акцентных цвета
function setBg(data) {
  const root = document.documentElement.style;
  if (!data || !S.settings.dynbg) { root.removeProperty('--c1'); root.removeProperty('--c2'); return; }
  const im = new Image();
  im.onload = () => {
    const c = document.createElement('canvas'); c.width = c.height = 24;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data;
    let wr = 0, wg = 0, wb = 0, w = 0, ar = 0, ag = 0, ab = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const s = mx ? (mx - mn) / mx : 0, wt = s * s * (mx / 255) + 0.03;
      wr += r * wt; wg += g * wt; wb += b * wt; w += wt; ar += r; ag += g; ab += b;
    }
    const n = d.length / 4;
    const scale = (rgb, target) => { const m = Math.max(...rgb, 1); const k = target / m; return rgb.map((v) => Math.min(255, Math.round(v * k))); };
    const c1 = scale([wr / w, wg / w, wb / w], 150);
    const c2 = scale([ar / n, ag / n, ab / n], 95);
    root.setProperty('--c1', c1.join(','));
    root.setProperty('--c2', c2.join(','));
  };
  im.src = data;
}

function renderStrip() {
  const el = $('#strip');
  const start = Math.max(0, S.index);
  const items = S.queue.slice(start, start + 4);
  let h = '';
  items.forEach((t, k) => {
    const i = start + k;
    h += `<button class="scard${i === S.index ? ' cur' : ''}" data-i="${i}">${thumbHtml(t)}<div class="t"><b>${esc(t.title)}</b><span>${esc(t.artist)}</span></div></button>`;
  });
  h += `<button class="scard add" id="addCard"><div class="ph">${ic('plus')}</div><span>Добавить</span></button>`;
  el.innerHTML = h;
}

function addHistory(t) {
  S.history = [t, ...S.history.filter((h) => h.id !== t.id)].slice(0, 150);
  clearTimeout(addHistory.t);
  addHistory.t = setTimeout(() => save('echo.history', S.history), 2000);
}

// ---------------------------------------------------------------- лайки
function updateLikeBtn() {
  const t = cur(); const on = !!t && t.source === 'ym' && S.liked.has(t.id);
  const b = $('#btnLike');
  b.classList.toggle('on', on);
  b.innerHTML = ic(on ? 'heart-fill' : 'heart');
  $('#waveLike').innerHTML = b.innerHTML;
}
async function toggleLike(t, btn) {
  if (!S.user && !(await doLogin())) return;
  const on = !S.liked.has(t.id);
  if (on) S.liked.add(t.id); else S.liked.delete(t.id);
  updateLikeBtn();
  if (btn) { btn.classList.toggle('on', on); btn.innerHTML = ic(on ? 'heart-fill' : 'heart'); }
  try { await api.ym('like', t.id, on); }
  catch (e) {
    if (on) S.liked.delete(t.id); else S.liked.add(t.id);
    updateLikeBtn(); toast('Не удалось изменить: ' + errMsg(e));
  }
}
async function loadLiked() {
  try { S.liked = new Set((await api.ym('likedRefs')).map((r) => r.split(':')[0])); updateLikeBtn(); } catch { /* ignore */ }
}

// ---------------------------------------------------------------- аккаунт
function setUser(u) {
  S.user = u && u.loggedIn ? u : null;
  const a = $('#avatar');
  a.innerHTML = S.user ? esc((S.user.name || S.user.login || '?').trim().charAt(0).toUpperCase()) : ic('user');
  syncTransport();
  a.title = S.user ? S.user.name || S.user.login : 'Войти через Яндекс';
}
async function doLogin() {
  toast('Открываю окно входа Яндекса…');
  try {
    const r = await api.auth.login();
    if (r.loggedIn) { setUser(r); toast('Вы вошли как ' + (r.name || r.login)); loadLiked(); return true; }
    if (!r.cancelled) toast('Не удалось войти' + (r.error ? ': ' + r.error : ''));
  } catch (e) { toast(errMsg(e)); }
  return false;
}
async function doLogout() {
  await api.auth.logout(); setUser(null); S.liked = new Set(); S.stations = null; updateLikeBtn();
  toast('Вы вышли из аккаунта');
  if (['favorites', 'playlists', 'settings', 'wave'].includes(S.section)) go(S.section);
}

// ---------------------------------------------------------------- навигация
const NAVS = {
  media: [['player', 'music', 'Плеер'], ['wave', 'wave', 'Моя волна'], ['queue', 'queue', 'Очередь'], ['history', 'history', 'История'], ['favorites', 'heart', 'Избранное'], ['settings', 'gear', 'Настройки']],
  library: [['sources','plus','Источники и импорт'], ['playlists', 'grid', 'Плейлисты'], ['local', 'folder', 'Локальные файлы'], ['favorites', 'heart', 'Избранное'], ['history', 'history', 'История']],
};
const VIEWS = ['player', 'list', 'grid', 'wave', 'search', 'settings', 'sources'];
function showView(v) { VIEWS.forEach((n) => { $('#v-' + n).hidden = n !== v; }); S.view = v; syncTransport(); }
function renderTabs() { document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === S.tab)); }
function renderNav() {
  $('#nav').innerHTML = NAVS[S.tab].map(([id, icon, title]) =>
    `<button class="glass nbtn${S.section === id ? ' active' : ''}" data-go="${id}" title="${title}">${ic(icon)}</button>`).join('');
}
function go(name) {
  if (S.section && S.section !== 'search') S.prevSection = S.section;
  S.section = name; S.navTok++;
  renderNav();
  ({ sources: openSources, player: () => showView('player'), wave: openWave, queue: () => openQueue(), history: openHistory, favorites: openFavorites, settings: openSettings, playlists: openPlaylists, local: openLocal }[name])();
}
function setTab(tab) { S.tab = tab; renderTabs(); go(tab === 'media' ? 'wave' : 'sources'); }

// ---------------------------------------------------------------- списки
const rowsEl = $('#rows');
const L = { items: [], provider: null, done: true, rendered: 0, opts: {}, busy: false };

const rowsHTML = (items, o, from = 0, to = items.length) => {
  let h = '';
  for (let i = from; i < to; i++) {
    const t = items[i];
    const isC = o.queueView ? i === S.index : isCur(t);
    const liked = t.source === 'ym' && S.liked.has(t.id);
    h += `<div class="row${isC ? ' cur' : ''}${!canPlay(t) ? ' na' : ''}" data-i="${i}"><div class="n">${i + 1}</div>${thumbHtml(t)}`
      + `<div class="tt"><b>${esc(t.title)}</b><span>${esc(t.artist)}${t.available === false && canPlay(t) ? ' · через SoundCloud' : ''}</span></div><div class="al">${esc(t.album)}</div>`
      + `<div class="du">${t.duration ? fmt(t.duration) : ''}</div><div class="ra">`
      + (t.source === 'ym' ? `<button data-act="like" class="${liked ? 'on' : ''}" title="Нравится">${ic(liked ? 'heart-fill' : 'heart')}</button>` : '')
      + (!o.queueView ? `<button data-act="queue" title="Играть следующим">${ic('plus')}</button>` : '')
      + ((o.queueView || o.localView) ? `<button data-act="remove" title="Убрать">${ic('x')}</button>` : '')
      + '</div></div>';
  }
  return h;
};

function renderMore() {
  const end = Math.min(L.items.length, L.rendered + 60);
  if (end > L.rendered) { rowsEl.insertAdjacentHTML('beforeend', rowsHTML(L.items, L.opts, L.rendered, end)); L.rendered = end; }
}
async function fetchMore() {
  try {
    const r = await L.provider.next();
    if (!r || !r.length) { L.done = true; return; }
    L.items.push(...r);
    if (L.provider.finished) L.done = true;
  } catch (e) { L.done = true; toast(errMsg(e)); }
}
async function fillList() {
  if (L.busy) return;
  L.busy = true;
  try {
    for (;;) {
      renderMore();
      if ($('#sentinel').getBoundingClientRect().top > window.innerHeight + 300) break;
      if (L.rendered < L.items.length) continue;
      if (L.done) break;
      await fetchMore();
    }
    if (!L.items.length && L.done && !rowsEl.children.length) rowsEl.innerHTML = `<div class="empty">${L.opts.empty || 'Здесь пока пусто'}</div>`;
  } finally { L.busy = false; }
}
$('#v-list').addEventListener('scroll', () => { if (S.view === 'list' && L.rendered < L.items.length + (L.done ? 0 : 1)) fillList(); }, { passive: true });

function openList(o) {
  showView('list');
  L.opts = o;
  L.items = o.queueView ? S.queue : (o.tracks || []).slice();
  L.provider = o.provider || null; L.done = !L.provider; L.rendered = 0;
  $('#lTitle').textContent = o.title;
  $('#lSub').textContent = o.sub || '';
  $('#lActions').innerHTML = (o.actions || []).map((a, i) => `<button class="glass pill${a.primary ? ' active' : ''}" data-ai="${i}">${a.icon ? ic(a.icon) : ''}${esc(a.label)}</button>`).join('');
  rowsEl.innerHTML = '';
  $('#v-list').scrollTop = 0;
  if (o.loading) { rowsEl.innerHTML = '<div class="empty">Загрузка…</div>'; L.done = true; L.items = []; return Promise.resolve(); }
  return fillList();
}
$('#lActions').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ai]'); if (!b) return;
  const a = (L.opts.actions || [])[+b.dataset.ai]; if (a) a.fn();
});

function markCurrent() {
  if (S.view !== 'list') return;
  const q = !!L.opts.queueView;
  for (const row of rowsEl.children) {
    const i = +row.dataset.i; if (Number.isNaN(i)) continue;
    row.classList.toggle('cur', q ? i === S.index : !!L.items[i] && isCur(L.items[i]));
  }
}

function bindRows(el, getCtx) {
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-login]')) { doLogin().then((ok) => ok && go(S.section)); return; }
    const row = e.target.closest('.row'); if (!row) return;
    const { items, opts } = getCtx();
    const i = +row.dataset.i, t = items[i]; if (!t) return;
    const btn = e.target.closest('button[data-act]');
    if (!btn) { if (opts.queueView) { playIndex(i); return; } const ok = items.filter(canPlay); setQueue(ok, Math.max(0, ok.indexOf(t))); return; }
    const act = btn.dataset.act;
    if (act === 'like') toggleLike(t, btn);
    else if (act === 'queue') enqueue(t);
    else if (act === 'remove') {
      if (opts.queueView) {
        if (i === S.index) { toast('Нельзя убрать играющий трек'); return; }
        S.queue.splice(i, 1); if (i < S.index) S.index--;
        const st = $('#v-list').scrollTop, n = L.rendered;
        openQueue(n).then(() => { $('#v-list').scrollTop = st; });
        renderStrip();
      } else if (opts.localView) {
        api.local.remove(t.id).then((lib) => { S.local = lib; openLocal(); });
      }
    }
  });
}
bindRows(rowsEl, () => ({ items: L.items, opts: L.opts }));

function chunkProvider(refs, size = 100) {
  let pos = 0;
  return {
    async next() { if (pos >= refs.length) return null; const c = refs.slice(pos, pos + size); pos += size; return api.ym('tracksByIds', c); },
    get finished() { return pos >= refs.length; },
  };
}
async function playAll(shuffle) {
  if (!L.done) toast('Загружаю список…');
  while (!L.done) await fetchMore();
  let tr = L.items.filter(canPlay);
  if (!tr.length) { toast('Нет треков для воспроизведения'); return; }
  if (shuffle) tr = shuffleArr(tr);
  setQueue(tr, 0);
}
const playActions = () => [
  { label: 'Слушать', icon: 'play', primary: true, fn: () => playAll(false) },
  { label: 'Вперемешку', icon: 'shuffle', fn: () => playAll(true) },
];
const needLogin = (title, what) => openList({
  title, tracks: [], empty: `${what}<br><button class="glass pill active" data-login>${'Войти через Яндекс'}</button>`,
});

// ---- разделы
function openQueue(keep = 0) {
  return openList({
    queueView: true, title: 'Очередь', sub: `${S.queue.length} треков`, empty: 'Очередь пуста. Запустите «Мою волну» или откройте плейлист.',
    actions: S.queue.length > 1 ? [{ label: 'Очистить', icon: 'x', fn: () => { const c = cur(); S.queue = c ? [c] : []; S.index = c ? 0 : -1; P.back = []; renderStrip(); openQueue(); } }] : [],
  }).then(() => {
    while ((L.rendered <= S.index + 10 || L.rendered < keep) && L.rendered < L.items.length) renderMore();
    if (!keep && S.index > 0) { const r = rowsEl.children[S.index]; if (r) r.scrollIntoView({ block: 'center' }); }
  });
}
function openHistory() {
  openList({
    title: 'История', sub: 'Последние прослушанные треки', tracks: S.history, empty: 'История пока пуста',
    actions: S.history.length ? [
      { label: 'Слушать', icon: 'play', primary: true, fn: () => playAll(false) },
      { label: 'Очистить', icon: 'x', fn: () => { S.history = []; save('echo.history', []); openHistory(); } },
    ] : [],
  });
}
async function openFavorites() {
  if (!S.user) return needLogin('Избранное', 'Войдите в аккаунт Яндекса, чтобы увидеть любимые треки.');
  const tok = S.navTok;
  openList({ title: 'Избранное', loading: true });
  try {
    const refs = await api.ym('likedRefs');
    if (tok !== S.navTok) return;
    S.liked = new Set(refs.map((r) => r.split(':')[0])); updateLikeBtn();
    openList({ title: 'Избранное', sub: `${refs.length} треков`, provider: chunkProvider(refs), actions: playActions(), empty: 'Вы пока ничего не лайкнули' });
  } catch (e) { if (tok === S.navTok) openList({ title: 'Избранное', tracks: [], empty: esc(errMsg(e)) }); }
}
function openLocal() {
  openList({
    localView: true, title: 'Локальные файлы', sub: `${S.local.length} треков · MP3, FLAC, WAV, OGG, OPUS, M4A, AAC`, tracks: S.local,
    empty: 'Здесь пока пусто. Добавьте файлы или целую папку с музыкой.',
    actions: [
      ...(S.local.length ? playActions() : []),
      { label: 'Файлы', icon: 'plus', fn: () => addLocal('files').then(() => openLocal()) },
      { label: 'Папка', icon: 'folder', fn: () => addLocal('folder').then(() => openLocal()) },
    ],
  });
}
async function addLocal(kind) {
  const before = new Set(S.local.map((t) => t.id));
  try {
    toast('Читаю теги…');
    const r = await (kind === 'folder' ? api.local.addFolder() : api.local.addFiles());
    S.local = r.tracks;
    if (r.added) toast(`Добавлено треков: ${r.added}`);
    return S.local.filter((t) => !before.has(t.id));
  } catch (e) { toast(errMsg(e)); return []; }
}

// ---- сетки (плейлисты, найденные исполнители и т.д.)
const cardHTML = (c) => `<button class="card${c.round ? ' round' : ''}" ${c.attrs}>${c.img ? `<img class="img" loading="lazy" decoding="async" src="${esc(c.img)}" alt="">` : `<div class="img">${ic(c.icon || 'music')}</div>`}<b>${esc(c.title)}</b><span>${esc(c.sub || '')}</span></button>`;
async function openPlaylists() {
  showView('grid');
  $('#gTitle').textContent = 'Плейлисты'; $('#gSub').textContent = '';
  const g = $('#grid');
  if (!S.user) { g.innerHTML = '<div class="empty">Войдите в аккаунт Яндекса, чтобы увидеть плейлисты.<br><button class="glass pill active" data-login>Войти через Яндекс</button></div>'; return; }
  g.innerHTML = '<div class="empty">Загрузка…</div>';
  const tok = S.navTok;
  try {
    const pls = await api.ym('playlists');
    if (tok !== S.navTok) return;
    $('#gSub').textContent = `${pls.length + 1} шт.`;
    g.innerHTML = cardHTML({ icon: 'heart-fill', title: 'Мне нравится', sub: 'Любимые треки', attrs: 'data-fav="1"' })
      + pls.map((p) => cardHTML({ img: p.cover, icon: 'music', title: p.title, sub: `${p.count} треков`, attrs: `data-pl="${esc(p.uid)}:${esc(p.kind)}" data-name="${esc(p.title)}"` })).join('');
  } catch (e) { g.innerHTML = `<div class="empty">${esc(errMsg(e))}</div>`; }
}
$('#grid').addEventListener('click', (e) => {
  if (e.target.closest('[data-login]')) { doLogin().then((ok) => ok && go('playlists')); return; }
  const c = e.target.closest('.card'); if (!c) return;
  if (c.dataset.fav) { S.tab = 'library'; go('favorites'); return; }
  if (c.dataset.pl) { const [uid, kind] = c.dataset.pl.split(':'); openPlaylist(uid, kind, c.dataset.name); }
});
async function openPlaylist(uid, kind, title) {
  openList({ title, loading: true });
  try {
    const refs = await api.ym('playlistRefs', uid, kind);
    openList({ title, sub: `${refs.length} треков`, provider: chunkProvider(refs), actions: playActions(), empty: 'В плейлисте нет треков' });
  } catch (e) { openList({ title, tracks: [], empty: esc(errMsg(e)) }); }
}

// ---- Моя волна
const TYPE_RU = { activity: 'Занятие', mood: 'Настроение', genre: 'Жанр', epoch: 'Эпоха', local: 'Местное', personal: 'Для вас', author: 'Исполнители' };
async function openWave() {
  showView('wave');
  $('#recent').innerHTML = S.history.length ? '<h4>Недавно слушали</h4><div class="recent-grid">' +
    S.history.slice(0, 6).map((t,i) => `<button data-recent="${i}">${thumbHtml(t)}<b>${esc(t.artist || t.title)}</b><span>${esc(t.title)}</span></button>`).join('') + '</div>' : '';
  const box = $('#stations');
  if (!S.user) { box.innerHTML = '<div class="empty">Подключите Яндекс для персональной волны или выберите другой источник.</div>'; return; }
  if (!S.stations) {
    box.innerHTML = '<div class="empty">Загрузка станций…</div>';
    try { S.stations = await api.ym('stations'); } catch { S.stations = []; }
  }
  const groups = {};
  S.stations.filter((s) => s.id !== 'user:onyourwave').forEach((s) => { (groups[s.type] ||= []).push(s); });
  box.innerHTML = Object.entries(groups).map(([type, list]) =>
    `<div class="section-title">${esc(TYPE_RU[type] || type)}</div><div class="chips">${list.map((s) => `<button class="chip" data-st="${esc(s.id)}">${esc(s.name)}</button>`).join('')}</div>`).join('');
}
$('#waveGo').onclick = () => S.mode === 'wave' && cur() ? togglePlay() : startWave();
$('#wavePrev').onclick = prev;
$('#waveNext').onclick = () => next(false);
$('#waveLike').onclick = () => $('#btnLike').click();
$('#waveTrack').onclick = () => cur() ? go('player') : S.user ? startWave() : doLogin();
$('#recent').onclick = e => {
  const b = e.target.closest('[data-recent]');
  if (b) setQueue(S.history, +b.dataset.recent);
};
$('#stations').addEventListener('click', (e) => { const c = e.target.closest('[data-st]'); if (c) startWave(c.dataset.st); });

// ---- поиск
const sr = { ym: [], local: [] };
const srEl = $('#results');
const srCtx = { ym: { items: sr.ym, opts: {} }, local: { items: sr.local, opts: {} } };
function openSearch() {
  if (S.section !== 'search') S.prevSection = S.section || 'player';
  S.section = 'search'; S.navTok++; renderNav(); showView('search');
  const q = $('#q'); q.focus(); q.select();
}
function closeSearch() { go(S.prevSection && S.prevSection !== 'search' ? S.prevSection : 'player'); }
let searchT;
$('#q').addEventListener('input', (e) => { clearTimeout(searchT); searchT = setTimeout(() => doSearch(e.target.value), 350); });
async function doSearch(text) {
  const my = ++S.searchTok;
  text = text.trim();
  if (!text) { srEl.innerHTML = ''; return; }
  const lc = text.toLowerCase();
  sr.local = S.local.filter((t) => (t.title + ' ' + t.artist + ' ' + t.album).toLowerCase().includes(lc)).slice(0, 50);
  let res = null;
  if (S.user) {
    srEl.innerHTML = '<div class="empty">Поиск…</div>';
    try { res = await api.ym('search', text); } catch (e) { toast(errMsg(e)); }
  }
  if (my !== S.searchTok) return;
  sr.ym = res ? res.tracks : [];
  srCtx.ym.items = sr.ym; srCtx.local.items = sr.local;
  let h = '';
  if (res && res.artists.length) h += `<div class="section-title">Исполнители</div><div class="hscroll">${res.artists.slice(0, 12).map((a) => cardHTML({ img: a.cover, icon: 'user', round: true, title: a.name, attrs: `data-artist="${esc(a.id)}" data-name="${esc(a.name)}"` })).join('')}</div>`;
  if (res && res.albums.length) h += `<div class="section-title">Альбомы</div><div class="hscroll">${res.albums.slice(0, 12).map((a) => cardHTML({ img: a.cover, title: a.title, sub: `${a.artist}${a.year ? ' · ' + a.year : ''}`, attrs: `data-album="${esc(a.id)}" data-name="${esc(a.title)}" data-sub="${esc(a.artist)}"` })).join('')}</div>`;
  if (res && res.playlists.length) h += `<div class="section-title">Плейлисты</div><div class="hscroll">${res.playlists.slice(0, 12).map((p) => cardHTML({ img: p.cover, title: p.title, sub: `${p.count} треков`, attrs: `data-pl="${esc(p.uid)}:${esc(p.kind)}" data-name="${esc(p.title)}"` })).join('')}</div>`;
  if (sr.ym.length) h += `<div class="section-title">Треки</div><div class="rows" id="sr-ym">${rowsHTML(sr.ym, {})}</div>`;
  if (sr.local.length) h += `<div class="section-title">Локальные файлы</div><div class="rows" id="sr-local">${rowsHTML(sr.local, {})}</div>`;
  if (!S.user) h += '<div class="empty">Войдите в Яндекс, чтобы искать по каталогу Яндекс Музыки.<br><button class="glass pill active" data-login>Войти через Яндекс</button></div>';
  else if (!h) h = '<div class="empty">Ничего не найдено</div>';
  srEl.innerHTML = h;
  const a = $('#sr-ym'), b = $('#sr-local');
  if (a) a.addEventListener('click', rowsClickProxy('ym'));
  if (b) b.addEventListener('click', rowsClickProxy('local'));
}
// строки поиска используют тот же обработчик, что и обычные списки
function rowsClickProxy(k) { const h = rowsHandler(() => srCtx[k]); return h; }
function rowsHandler(getCtx) {
  return (e) => {
    const row = e.target.closest('.row'); if (!row) return;
    const { items } = getCtx();
    const i = +row.dataset.i, t = items[i]; if (!t) return;
    const btn = e.target.closest('button[data-act]');
    if (!btn) { const ok = items.filter(canPlay); setQueue(ok, Math.max(0, ok.indexOf(t))); return; }
    if (btn.dataset.act === 'like') toggleLike(t, btn); else if (btn.dataset.act === 'queue') enqueue(t);
  };
}
srEl.addEventListener('click', async (e) => {
  if (e.target.closest('[data-login]')) { if (await doLogin()) doSearch($('#q').value); return; }
  const c = e.target.closest('.card'); if (!c) return;
  const d = c.dataset;
  try {
    if (d.artist) { openList({ title: d.name, loading: true }); const tr = await api.ym('artistTracks', d.artist); openList({ title: d.name, sub: 'Популярные треки', tracks: tr, actions: playActions() }); }
    else if (d.album) { openList({ title: d.name, loading: true }); const tr = await api.ym('albumTracks', d.album); openList({ title: d.name, sub: d.sub, tracks: tr, actions: playActions() }); }
    else if (d.pl) { const [uid, kind] = d.pl.split(':'); openPlaylist(uid, kind, d.name); }
  } catch (err) { toast(errMsg(err)); }
});

// ---- настройки
const KEYS = [
  ['Пробел', 'Пауза / играть'], ['← / →', 'Перемотка ±5 с (Shift: ±15 с)'], ['Ctrl + ← / →', 'Предыдущий / следующий трек'],
  ['N / P', 'Следующий / предыдущий'], ['↑ / ↓', 'Громкость (в списках — выбор строки)'], ['Enter', 'Играть выбранное'], ['M', 'Без звука'],
  ['S / R', 'Перемешать / повтор'], ['L', 'Нравится'], ['1 – 6', 'Разделы'], ['Ctrl + F  или  /', 'Поиск'], ['Esc', 'Назад'], ['F11', 'Полный экран'],
  ['Медиаклавиши', 'Работают и при свёрнутом окне'],
];
function openSettings() {
  showView('settings');
  const sw = (k, title, small) => `<div class="set-row"><div>${title}<small>${small}</small></div><button class="switch${S.settings[k] ? ' on' : ''}" data-toggle="${k}"></button></div>`;
  const pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean);
  $('#v-settings').innerHTML = `
    <h3 style="margin-bottom:1.6rem">Настройки</h3>
    <div class="set-group"><h4>Аккаунт</h4>
      <div class="set-row"><div>${S.user ? esc(S.user.name || S.user.login) : 'Не выполнен вход'}<small>${S.user ? esc(S.user.login || '') + (S.user.plus ? ' · Яндекс Плюс' : '') : 'Войдите, чтобы слушать Яндекс Музыку'}</small></div>
      <button class="glass pill" data-do="${S.user ? 'logout' : 'login'}">${S.user ? 'Выйти' : 'Войти через Яндекс'}</button></div></div>
    <div class="set-group"><h4>Звук</h4>
      <div class="set-row"><div>Качество потока<small>Для Яндекс Музыки</small></div>
      <div class="seg"><button data-q="high" class="${S.settings.quality === 'high' ? 'on' : ''}">Высокое</button><button data-q="low" class="${S.settings.quality === 'low' ? 'on' : ''}">Экономное</button></div></div></div>
    <div class="set-group"><h4>Внешний вид и ресурсы</h4>
      ${sw('dynbg', 'Динамический фон по обложке', 'Цвета берутся из обложки; без анимации')}
      ${sw('scFallback', 'Недоступные в Яндексе треки — через SoundCloud', 'Трек ищется по названию и исполнителю; играют только полные версии')}
      </div>
    <div class="set-group"><h4>SoundCloud</h4>
      <div class="set-row"><div>client_id SoundCloud<small id="scState">${S.sc && S.sc.manual ? 'Задан вручную' : 'Не задан — попробую получить автоматически (неофициально)'}</small></div>
      <div class="actions"><input id="scId" class="search-input glass" style="width:17rem;padding:.6rem 1rem;font-size:1rem" placeholder="client_id" value="" autocomplete="off" spellcheck="false"><button class="glass pill" data-do="scsave">Сохранить</button></div></div></div>
    <div class="set-group"><h4>Локальная музыка</h4>
      <div class="set-row"><div>${S.local.length} треков в библиотеке<small>MP3, FLAC, WAV, OGG, OPUS, M4A, AAC</small></div>
      <div class="actions"><button class="glass pill" data-do="files">Файлы</button><button class="glass pill" data-do="folder">Папка</button></div></div></div>
    <div class="set-group"><h4>Геймпад</h4>
      <div class="set-row"><div>${pads.length ? 'Подключён: ' + esc(pads[0].id.slice(0, 40)) : 'Не обнаружен'}<small>A — пауза · B — назад · X — перемешать · Y — лайк · LB/RB — трек · крестовина — громкость и перемотка · Select — очередь · Start — Моя волна</small></div></div></div>
    <div class="set-group"><h4>Горячие клавиши</h4><div class="keys">${KEYS.map(([k, d]) => `<kbd>${k}</kbd><span>${d}</span>`).join('')}</div></div>`;
}
$('#v-settings').addEventListener('click', async (e) => {
  const t = e.target.closest('button'); if (!t) return;
  const st = $('#v-settings').scrollTop;
  if (t.dataset.toggle) { S.settings[t.dataset.toggle] = !S.settings[t.dataset.toggle]; saveSettings(); applySettings(); if (t.dataset.toggle === 'dynbg') { const c = cur(); if (c) setCover(c, P.token); } }
  else if (t.dataset.q) { S.settings.quality = t.dataset.q; saveSettings(); }
  else if (t.dataset.do === 'login') await doLogin();
  else if (t.dataset.do === 'logout') await doLogout();
  else if (t.dataset.do === 'scsave') { try { S.sc = await api.sc('setClientId', $('#scId').value); toast(S.sc.manual ? 'client_id сохранён' : 'client_id сброшен'); } catch (err) { toast(errMsg(err)); } }
  else if (t.dataset.do === 'files') await addLocal('files');
  else if (t.dataset.do === 'folder') await addLocal('folder');
  openSettings(); $('#v-settings').scrollTop = st;
});

// ---------------------------------------------------------------- события интерфейса
$('#btnPlay').addEventListener('click', togglePlay);
$('#btnNext').addEventListener('click', () => next(false));
$('#btnPrev').addEventListener('click', prev);
$('#btnShuffle').addEventListener('click', toggleShuffle);
$('#btnRepeat').addEventListener('click', toggleRepeat);
$('#btnMute').addEventListener('click', toggleMute);
$('#btnLike').addEventListener('click', () => { const t = cur(); if (t && t.source === 'ym') toggleLike(t); });
$('#btnSearch').addEventListener('click', () => (S.section === 'search' ? closeSearch() : openSearch()));
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
$('#nav').addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
$('#strip').addEventListener('click', async (e) => {
  if (e.target.closest('#addCard')) {
    const fresh = await addLocal('files');
    if (!fresh.length) return;
    if (!cur()) setQueue(fresh, 0); else { S.queue.push(...fresh); renderStrip(); }
    return;
  }
  const c = e.target.closest('[data-i]'); if (c) playIndex(+c.dataset.i);
});
slider($('#seek'),
  (f) => { P.seekDrag = true; paint($('#seek'), f); $('#tCur').textContent = fmt(f * dur()); },
  (f) => { P.seekDrag = false; if (dur()) audio.currentTime = f * dur(); });
slider($('#vol'), (f) => setVolume(f));

// меню аккаунта
const menu = $('#menu');
$('#avatar').addEventListener('click', (e) => {
  e.stopPropagation();
  if (!S.user) { doLogin(); return; }
  menu.innerHTML = `<div class="nm">${esc(S.user.name || S.user.login)}</div><div class="lg">${esc(S.user.login || '')}</div><button id="mLogout">Выйти из аккаунта</button>`;
  menu.hidden = !menu.hidden;
});
menu.addEventListener('click', (e) => { if (e.target.id === 'mLogout') { menu.hidden = true; doLogout(); } });
document.addEventListener('click', () => { menu.hidden = true; });

// ---------------------------------------------------------------- горячие клавиши
let selIdx = -1;
function moveSel(d) {
  const rows = [...rowsEl.children].filter((r) => r.classList.contains('row'));
  if (!rows.length) return false;
  rows[selIdx] && rows[selIdx].classList.remove('sel');
  selIdx = Math.min(rows.length - 1, Math.max(0, selIdx + d));
  rows[selIdx].classList.add('sel');
  rows[selIdx].scrollIntoView({ block: 'nearest' });
  if (selIdx >= rows.length - 5) fillList();
  return true;
}
function activateSel() {
  const r = rowsEl.querySelector('.row.sel'); if (r) r.click();
}
const SECTION_KEYS = { 1: 'player', 2: 'wave', 3: 'queue', 4: 'history', 5: 'favorites', 6: 'settings' };

document.addEventListener('keydown', (e) => {
  const typing = ['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName);
  if (e.key === 'Escape') {
    if (!menu.hidden) { menu.hidden = true; return; }
    if (S.section === 'search') closeSearch(); else if (S.view !== 'player') { S.tab = 'media'; renderTabs(); go('player'); }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); openSearch(); return; }
  if (e.key === 'F11') { e.preventDefault(); api.toggleFullscreen(); return; }
  if (typing) return;
  const k = e.key.toLowerCase();
  if (k === '/') { e.preventDefault(); openSearch(); return; }
  if (e.code === 'Space') { e.preventDefault(); if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur(); togglePlay(); return; }
  if (e.key === 'ArrowRight') { e.preventDefault(); if (e.ctrlKey) next(false); else seekBy(e.shiftKey ? 15 : 5); return; }
  if (e.key === 'ArrowLeft') { e.preventDefault(); if (e.ctrlKey) prev(); else seekBy(e.shiftKey ? -15 : -5); return; }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    const d = e.key === 'ArrowUp' ? -1 : 1;
    if (S.view === 'list' && moveSel(d)) return;
    setVolume(S.settings.volume - d * 0.05); return;
  }
  if (e.key === 'Enter') { activateSel(); return; }
  if (k === 'n') next(false); else if (k === 'p') prev();
  else if (k === 'm') toggleMute(); else if (k === 's') toggleShuffle(); else if (k === 'r') toggleRepeat();
  else if (k === 'l') { const t = cur(); if (t && t.source === 'ym') toggleLike(t); }
  else if (SECTION_KEYS[k]) { S.tab = 'media'; renderTabs(); go(SECTION_KEYS[k]); }
});

// ---------------------------------------------------------------- геймпад (опрос только пока он подключён)
let padTimer = null; let padPrev = []; let padHeld = [];
function pollPad() {
  const pad = [...navigator.getGamepads()].find(Boolean);
  if (!pad) return;
  pad.buttons.forEach((b, i) => {
    const down = b.pressed, was = !!padPrev[i];
    padHeld[i] = down ? (padHeld[i] || 0) + 1 : 0;
    const edge = down && !was;
    const repeat = down && padHeld[i] > 5 && padHeld[i] % 2 === 0;
    if (edge) padPress(i);
    else if (repeat && i >= 12 && i <= 15) padPress(i);
    padPrev[i] = down;
  });
}
function padPress(i) {
  const list = S.view === 'list';
  switch (i) {
    case 0: if (list && rowsEl.querySelector('.row.sel')) activateSel(); else togglePlay(); break; // A
    case 1: S.tab = 'media'; renderTabs(); go('player'); break;                                   // B
    case 2: toggleShuffle(); break;                                                               // X
    case 3: { const t = cur(); if (t && t.source === 'ym') toggleLike(t); break; }                // Y
    case 4: prev(); break;                                                                        // LB
    case 5: next(false); break;                                                                   // RB
    case 6: setVolume(S.settings.volume - 0.05); break;                                           // LT
    case 7: setVolume(S.settings.volume + 0.05); break;                                           // RT
    case 8: S.tab = 'media'; renderTabs(); go('queue'); break;                                    // Select
    case 9: startWave(); break;                                                                   // Start
    case 10: toggleMute(); break;                                                                 // L-stick
    case 12: if (!(list && moveSel(-1))) setVolume(S.settings.volume + 0.05); break;              // вверх
    case 13: if (!(list && moveSel(1))) setVolume(S.settings.volume - 0.05); break;               // вниз
    case 14: seekBy(-10); break;                                                                  // влево
    case 15: seekBy(10); break;                                                                   // вправо
    default: break;
  }
}
window.addEventListener('gamepadconnected', (e) => {
  toast('Геймпад подключён: ' + e.gamepad.id.slice(0, 36));
  if (!padTimer) padTimer = setInterval(pollPad, 90);
});
window.addEventListener('gamepaddisconnected', () => {
  if (![...navigator.getGamepads()].some(Boolean)) { clearInterval(padTimer); padTimer = null; padPrev = []; padHeld = []; }
});

// ---------------------------------------------------------------- системные медиа-клавиши
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  const h = (a, f) => { try { ms.setActionHandler(a, f); } catch { /* не поддерживается */ } };
  h('play', () => audio.play()); h('pause', () => audio.pause());
  h('previoustrack', prev); h('nexttrack', () => next(false));
  h('seekbackward', () => seekBy(-10)); h('seekforward', () => seekBy(10));
  h('seekto', (d) => { audio.currentTime = d.seekTime; });
}

// Общие кнопки волны и мини-плеера
function syncTransport() {
  const t = cur(), wave = !!t && S.mode === 'wave', playing = !audio.paused;
  document.body.classList.toggle('playing', playing);
  document.body.classList.toggle('home', S.view === 'wave');
  $('#wavePrev').disabled = $('#waveNext').disabled = !wave;
  $('#waveGo').innerHTML = ic(wave && playing ? 'pause' : 'play');
  $('#waveTrack').textContent = t ? [t.title, t.artist].filter(Boolean).join(' — ') : S.user ? 'Слушать персональную волну' : 'Войти в Яндекс Музыку';
  $('#waveLike').hidden = t?.source !== 'ym';
  $('#mini').hidden = !t || ['wave','player'].includes(S.view);
  $('#miniPlay').innerHTML = ic(playing ? 'pause' : 'play');
  if (t) $('#miniTrack').innerHTML = thumbHtml(t) + '<span>' + esc(t.title) + ' · ' + esc(t.artist) + '</span>';
}
for (const event of ['playing','pause','ended']) audio.addEventListener(event, syncTransport);
$('#miniTrack').onclick = () => { S.tab = 'media'; renderTabs(); go('player'); };
$('#miniPlay').onclick = togglePlay;
$('#miniPrev').onclick = prev;
$('#miniNext').onclick = () => next(false);
let sleepTimeout;
$('#sleep').onchange = e => {
  clearTimeout(sleepTimeout);
  const minutes = Number(e.target.value);
  if (minutes) sleepTimeout = setTimeout(() => {
    audio.pause();
    $('#sleep').value = '0';
  }, minutes * 60000);
  toast(minutes ? 'Пауза через ' + minutes + ' мин' : 'Таймер выключен');
};

let lyricsOpen = false, lyrics = [], activeLine = -1, lyricJob;
function lyricPosition() {
  if (!lyricsOpen || !lyrics.length || S.view !== 'player') return;
  const index = lyrics.findLastIndex(line => line.time <= audio.currentTime);
  if (index === activeLine) return;
  const box = $('#lyrics');
  box.children[activeLine]?.classList.remove('active');
  activeLine = index;
  const line = box.children[index];
  if (!line) return;
  line.classList.add('active');
  box.scrollTo({ top: line.offsetTop - (box.clientHeight - line.offsetHeight) / 2,
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
async function loadLyrics() {
  const t = cur(), box = $('#lyrics');
  lyricJob?.abort();
  const job = lyricJob = new AbortController();
  lyrics = []; activeLine = -1;
  box.textContent = t ? 'Ищу текст в LRCLIB…' : 'Выберите трек';
  box.scrollTop = 0;
  if (!t) return;
  const params = new URLSearchParams({ track_name: t.title, artist_name: t.artist || '', album_name: t.album || '', duration: Math.round(t.duration || 0) });
  try {
    const r = await fetch('https://lrclib.net/api/get?' + params, { signal: AbortSignal.any([job.signal, AbortSignal.timeout(12000)]) });
    if (r.status === 404) { if (!job.signal.aborted) box.textContent = 'Для этого трека нет текста'; return; }
    if (!r.ok) throw Error();
    const json = await r.json();
    if (job.signal.aborted) return;
    lyrics = parseLrc(json.syncedLyrics || '');
    if (!lyrics.length) { box.textContent = json.plainLyrics || 'Для этого трека нет текста'; return; }
    box.innerHTML = lyrics.map((l,i) => `<button data-line="${i}">${esc(l.words)}</button>`).join('');
    lyricPosition();
  } catch { if (!job.signal.aborted) box.textContent = 'Не удалось загрузить текст'; }
}
$('#lyrics').onclick = e => {
  if (e.target.dataset.line && isFinite(audio.duration)) audio.currentTime = lyrics[+e.target.dataset.line].time;
};
$('#lyricsToggle').onclick = () => {
  lyricsOpen = !lyricsOpen;
  $('#v-player').classList.toggle('reading', lyricsOpen);
  $('#lyrics').hidden = !lyricsOpen;
  $('#lyricsToggle').textContent = lyricsOpen ? 'Скрыть текст' : 'Текст';
  if (lyricsOpen) loadLyrics(); else lyricJob?.abort();
};
audio.addEventListener('timeupdate', () => {
  $('.wave-status').style.setProperty('--progress', (dur() ? 100 * audio.currentTime / dur() : 0) + '%');
  lyricPosition();
});

// Источники и перенос
const mixes = load('echo.mixes', []);
let importJob;
function renderMixes() {
  $('#mixes').innerHTML = mixes.map((mix,i) => `<div class="mix glass"><button data-open="${i}">${thumbHtml(mix.tracks[0])}<span>${esc(mix.title)} · ${mix.tracks.length}</span></button><button data-delete="${i}" title="Удалить подборку">${ic('x')}</button></div>`).join('');
}
function openSources() {
  showView('sources');
  $('#ymLogin').textContent = S.user ? 'Выйти · ' + S.user.name : 'Войти через Яндекс';
  renderMixes();
}
$('#connect').onclick = () => setTab('library');
$('#myFiles').onclick = () => go('local');
$('#ymLogin').onclick = async () => {
  if (S.user) await doLogout(); else await doLogin();
  if (S.view === 'sources') openSources();
};
$('#server').value = load('echo.server','');
$('#serverLogin').onsubmit = async e => {
  e.preventDefault();
  const button = $('#serverLogin button');
  button.disabled = true;
  try {
    await api.jelly.login($('#server').value, $('#login').value, $('#password').value);
    save('echo.server', $('#server').value);
    $('#serverLogin').hidden = true;
    $('#serverSearch').hidden = false;
  } catch (error) { toast(errMsg(error)); }
  finally { $('#password').value = ''; button.disabled = false; }
};
$('#serverSearch').onsubmit = async e => {
  e.preventDefault();
  const nav = S.navTok;
  try {
    const tracks = await api.jelly.songs($('#serverQuery').value);
    if (nav === S.navTok) openList({ title:'Jellyfin', tracks, actions: playActions() });
  } catch (error) { toast(errMsg(error)); }
};
$('#disconnect').onclick = () => {
  if (cur()?.source === 'jf') { audio.pause(); audio.removeAttribute('src'); audio.load(); }
  api.jelly.logout();
  $('#serverLogin').hidden = false;
  $('#serverSearch').hidden = true;
};
$('#mixFile').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 2000000) return toast('Файл больше 2 МБ');
  $('#mixInput').value = await file.text();
  $('#mixName').value ||= file.name.replace(/\.[^.]+$/, '');
};
$('#cancel').onclick = () => importJob?.abort();
$('#importer').onsubmit = async e => {
  e.preventDefault();
  if (importJob || (!S.user && !(await doLogin()))) return;
  const progress = $('#progress');
  const job = importJob = new AbortController();
  const title = $('#mixName').value.trim() || 'Подборка ' + (mixes.length+1);
  $('#transfer').disabled = true;
  $('#cancel').hidden = false;
  progress.textContent = 'Читаю плейлист…';
  try {
    const [tracks, total] = await importTracks($('#mixInput').value.trim(), api.ym,
      (i,n) => { progress.textContent = 'Ищу треки · ' + i + ' из ' + n; }, job.signal);
    job.signal.throwIfAborted();
    if (!tracks.length) throw new Error('Совпадений нет');
    const mix = {title, tracks};
    localStorage.setItem('echo.mixes', JSON.stringify([mix, ...mixes]));
    mixes.unshift(mix);
    progress.textContent = 'Перенесено ' + tracks.length + ' из ' + total;
    $('#importer').reset();
    renderMixes();
  } catch (error) { progress.textContent = job.signal.aborted ? 'Отменено' : errMsg(error); }
  finally { importJob = null; $('#transfer').disabled = false; $('#cancel').hidden = true; }
};
$('#mixes').onclick = e => {
  const button = e.target.closest('button');
  if (!button) return;
  const {open, delete: remove} = button.dataset;
  if (open != null) openList({...mixes[open], actions: playActions()});
  else if (remove != null && confirm('Удалить подборку из Echo?')) {
    mixes.splice(+remove, 1); save('echo.mixes', mixes); renderMixes();
  }
};

// ---------------------------------------------------------------- старт
(async function init() {
  const plat = { win32: 'win', darwin: 'darwin', linux: 'linux' }[api.platform] || 'linux';
  document.body.classList.add('plat-' + plat);
  applySettings(); updateModeButtons(); renderTabs(); renderStrip();
  go('wave');
  try { S.sc = await api.sc('status'); } catch { S.sc = null; }
  try { S.local = await api.local.list(); } catch { S.local = []; }
  try { const st = await api.auth.status(); setUser(st); if (st.loggedIn) { loadLiked(); if (S.view === 'wave') openWave(); } } catch { setUser(null); }
})();
