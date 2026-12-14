'use strict';
(() => {
  const dialog = $('#drawer'), sheet = $('#sheet'), notice = $('#notice');
  function show(title,html,back = true) {
    menu.hidden = true;
    $('#sheetTitle').textContent = title;
    $('#return').hidden = !back;
    sheet.innerHTML = html;
    notice.textContent = '';
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  $('#closeSheet').onclick = () => dialog.close();
  dialog.onclose = () => { sheet.replaceChildren(); };
  const action = (id, text) => '<button class="option" id="'+id+'">'+esc(text)+'<span>›</span></button>';
  const primary = (id,text) => '<button class="primary" id="'+id+'">'+esc(text)+'</button>';
  const jpg = encoded => 'data:image/jpeg;base64,' + encoded;
  const defaultProfile = {name:'Слушатель',bio:'',status:'',color:'#B897FF',avatar:'',banner:'',artist:false,songs:[],favorite:null};
  let profile = load('echo.profile',structuredClone(defaultProfile)), owner = '';
  function refresh() {
    if (!owner) save('echo.profile',profile);
    const avatar = $('#avatar');
    avatar.className = 'avatar frame-' + (profile.frame || 'none');
    avatar.style.setProperty('--tint',profile.color);
    avatar.title = 'Профиль · ' + profile.name;
    avatar.textContent = profile.avatar ? '' : profile.name.substring(0,1).toUpperCase();
    avatar.style.background = profile.avatar ? 'center / cover url('+jpg(profile.avatar)+')' : profile.color;
  }
  function asSong(t) {
    if (!owner && t?.source === 'local') return {id:t.id,title:t.title,artist:t.artist};
    if (!t || !['ym','gh'].includes(t.source)) throw new Error('Выберите трек из Яндекса или релиз Echo');
    return {title:t.title,artist:t.artist || '',id:String(t.id)};
  }
  function card(p,login) {
    const cover = p.banner ? 'center / cover url('+jpg(p.banner)+')' : 'linear-gradient(120deg,#17111f,'+p.color+')';
    const avatar = p.avatar ? 'center / cover url('+jpg(p.avatar)+')' : p.color;
    const song = (t,i) => '<button class="profileTrack" data-song="'+i+'">'+ic('play')+'<span>'+esc(t.title)+'<small>'+esc(t.artist)+'</small></span></button>';
    return `<div class="profile" style="--tint:${p.color}">
      <div class="banner" style="background:${cover}"><div class="${p.effect === 'stars' ? 'stars' : p.effect === 'orbit' ? 'haloRings' : ''}"></div></div>
      <div class="identity"><div class="frame-${esc(p.frame || 'none')}" style="background:${avatar}">${p.avatar ? '' : esc(p.name.substring(0,1).toUpperCase())}</div>${esc(p.status)}</div>
      <h3>${esc(p.name)}</h3><small>${login ? '@'+esc(login) : 'Локальный профиль'}</small>
      <div class="badges"><span>${p.artist ? 'Артист' : 'Слушатель'}</span>${p.songs.length ? '<span>Релиз</span>' : ''}${p.favorite ? '<span>Меломан</span>' : ''}</div>
      <p>${esc(p.bio)}</p>
      ${p.favorite ? '<h5>Любимая песня</h5>'+song(p.favorite,-1) : ''}
      ${p.songs.length ? '<h5>Релизы</h5>'+p.songs.map(song).join('') : ''}
    </div>`;
  }
  function bindSongs(p) {
    $('.profile').onclick = async e => {
      const i = e.target.closest('[data-song]')?.dataset.song;
      if (i == null) return;
      const track = +i === -1 ? p.favorite : p.songs[i];
      try {
        if (track.id.startsWith('local:')) {
          const localTrack = S.local.find(t => t.id === track.id);
          if (!localTrack) throw new Error('Файл удалён из библиотеки');
          dialog.close(); setQueue([localTrack]); go('player'); return;
        }
        const indie = track.id.startsWith('gh:');
        if (!indie && !S.user && !await doLogin()) return;
        const tracks = indie ? [{...track,source:'gh',duration:0,album:'Echo'}] : await api.ym('tracksByIds',[track.id]);
        if (!tracks.length) throw new Error('Трек недоступен');
        dialog.close(); setQueue(tracks); go('player');
      } catch (e) { notice.textContent = errMsg(e); }
    };
  }
  function home() {
    show('Профиль',card(profile,owner)+primary('edit','Изменить профиль')+
      action('account',profile.artist ? 'Аккаунт и студия' : 'Аккаунт GitHub')+
      action('find','Люди в Echo')+action('customize','Оформление')+action('audioSettings','Настройки')+
      (owner ? '<small>До выхода опубликуйте изменения через раздел аккаунта.</small>' : ''),false);
    bindSongs(profile);
    $('#edit').onclick = edit;
    $('#account').onclick = account;
    $('#find').onclick = find;
    $('#customize').onclick = customize;
    $('#audioSettings').onclick = () => { dialog.close(); go('settings'); };
  }
  $('#avatar').onclick = home;
  $('#return').onclick = home;
  $('#people').onclick = find;
  $('#pin').onclick = () => {
    menu.hidden = true;
    try { profile.favorite = asSong(cur()); refresh(); toast('Закреплено в профиле'); }
    catch(e) { toast(errMsg(e)); }
  };
  async function crop(file,width) {
    if (file.size > 15000000) throw new Error('Максимальный размер 15 МБ');
    const image = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = 320;
    const scale = Math.max(width/image.width,320/image.height), w = scale*image.width, h = scale*image.height;
    canvas.getContext('2d').drawImage(image,(width-w)/2,(320-h)/2,w,h);
    image.close();
    return canvas.toDataURL('image/jpeg',.75).split(',')[1];
  }
  function edit() {
    const tracks = [cur(),...S.history].filter((t,i,a) => (['ym','gh'].includes(t?.source) || (!owner && t?.source === 'local')) && a.findIndex(k => k?.id === t.id) === i);
    show('Редактор',`<form id="editor">
      <label>Имя<input name="name" maxlength="60" required value="${esc(profile.name)}"></label>
      <label>Статус<input name="status" maxlength="80" value="${esc(profile.status)}"></label>
      <label>О себе<textarea name="bio" maxlength="500">${esc(profile.bio)}</textarea></label>
      <label>Тип аккаунта<select name="artist"><option value="0">Слушатель</option><option value="1" ${profile.artist ? 'selected' : ''}>Артист</option></select></label>
      <label>Цвет профиля<input name="color" type="color" value="${profile.color}"></label>
      <label>Рамка<select name="frame"><option value="none">Без рамки</option><option value="line">Контур</option><option value="dots">Бусины</option><option value="halo">Сияние</option></select></label>
      <label>Эффект баннера<select name="effect"><option value="none">Без эффекта</option><option value="stars">Звёзды</option><option value="orbit">Орбита</option></select></label>
      <label>Аватар<input name="avatar" type="file" accept="image/*"></label>
      <label>Баннер<input name="banner" type="file" accept="image/*"></label>
      <label>Убрать оба изображения<input type="checkbox" name="clear"></label>
      <label>Любимая песня<select name="song"><option value="">${esc(profile.favorite?.title || 'Выберите из истории')}</option>
        <option value="none">Без песни</option>${tracks.map((t,i) => '<option value="'+i+'">'+esc(t.title+' · '+t.artist)+'</option>').join('')}</select></label>
      ${primary('saveEditor','Сохранить')}
    </form>`);
    $('[name=frame]').value = profile.frame || 'none';
    $('[name=effect]').value = profile.effect || 'none';
    $('#editor').onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        const next = {...profile,frame:f.get('frame'),effect:f.get('effect'), name:f.get('name'),bio:f.get('bio'),status:f.get('status'),color:f.get('color'),artist:f.get('artist') === '1'};
        if (f.get('clear')) next.avatar = next.banner = '';
        for (const key of ['avatar','banner']) if (f.get(key).size) next[key] = await crop(f.get(key),key === 'avatar' ? 320 : 900);
        if (f.get('song')) next.favorite = f.get('song') === 'none' ? null : asSong(tracks[+f.get('song')]);
        profile = next; refresh(); home();
      } catch(e) { notice.textContent = errMsg(e); }
    };
  }
  function find() {
    show('Люди в Echo','<form id="lookup"><input required placeholder="Логин GitHub">'+primary('searchPerson','Найти')+'</form><div id="person"></div>');
    $('#lookup').onsubmit = async e => {
      e.preventDefault();
      const target = $('#person');
      target.innerHTML = '';
      notice.textContent = 'Ищу…';
      try {
        const result = await api.community.read($('#lookup input').value.trim());
        if (!target.isConnected) return;
        if (!result.profile) throw new Error('Профиль ещё не опубликован');
        target.innerHTML = card(result.profile,result.owner);
        bindSongs(result.profile);
        notice.textContent = '';
      } catch(e) { notice.textContent = errMsg(e); }
    };
  }
  function account() {
    if (!owner) {
      show('Аккаунт Echo',`<p>Создайте открытый репозиторий echo-music с README. Выдайте ключу доступ только к нему с правом Contents → Read and write.</p>
        <button class="option" data-link="github">Создать echo-music ↗</button>
        <button class="option" data-link="access">Создать fine-grained token ↗</button>
        <form id="signIn"><input type="password" autocomplete="off" required placeholder="Ключ GitHub">${primary('enter','Войти и загрузить профиль')}</form>
        <small>Ключ хранится в памяти до выхода или закрытия Echo. На GitHub отправляются только явные публикации.</small>`);
      $('#signIn').onsubmit = async e => {
        e.preventDefault();
        const key = $('#signIn input');
        const job = api.community.login(key.value.trim());
        key.value = ''; $('#enter').disabled = true;
        try {
          const result = await job;
          owner = result.owner;
          profile = result.profile || {...profile, favorite:profile.favorite?.id.startsWith('local:') ? null : profile.favorite};
          refresh(); account();
        } catch(e) { notice.textContent = errMsg(e); if ($('#enter')) $('#enter').disabled = false; }
      };
      return;
    }
    show('@'+owner,`<p>Публикации и история версий открыты всем на GitHub. Загружайте только свою музыку.</p>
      ${primary('publish','Опубликовать профиль')}
      ${profile.artist ? '<h4>Студия артиста</h4><form id="release"><input type="file" required accept=".mp3,.m4a"><input type="text" placeholder="Название трека" maxlength="200" required>'+primary('upload','Опубликовать трек и профиль')+'<small>MP3 или M4A · до 15 МБ</small></form>' : '<small>Чтобы загружать треки, выберите «Артист» в редакторе.</small>'}
      ${action('leave','Выйти')}`);
    $('#leave').onclick = async () => {
      await stopSharing(); await api.community.logout(); socialError = ""; owner = ''; profile = load('echo.profile',structuredClone(defaultProfile)); refresh(); home();
    };
    $('#publish').onclick = () => publish();
    if ($('#release')) {
      const file = $('#release input'), title = $('#release input[type=text]');
      file.onchange = () => { title.value = file.files[0]?.name.replace(/\.[^.]+$/,'') || ''; };
      $('#release').onsubmit = e => { e.preventDefault(); publish(file.files[0],title.value); };
    }
  }
  async function publish(file,title) {
    if (!confirm(file ? 'Опубликовать профиль и мой трек для всех на GitHub?' : 'Опубликовать профиль для всех на GitHub?')) return;
    notice.textContent = 'Публикую…';
    dialog.inert = true;
    dialog.oncancel = e => e.preventDefault();
    try {
      let payload;
      if (file) {
        if (file.size > 15000000) throw new Error('Размер превышает 15 МБ');
        const bytes = new Uint8Array(await file.arrayBuffer());
        const audioContext = new AudioContext();
        try { await audioContext.decodeAudioData(bytes.buffer.slice(0)); }
        finally { await audioContext.close(); }
        payload = {title,bytes,ext:file.name.split('.').pop().toLowerCase()};
      }
      profile = await api.community.publish(profile,payload);
      account(); notice.textContent = 'Опубликовано';
    } catch(e) { notice.textContent = errMsg(e); }
    finally { dialog.inert = false; dialog.oncancel = null; }
  }
  document.addEventListener('click',e => {
    const link = e.target.closest('[data-link]');
    if (link) api.openService(link.dataset.link);
  });
  $('#client').value = load('echo.client','');
  $('#spotifyLogin').onsubmit = async e => {
    e.preventDefault();
    const form = e.target, btn = $('#spotifyLogin button');
    btn.disabled = true;
    try {
      const id = $('#client').value.trim();
      save('echo.client',id);
      const {name,songs} = await api.spotify.login(id);
      form.hidden = true;
      const spot = $('#spot');
      spot.hidden = false;
      spot.innerHTML = action('spotifyExit','Выйти · '+name)+'<small>До 50 избранных треков. Нужны Premium и активное устройство Spotify Connect.</small>'+
        songs.map((t,i) => '<button class="option" data-spotify="'+i+'">'+esc(t.title+' · '+t.artist)+'</button>').join('');
      spot.onclick = async event => {
        if (event.target.closest('#spotifyExit')) {
          await api.spotify.logout(); spot.hidden = true; spot.replaceChildren(); form.hidden = false;
        } else if (event.target.dataset.spotify != null) {
          try { await api.spotify.play(songs[event.target.dataset.spotify].uri); audio.pause(); }
          catch(e) { toast(errMsg(e)); }
        }
      };
    } catch(e) { toast(errMsg(e)); }
    finally { btn.disabled = false; }
  };
  refresh();

  let sharing = false, heartbeat, shareDelay, socialError = '', feedToken = 0;
  let friendsTimer;
  const contacts = () => load('echo.friends.'+owner,[]);
  const reactions = ['❤️','🔥','👏','🎧'];
  async function syncActivity() {
    clearTimeout(heartbeat);
    if (!owner || !sharing) return;
    const t = cur();
    const song = !audio.paused && t && ['ym','gh'].includes(t.source) ? asSong(t) : null;
    try {
      await api.community.status(song);
      socialError = '';
    } catch(e) { socialError = errMsg(e); }
    const report = $('#socialError');
    if (report) report.textContent = socialError;
    if (sharing && song) heartbeat = setTimeout(syncActivity,110000);
  }
  async function stopSharing() {
    clearTimeout(shareDelay); clearTimeout(heartbeat);
    if (sharing) {
      sharing = false;
      try { await api.community.status(null); } catch { toast('Статус исчезнет в течение 3 минут'); }
    }
  }
  for (const event of ['playing','pause','ended','emptied']) audio.addEventListener(event,() => {
    clearTimeout(shareDelay);
    if (sharing) shareDelay = setTimeout(syncActivity,audio.paused ? 900 : 3000);
  });
  function friends() {
    clearInterval(friendsTimer);
    const box = $('#v-friends');
    box.innerHTML = '<h3>Друзья</h3>';
    if (!owner) {
      box.innerHTML += '<div class="friendIntro"><h4>Слушайте вместе</h4><p>Войдите через GitHub, чтобы видеть активность друзей и отправлять реакции.</p>'+primary('friendLogin','Войти в Echo')+'</div>';
      $('#friendLogin').onclick = account;
      return;
    }
    box.innerHTML += `<div class="socialHeader panel">
      <form id="addFriend"><input required maxlength="39" placeholder="Логин GitHub"><button class="pill glass">Добавить</button></form>
      <label><input type="checkbox" id="shareTrack" ${sharing ? 'checked' : ''}> Показывать, что я слушаю</label>
      <small>Статус и реакции видны всем в истории GitHub. Для обмена реакциями добавьте друг друга. Обновление каждые 45 секунд.</small>
      <small id="socialError">${esc(socialError)}</small></div><div id="friendsFeed"></div>`;
    $('#shareTrack').onchange = async e => {
      if (!e.target.checked) { await stopSharing(); return; }
      if (!confirm('Публиковать исполнителя, название и ID песен Echo в публичном activity.json до выхода? Старые версии сохраняются в GitHub. Локальные файлы не передаются.')) {
        e.target.checked = false; return;
      }
      sharing = true; syncActivity();
    };
    $('#addFriend').onsubmit = async e => {
      e.preventDefault();
      const input = $('#addFriend input'), login = input.value.trim().toLowerCase();
      const current = owner;
      try {
        if (login === owner || contacts().includes(login)) throw Error('Введите другой логин');
        if (contacts().length >= 24) throw Error('Лимит — 24 друга');
        const person = await api.community.read(login);
        if (!person.profile) throw Error('Профиль ещё не опубликован');
        if (current !== owner || contacts().includes(login)) return;
        save('echo.friends.'+owner,[login,...contacts()]);
        input.value = ''; feed();
      } catch(e) { toast(errMsg(e)); }
    };
    feed();
    friendsTimer = setInterval(() => {
      if (S.view !== 'friends') clearInterval(friendsTimer);
      else feed();
    },45000);
  }
  async function feed() {
    const token = ++feedToken;
    const box = $('#friendsFeed');
    if (!box || !owner || S.view !== 'friends') return;
    const list = contacts();
    if (!list.length) { box.innerHTML = '<div class="empty">Добавьте первого друга в Echo</div>'; return; }
    const rows = await Promise.all(list.map(login => api.community.activity(login).catch(() => null)));
    if (token !== feedToken || !box.isConnected || S.view !== 'friends') return;
    box.innerHTML = list.map((login,i) => {
      const state = rows[i], left = state?.until-Date.now()/1000;
      const track = left > 0 && left <= 210 ? state.track : null;
      const r = state?.reactions.find(r => r.to === owner);
      return `<article class="friendRow" data-person="${i}">
        <div><b>@${esc(login)}</b>${track ? '<button data-listen>'+ic('play')+esc(track.title+' · '+track.artist)+'</button>' :
          '<p>'+(state ? 'Нет активного статуса' : 'Не удалось обновить')+'</p>'}
        ${r ? '<small>'+esc(r.emoji)+' на вашу песню «'+esc(r.track.title)+'»</small>' : ''}</div>
        ${track ? reactions.map((emoji,index) => '<button data-emoji="'+index+'">'+emoji+'</button>').join('') : ''}
        <button data-remove title="Убрать из друзей">${ic('x')}</button></article>`;
    }).join('');
    box.onclick = async e => {
      const button = e.target.closest('button');
      if (!button) return;
      const i = +button.closest('article').dataset.person, login = list[i], track = rows[i]?.track;
      if (button.hasAttribute('data-remove')) {
        save('echo.friends.'+owner,list.filter(f => f !== login)); feed(); return;
      }
      if (!(rows[i]?.until > Date.now()/1000)) return feed();
      try {
        if (button.hasAttribute('data-listen')) {
          setQueue([{...track,source:track.id.startsWith('gh:') ? 'gh' : 'ym',duration:0,album:'Echo'}]); return;
        }
        const emoji = reactions[button.dataset.emoji];
        if (emoji && confirm('Опубликовать '+emoji+' на «'+track.title+'» для @'+login+' в вашем открытом репозитории?')) {
          await api.community.react(login,track,emoji);
          toast('Реакция отправлена');
        }
      } catch(e) { toast(errMsg(e)); }
    };
  }
  window.addEventListener('echo-friends',friends);
  dialog.addEventListener('close',() => { if (S.view === 'friends') friends(); });

  const palettes = [['#9849ba','#e53e56','#ff997b'],['#2654e7','#009581','#79ffe3'],['#7253ff','#210854','#deb5ff'],['#fd5f27','#841e6d','#ffdb60'],['#111111','#000000','#ffffff']];
  const theme = {first:palettes[0][0],second:palettes[0][1],accent:palettes[0][2],dim:38,blur:0,speed:8,radius:16,
    centered:true,source:true,remaining:true,filled:true,panel:32,titleSize:39,glow:10,glowColor:'#ffd9ca',lyricSize:30,entrance:'rise',
    scale:100,art:true,motion:true,rounded:false, ...load('echo.look',{})};
  let wallURL = '', stillURL = '';
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  function applyLook() {
    const root = document.documentElement.style;
    for (const [key,value] of Object.entries({sun:theme.accent,first:theme.first,second:theme.second,
      panel:theme.panel/100,titleSize:theme.titleSize+'px',glow:theme.glow+'px',glowColor:theme.glowColor,lyricSize:theme.lyricSize+'px',
      dim:theme.dim/100,blur:theme.blur+'px',speed:theme.speed+'s',radius:theme.radius+'px',size:theme.scale/100})) {
      root.setProperty('--'+key,value);
    }
    document.body.dataset.entrance = theme.entrance;
    for (const option of ['centered','source','remaining','filled']) document.body.classList.toggle(option,theme[option]);
    const still = reduced.matches || !theme.motion;
    document.body.classList.toggle('still',still);
    document.body.classList.toggle('no-art',!theme.art);
    document.body.classList.toggle('rounded',theme.rounded);
    $('#wall').hidden = !wallURL;
    if (wallURL) $('#wall').src = still && stillURL ? stillURL : wallURL;
    else $('#wall').removeAttribute('src');
    if ($('#preview')) $('#preview').style.backgroundImage = wallURL ? 'url('+$('#wall').src+')' : '';
    save('echo.look',theme);
  }
  reduced.onchange = applyLook;
  async function wallpaper(file,write = false) {
    if (file && file.size > 15000000) throw new Error('Файл больше 15 МБ');
    const still = file?.type === 'image/gif' ? await crop(file,640) : '';
    if (file && !still) (await createImageBitmap(file)).close();
    const db = await new Promise((resolve,reject) => {
      const req = indexedDB.open('echo-theme',1);
      req.onupgradeneeded = () => req.result.createObjectStore('pictures');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const result = await new Promise((resolve,reject) => {
      const tx = db.transaction('pictures',write ? 'readwrite' : 'readonly');
      const store = tx.objectStore('pictures');
      if (write) store.put({file,still},'wall');
      const req = store.get('wall');
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    if (wallURL) URL.revokeObjectURL(wallURL);
    wallURL = result?.file ? URL.createObjectURL(result.file) : '';
    stillURL = result?.still ? jpg(result.still) : '';
    applyLook();
  }
  function customize() {
    const setting = (key,title,type='checkbox',limits='') => '<label>'+title+'<input type="'+type+'" name="'+key+'" '+limits+
      (type === 'checkbox' ? (theme[key] ? ' checked' : '') : ' value="'+theme[key]+'"')+'></label>';
    show('Оформление',`<div id="preview"></div><div id="palette">${palettes.map(([a,b],i) =>
      '<button aria-label="Палитра '+(i+1)+'" data-color="'+i+'" style="background:linear-gradient(140deg,'+a+','+b+')"></button>').join('')}</div>
      <div id="tuning">
        <label>Цвета обложки<input type="checkbox" name="dynbg" ${S.settings.dynbg ? 'checked' : ''}></label>
        ${setting('accent','Акцент','color')}${setting('first','Градиент · начало','color')}${setting('second','Градиент · конец','color')}
        <h5>Управление</h5>
        ${setting('centered','Название по центру')}${setting('source','Источник песни')}${setting('filled','Заливка кнопки паузы')}${setting('remaining','Оставшееся время')}
        ${setting('panel','Затемнение панели','range','min="0" max="85"')}${setting('titleSize','Размер названия','range','min="24" max="54"')}
        <h5>Слова песни</h5>
        ${setting('glowColor','Подсветка','color')}${setting('glow','Свечение','range','max="22"')}${setting('lyricSize','Кегль','range','min="17" max="46"')}
        <label>Появление слов<select name="entrance"><option value="rise">Подъём</option><option value="zoom">Увеличение</option><option value="fade">Плавно</option><option value="none">Без анимации</option></select></label>
        <small>Без меток слов время рассчитывается по длине строки.</small>
        <h5>Фон плеера</h5><input id="gif" type="file" accept="image/gif,image/png,image/jpeg,image/webp">
        <button class="pill glass" id="resetWall">Убрать фон</button>
        ${setting('dim','Затемнение','range','min="15" max="90"')}${setting('blur','Размытие','range','max="32"')}
        ${setting('motion','Анимация')}${setting('speed','Период перелива','range','min="3" max="20"')}
        ${setting('art','Показывать обложку')}${setting('radius','Скругление','range','max="260"')}
        ${setting('scale','Размер','range','min="55" max="100"')}${setting('rounded','Округлый шрифт')}
      </div>`);
    applyLook();
    $('[name=entrance]').value = theme.entrance;
    $('#palette').onclick = e => {
      if (e.target.dataset.color == null) return;
      [theme.first,theme.second,theme.accent] = palettes[e.target.dataset.color];
      S.settings.dynbg = false; saveSettings(); applySettings(); customize();
    };
    $('#tuning').oninput = e => {
      const input = e.target;
      if (!input.name) return;
      if (input.name === 'dynbg') {
        S.settings.dynbg = input.checked; saveSettings(); applySettings();
        if (cur()) setCover(cur(),P.token);
      } else {
        if (['first','second'].includes(input.name)) {
          S.settings.dynbg = false; $('[name=dynbg]').checked = false; saveSettings(); applySettings();
        }
        theme[input.name] = input.type === 'checkbox' ? input.checked : input.value;
      }
      applyLook();
    };
    $('#gif').onchange = e => wallpaper(e.target.files[0],true).catch(e => notice.textContent = errMsg(e));
    $('#resetWall').onclick = () => wallpaper(null,true);
  }
  $('#look').onclick = customize;
  applyLook();
  wallpaper().catch(() => toast('Не удалось загрузить фон'));
})();
