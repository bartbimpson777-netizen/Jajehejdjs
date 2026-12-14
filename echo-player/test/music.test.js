const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSongs, parseLrc, importTracks } = require('../renderer/transfer');
const Jellyfin = require('../src/jellyfin');

test('CSV, TSV, M3U and pasted text preserve track order', () => {
  assert.deepEqual(parseSongs('Track Name,Artist Name(s)\r\n"Hello, World",Echo'), [['Echo', 'Hello, World']]);
  assert.deepEqual(parseSongs('Name\tArtist\nRiver\tEcho'), [['Echo', 'River']]);
  assert.deepEqual(parseSongs('#EXTM3U\n#EXTINF:100,Echo - River\nMusic - 01.mp3'), [['Echo', 'River']]);
  assert.deepEqual(parseSongs('А — Б\nВ – Г'), [['А','Б'],['В','Г']]);
});

test('LRC timestamps are sorted and repeated lines can be selected', () => {
  assert.deepEqual(parseLrc('[ar:Echo]\n[00:01.50][00:00]River'), [
    {time:0, words:'River'}, {time:1.5, words:'River'},
  ]);
});

test('Yandex URL is resolved through the API in batches', async () => {
  const ids = Array.from({length:102}, (_, i) => String(i));
  const calls = [];
  const ym = async (name, ...args) => {
    calls.push([name,...args]);
    return name === 'playlistRefs' ? ids : args[0];
  };
  const result = await importTracks('https://music.yandex.ru/users/test/playlists/5?lang=ru', ym, () => {}, new AbortController().signal);
  assert.deepEqual(result, [ids, 102]);
  assert.deepEqual(calls[0], ['playlistRefs','test','5']);
  assert.equal(calls.length, 3);
});

test('skip unrelated results and respect cancellation', async () => {
  const tracks = [{artist:'Echo',title:'River'}];
  const ym = async () => ({tracks});
  const job = new AbortController();
  const run = () => importTracks('Echo - River\nDifferent - River', ym, () => {}, job.signal);
  assert.deepEqual(await run(), [tracks,2]);
  job.abort();
  await assert.rejects(run(), {name:'AbortError'});
});

test('Jellyfin handles subpaths and keeps session data out of saved tracks', async () => {
  assert.throws(() => new Jellyfin('http://example.org'));
  const server = new Jellyfin('https://example.org/music/');
  server.request = async path => path.startsWith('Users/') ? {User:{Id:'123'},AccessToken:'fixture-token'} :
    {Items:[{Id:'xyz',Name:'River',Artists:['Echo'],RunTimeTicks:10000000}]};
  await server.login('user','fixture');
  const [track] = await server.songs('Echo');
  assert.equal(track.duration,1);
  assert.equal(JSON.stringify(track).includes('fixture-token'),false);
  assert.equal(new URL(server.stream(track).url).pathname,'/music/Audio/xyz/stream.mp3');
  assert.throws(() => new Jellyfin('https://other.example.org').stream(track));
});
