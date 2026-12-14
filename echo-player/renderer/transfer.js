'use strict';
function fields(line, sep) {
  const parts = [''];
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === sep) parts.push('');
    else parts[parts.length - 1] += char;
  }
  return parts.map(s => s.trim());
}

function parseSongs(input) {
  const rows = input.trim().split(/\r\n?|\n/);
  const sep = rows[0].includes('\t') ? '\t' : rows[0].includes(';') ? ';' : ',';
  const header = fields(rows[0].toLowerCase(), sep);
  const ti = header.findIndex(x => ['track name','title','name','track','track title','название'].includes(x));
  const ai = header.findIndex(x => x.includes('artist') || x === 'исполнитель');
  if (ti >= 0 && ai >= 0) {
    return rows.slice(1).map(row => fields(row, sep)).filter(r => r[ti] && r[ai]).map(r => [r[ai], r[ti]]);
  }
  const ext = rows.some(r => r.startsWith('#EXTINF:'));
  return rows.filter(r => !ext || r.startsWith('#EXTINF:')).flatMap(row => {
    const match = row.replace(/^#EXTINF:[^,]*,/, '').match(/^(.+?) [—–-] (.+)$/);
    return match ? [[match[1], match[2]]] : [];
  });
}

const normalizeSong = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
async function importTracks(input, ym, progress, signal) {
  let songs;
  if (input.startsWith('https://')) {
    const url = new URL(input);
    const match = url.pathname.match(/^\/users\/([\w.-]+)\/playlists\/(\d+)\/?$/);
    if (url.hostname === 'music.yandex.ru' && match) {
      const refs = await ym('playlistRefs', match[1], match[2]);
      const tracks = [];
      for (let n = 0; n < refs.length; n += 100) {
        signal.throwIfAborted();
        tracks.push(...await ym('tracksByIds', refs.slice(n, n + 100)));
        progress(tracks.length, refs.length);
      }
      return [tracks, refs.length];
    }
    const id = url.pathname.match(/\/playlist\/(\d+)\/?$/)?.[1];
    if (!['deezer.com', 'www.deezer.com'].includes(url.hostname) || !id) throw new Error('Нужна полная ссылка Deezer или Яндекса /users/…/playlists/…');
    songs = [];
    while (songs.length <= 500) {
      const page = await window.api.deezer(id, songs.length);
      if (!page.data?.length) break;
      songs.push(...page.data.map(t => [t.artist.name, t.title]));
      signal.throwIfAborted();
      if (!page.next) break;
    }
  } else songs = parseSongs(input);
  if (!songs.length || songs.length > 500) throw new Error('Нужно от 1 до 500 треков. Проверьте формат или доступность плейлиста.');
  const found = [];
  for (const [i, [artist, title]] of songs.entries()) {
    signal.throwIfAborted();
    progress(i + 1, songs.length);
    const { tracks } = await ym('search', artist + ' ' + title);
    const name = normalizeSong(artist.split(';')[0]);
    const track = tracks.find(t => name && normalizeSong(t.artist).includes(name) && normalizeSong(t.title) === normalizeSong(title));
    if (track) found.push(track);
    await new Promise(resolve => setTimeout(resolve, 180));
  }
  return [found, songs.length];
}

function parseLrc(text) {
  return text.split(/\r?\n/).flatMap(row => {
    const words = row.slice(row.lastIndexOf(']') + 1).trim() || '♪';
    return Array.from(row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g), m => ({ time: +m[1]*60 + +m[2], words }));
  }).sort((a,b) => a.time - b.time);
}
if (typeof module !== 'undefined') module.exports = { parseLrc, parseSongs, importTracks };
