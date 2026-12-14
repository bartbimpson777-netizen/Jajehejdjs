const {createServer} = require('node:http');
const {randomBytes,createHash} = require('node:crypto');
const callback = 'http://127.0.0.1:43853/callback';

class Spotify {
  #token;
  async api(path,body) {
    if (!this.#token) throw new Error('Войдите в Spotify');
    const r = await fetch('https://api.spotify.com/v1/' + path,{
      headers:{Authorization:'Bearer ' + this.#token,'Content-Type':'application/json'},
      ...(body ? {method:'PUT',body:JSON.stringify(body)} : {}),
    });
    if (r.status === 404) throw new Error('Включите Spotify на устройстве');
    if (!r.ok) throw new Error('Spotify (' + r.status + ') · проверьте вход и подписку');
    return r.status === 204 ? null : r.json();
  }
  async login(clientID, open) {
    if (!/^[a-z0-9]{32}$/i.test(clientID)) throw new Error('Проверьте Spotify Client ID');
    const state = randomBytes(20).toString('hex');
    const verifier = randomBytes(48).toString('base64url');
    const params = new URLSearchParams({
      response_type:'code',client_id:clientID,redirect_uri:callback,state,
      scope:'user-library-read user-modify-playback-state',code_challenge_method:'S256',
      code_challenge:createHash('sha256').update(verifier).digest('base64url'),
    });
    const code = await new Promise((resolve,reject) => {
      const server = createServer((req,res) => {
        const url = new URL(req.url,callback);
        if (url.pathname !== '/callback' || url.searchParams.get('state') !== state) return res.writeHead(400).end();
        const code = url.searchParams.get('code');
        res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}).end('Вернитесь в Echo Player');
        finish(code);
      });
      function finish(code) {
        clearTimeout(timer);
        server.close();
        if (code) resolve(code); else reject(new Error('Не удалось завершить вход в Spotify'));
      }
      const timer = setTimeout(() => finish(),120000);
      server.on('error',() => finish());
      server.listen(43853,'127.0.0.1',() => open('https://accounts.spotify.com/authorize?' + params).catch(() => finish()));
    });
    const response = await fetch('https://accounts.spotify.com/api/token',{method:'POST',body:new URLSearchParams({
      grant_type:'authorization_code',client_id:clientID,code_verifier:verifier,redirect_uri:callback,code,
    })});
    if (!response.ok) throw new Error('Проверьте Client ID и Redirect URI');
    this.#token = (await response.json()).access_token;
    const user = await this.api('me');
    const liked = await this.api('me/tracks?limit=50');
    return {name:user.display_name || 'Spotify',songs:liked.items.filter(i => i.track?.uri).map(({track:t}) =>
      ({uri:t.uri,title:t.name,artist:t.artists.map(a => a.name).join(', ')}))};
  }
  logout() { this.#token = null; }
  play(uri) {
    if (!/^spotify:track:[a-zA-Z0-9]+$/.test(uri)) throw new Error('Неизвестный трек');
    return this.api('me/player/play',{uris:[uri]});
  }
}
module.exports = Spotify;
