const { randomUUID } = require('node:crypto');

class Jellyfin {
  constructor(address) {
    const url = new URL(address);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      throw new Error('Укажите HTTPS-адрес сервера');
    }
    this.base = url.href.replace(/\/$/, '');
    this.device = randomUUID();
  }

  async request(path, data) {
    let auth = `MediaBrowser Client="Echo Player", Device="Desktop", DeviceId="${this.device}", Version="0.2"`;
    if (this.token) auth += `, Token="${this.token}"`;
    const r = await fetch(this.base + '/' + path, {
      method: data ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { Authorization: auth, 'Content-Type': 'application/json' },
      body: data && JSON.stringify(data),
    });
    if (!r.ok) throw new Error('Jellyfin · Проверьте адрес сервера и данные входа (' + r.status + ')');
    return r.status === 204 ? null : r.json();
  }

  async login(Username, Pw) {
    const result = await this.request('Users/AuthenticateByName', { Username, Pw });
    if (!result.AccessToken || !result.User?.Id) throw new Error('Не удалось войти в Jellyfin');
    this.user = result.User.Id;
    this.token = result.AccessToken;
  }

  async songs(searchTerm) {
    const params = new URLSearchParams({ userId: this.user, recursive: true, includeItemTypes: 'Audio', sortBy: 'SortName', limit: 200 });
    if (searchTerm) params.set('searchTerm', searchTerm);
    const { Items } = await this.request('Items?' + params);
    return Items.map(t => ({
      source: 'jf', id: 'jf:' + t.Id, title: t.Name, artist: (t.Artists || []).join(', '), album: t.Album || '',
      duration: (t.RunTimeTicks || 0) / 1e7, cover: this.base + '/Items/' + encodeURIComponent(t.AlbumId || t.Id) + '/Images/Primary?maxWidth=600',
    }));
  }

  stream(track) {
    if (!track.cover?.startsWith(this.base + '/Items/') || !/^jf:[\w-]+$/.test(track.id)) throw new Error('Подключите исходный сервер Jellyfin');
    const params = new URLSearchParams({ api_key: this.token, deviceId: this.device, audioCodec: 'mp3', audioBitRate: 320000 });
    return { url: this.base + '/Audio/' + track.id.slice(3) + '/stream.mp3?' + params, kind: 'mp3' };
  }
}
module.exports = Jellyfin;
