const test = require('node:test');
const assert = require('node:assert/strict');
const {rank,timedWords} = require('../renderer/discovery');
const {Community,validate} = require('../src/community');

test('genre neural ranker de-duplicates seeds and favours related genres', () => {
  const seed = {id:'47',title:'Edge',artist:'A',genre:'rock',duration:198};
  const other = {...seed,id:'48',artist:'B',genre:'alternative rock'};
  const distant = {...other,id:'49',genre:'house'};
  const candidates = [seed,distant,other,other,{...seed,id:'10',available:false}];
  assert.deepEqual(rank(seed,candidates).map(t => t.id),['48','49']);
});

test('word timing honours enhanced LRC boundaries and interpolates plain LRC', () => {
  assert.deepEqual(timedWords('<00:12.34>По <00:13.50>небу',12,15),[{time:12.34,text:'По'},{time:13.5,text:'небу'}]);
  assert.deepEqual(timedWords('Раз два',0,10).map(t => t.time),[0,5]);
  assert.deepEqual(timedWords(' ',0,1),[]);
});

test('public profiles preserve selected frames and effects only', () => {
  const profile = {name:'A',color:'#ff8800',bio:'',status:'',banner:'',avatar:'',songs:[],frame:'halo',effect:'stars'};
  assert.equal(validate(profile,'a').frame,'halo');
  assert.equal(validate(profile,'a').effect,'stars');
  assert.equal(validate({...profile,frame:'unknown'},'a').frame,undefined);
});

test('friends exchange track-specific reactions in their own repositories, with no local files', async () => {
  const files = new Map();
  function user(name) {
    return new Community(async (url,options) => {
      if (url.endsWith('/user')) return Response.json({login:name});
      const path = new URL(url).pathname.split('/');
      if (path.length === 4) return Response.json({private:false,full_name:name+'/echo-music'});
      const file = files.get(url);
      if (options.method !== 'PUT') return file ? Response.json(file) : new Response(null,{status:404});
      assert.equal(path[2],name);
      assert.equal(path.at(-1),'activity.json');
      const {content,sha} = JSON.parse(options.body);
      assert.equal(sha,file?.sha);
      const next = {content,size:content.length,sha:String(1+Number(sha || 0))};
      files.set(url,next);
      return Response.json({content:next});
    });
  }
  const a = user('alice'), b = user('bob');
  const song = {id:'15',title:'Север',artist:'Импульс'};
  await a.login('fixture'); await b.login('fixture');
  assert.equal(files.size,0);
  await assert.rejects(a.update({...song,id:'local:file'}));
  await a.update({...song,url:'local-only'});
  const {state} = await b.activity('alice');
  assert.deepEqual(state.track,song);
  assert.ok(state.until > Date.now()/1000);
  await Promise.all([b.update(null,{to:'alice',track:state.track,emoji:'🔥'}),b.update(song)]);
  const reaction = (await a.activity('bob')).state.reactions[0];
  assert.equal(reaction.emoji,'🔥');
  assert.equal(reaction.to,'alice');
  assert.deepEqual(reaction.track,song);
  await a.update(null);
  assert.equal((await b.activity('alice')).state.until,0);
  a.logout();
  await assert.rejects(a.update(song));
});
