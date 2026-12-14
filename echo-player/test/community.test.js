const test = require('node:test');
const assert = require('node:assert/strict');
const { Community,validate,stream } = require('../src/community');
const profile = {name:'Эхо',status:'Добрый вечер',bio:'',color:'#ff7733',avatar:'',banner:'',artist:true,songs:[]};
const id = 'gh:echo:1da56c7d-ba8f-4c72-b5e9-028e38a9e5dd.mp3';

test('Only the public profile fields and trusted song IDs cross devices', () => {
  const result = validate({...profile,session:'private',favorite:{id:'123',title:'Song',artist:'Echo',url:'private'}},'echo');
  assert.ok(!JSON.stringify(result).includes('private'));
  assert.throws(() => validate({...profile,avatar:'https://example.com'},'echo'));
  assert.throws(() => validate({...profile,songs:[{id,title:'Song',artist:'Echo'}]},'other'));
  assert.throws(() => stream('file:///test'));
  assert.equal(stream(id),'https://raw.githubusercontent.com/echo/echo-music/HEAD/tracks/'+id.split(':')[2]);
});

test('Publishing requires login and artist role, writes audio before profile, uses revisions and logout', async () => {
  const files = [];
  const store = new Community(async (url,options) => {
    assert.equal(options.headers.Authorization,'Bearer test');
    if (url.endsWith('/user')) return Response.json({login:'Echo'});
    if (url.endsWith('/echo-music')) return Response.json({private:false,full_name:'Echo/echo-music'});
    if (!options.body) return new Response('',{status:404});
    files.push({url,...JSON.parse(options.body)});
    return Response.json({content:{sha:String(files.length)}});
  });
  const song = {ext:'mp3',title:'One',bytes:new Uint8Array([1,2,3])};
  await assert.rejects(store.publish(profile));
  assert.equal((await store.login('test')).owner,'echo');
  await assert.rejects(store.publish({...profile,artist:false},song));
  const next = await store.publish(profile,song);
  assert.match(files[0].url,/tracks\/.+\.mp3$/);
  assert.equal(next.songs[0].title,song.title);
  assert.ok(stream(next.songs[0].id).endsWith(files[0].url.split('/').pop()));
  assert.deepEqual(JSON.parse(Buffer.from(files[1].content,'base64')),next);
  await store.publish(next);
  assert.equal(files[2].sha,'2');
  store.logout();
  await assert.rejects(store.publish(profile));
});

test('Public profiles load without sending a credential', async () => {
  const store = new Community(async (url,opts) => {
    assert.equal(opts.headers.Authorization,undefined);
    if (url.endsWith('/echo-music')) return Response.json({private:false,full_name:'Echo/echo-music'});
    return Response.json({sha:'abc',content:Buffer.from(JSON.stringify(profile)).toString('base64'),size:120});
  });
  assert.equal((await store.read('echo')).profile.name,'Эхо');
  await assert.rejects(store.read('invalid/name'));
});
