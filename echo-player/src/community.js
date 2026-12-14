const { randomUUID } = require('node:crypto');

function check(condition, message = 'Некорректный профиль Echo') {
  if (!condition) throw new Error(message);
}
function account(login) {
  check(typeof login === 'string' && /^[a-z0-9-]{1,39}$/i.test(login), 'Введите логин GitHub');
  return login.toLowerCase();
}
function stream(id) {
  const match = /^gh:([a-z0-9-]{1,39}):([0-9a-f-]{36}\.(?:mp3|m4a))$/i.exec(id);
  check(match, 'Неподдерживаемый трек');
  return 'https://raw.githubusercontent.com/' + match[1] + '/echo-music/HEAD/tracks/' + match[2];
}
function publicSong(t) {
  if (!/^\d{1,20}$/.test(t.id)) stream(t.id);
  check(typeof t.id === 'string' && typeof t.title === 'string' && typeof t.artist === 'string');
  return {id:t.id,title:t.title.slice(0,500),artist:t.artist.slice(0,500)};
}
function validate(input, login) {
  function field(s, max) {
    check(typeof s === 'string' && s.length <= max);
    return s;
  }
  function image(s) {
    check(!s || /^[a-zA-Z0-9+/]+=*$/.test(s));
    return field(s, 600000);
  }
  function song(t, mine) {
    if (mine) check(t.id.startsWith('gh:' + login + ':'));
    if (mine || !/^\d{1,20}$/.test(t.id)) stream(t.id);
    return {id:field(t.id,128),title:field(t.title,500),artist:field(t.artist,500)};
  }
  check(/^#[a-f0-9]{6}$/i.test(input.color));
  check(Array.isArray(input.songs) && input.songs.length <= 500);
  const profile = {
    name:field(input.name,60), bio:field(input.bio,500), status:field(input.status,80),
    avatar:image(input.avatar), banner:image(input.banner), color:input.color,
    ...(['line','dots','halo'].includes(input.frame) ? {frame:input.frame} : {}),
    ...(['stars','orbit'].includes(input.effect) ? {effect:input.effect} : {}),
    artist:input.artist === true, songs:input.songs.map(t => song(t,true)),
    favorite:input.favorite ? song(input.favorite,false) : null,
  };
  check(Buffer.byteLength(JSON.stringify(profile)) <= 900000, 'Профиль слишком большой');
  return profile;
}

class Community {
  #session;
  #busy = false;
  constructor(request = fetch) { this.request = request; }
  async api(path, key, body, optional = false) {
    const r = await this.request('https://api.github.com/' + path, {
      redirect:'error', signal:AbortSignal.timeout(90000),
      headers:{'User-Agent':'EchoPlayer', 'Content-Type':'application/json', ...(key ? {Authorization:'Bearer '+key} : {})},
      ...(body ? {method:'PUT',body:JSON.stringify(body)} : {}),
    });
    if (optional && r.status === 404) return null;
    check(r.ok, [409,422].includes(r.status) ? 'Конфликт версий. Загрузите актуальный профиль перед публикацией.' :
      'GitHub (' + r.status + ') · Проверьте права на публичный репозиторий echo-music');
    return r.json();
  }
  async read(login, key) {
    const owner = account(login);
    const path = 'repos/' + owner + '/echo-music';
    const repo = await this.api(path,key);
    check(repo.private === false && repo.full_name.toLowerCase() === owner + '/echo-music', 'Нужен открытый репозиторий echo-music');
    const file = await this.api(path + '/contents/profile.json',key,null,true);
    if (!file) return {owner,profile:null};
    check(file.sha && file.content && file.size <= 900000);
    return {owner,sha:file.sha,profile:validate(JSON.parse(Buffer.from(file.content,'base64').toString()),owner)};
  }
  async login(key) {
    check(!this.#busy && typeof key === 'string' && key);
    const {login} = await this.api('user',key);
    const {owner,profile,sha} = await this.read(login,key);
    this.#session = {owner,key,sha};
    return {owner,profile};
  }
  logout() { this.#session = null; }
  #writes = Promise.resolve();
  async activity(login) {
    check(this.#session, 'Войдите в GitHub');
    const owner = account(login);
    const file = await this.api('repos/'+owner+'/echo-music/contents/activity.json',this.#session.key,null,true);
    if (!file) return {state:{until:0,reactions:[]}};
    check(file.size < 80000 && file.sha, 'Неверный формат статуса');
    const state = JSON.parse(Buffer.from(file.content,'base64').toString());
    check(Array.isArray(state.reactions) && Number.isFinite(state.until));
    if (state.track) state.track = publicSong(state.track);
    state.reactions = state.reactions.slice(0,20).map(r => {
      check(['❤️','🔥','👏','🎧'].includes(r.emoji) && Number.isFinite(r.sent));
      return {to:account(r.to),track:publicSong(r.track),emoji:r.emoji,sent:r.sent};
    });
    return {state,sha:file.sha};
  }
  update(track,reaction = null) {
    const session = this.#session;
    const work = async () => {
      check(session && session === this.#session,'Войдите в GitHub');
      const {state,sha} = await this.activity(session.owner);
      const now = Date.now()/1000;
      if (reaction) {
        const {to,emoji} = reaction;
        check(['❤️','🔥','👏','🎧'].includes(emoji));
        const song = publicSong(reaction.track);
        state.reactions = state.reactions.filter(r => r.to !== to || r.track.id !== song.id).slice(0,19);
        state.reactions.unshift({to:account(to),track:song,emoji,sent:now});
      } else {
        state.track = track ? publicSong(track) : null;
        state.until = track ? now+180 : 0;
      }
      check(session === this.#session,'Вы вышли из аккаунта');
      const content = Buffer.from(JSON.stringify(state)).toString('base64');
      await this.api('repos/'+session.owner+'/echo-music/contents/activity.json',session.key,{message:'Update Echo activity',content,sha});
    };
    this.#writes = this.#writes.catch(() => {}).then(work);
    return this.#writes;
  }
  async publish(input,audio) {
    const session = this.#session;
    check(session && !this.#busy, 'Войдите в GitHub');
    const {key,owner,sha} = session;
    const profile = validate(input,owner);
    const put = (file,data,revision) => this.api('repos/' + owner + '/echo-music/contents/' + file,key,{
      message:'Publish Echo ' + file,content:data.toString('base64'),sha:revision,
    });
    this.#busy = true;
    try {
      let file;
      if (audio) {
        check(profile.artist && ['mp3','m4a'].includes(audio.ext) && audio.bytes instanceof Uint8Array &&
          audio.bytes.length > 0 && audio.bytes.length <= 15000000 && audio.title.trim(), 'Выберите MP3 или M4A до 15 МБ');
        file = randomUUID() + '.' + audio.ext;
        profile.songs.unshift({id:'gh:' + owner + ':' + file,title:audio.title,artist:profile.name});
      }
      const bytes = Buffer.from(JSON.stringify(validate(profile,owner)));
      if (file) await put('tracks/' + file,Buffer.from(audio.bytes));
      if (session !== this.#session) throw new Error('Вы вышли из аккаунта');
      const result = await put('profile.json',bytes,sha);
      session.sha = result.content.sha;
      return profile;
    } finally { this.#busy = false; }
  }
}
module.exports = { Community,validate,stream };
