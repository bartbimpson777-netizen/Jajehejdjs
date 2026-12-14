import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Battle,gun} from '../src/game.js'
const wasm=readFileSync('./target/wasm32-unknown-unknown/release/rift.wasm')
const core=new WebAssembly.Instance(new WebAssembly.Module(wasm)).exports
const make=(map=0,mode=0)=>new Battle(core,{map,mode,weapon:0,level:1,agent:0})
let seed=21; Math.random=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296
for(const map of [0,1,2])test('full match '+map,()=>{
 const game=make(map)
 for(let a of game.actors){
 assert.ok(core.clear(a.x,a.z,a.mode?1.65:.41,a.y))
 for(let i=0;i<3;i++)assert.ok(core.cost(i+(a.mode?3:0),a.x,a.z)<65535)
 }
 let entered=new Set(),pilots=new Set()
 for(let n=0;n<11000&&!game.done;n++){
 game.tick(1/30)
 for(let a of game.actors){
 assert.ok(Number.isFinite(a.x+a.y+a.z+a.hp))
 if(a.mode&&a.moving>0)pilots.add(a.mode)
 if(game.points.some(p=>Math.hypot(p.x-a.x,p.z-a.z)<5.5)&&a.y<3)entered.add(a.i)
 }}
 console.log(game.time,game.score,game.actors.map(a=>a.kills),entered)
 assert.ok(game.done);assert.ok(game.score.every(x=>x>5));assert.ok(entered.size>=8)
 if(map!==1)assert.ok(pilots.has(1))
 if(map===0)assert.ok(pilots.has(2))
})
test('shoot, reload, switch',()=>{
 let game=make(),a=game.me,b=game.actors[8]
 game.actors=[a,b];game.time=2;b.x=0;b.z=a.z-5;b.think=100;b.decide=100
 for(let i=0;i<5;i++){a.cool=0;game.shoot(a)}
 assert.equal(a.kills,1);game.reload(a);assert.ok(a.reload>0);for(let i=0;i<100;i++)game.tick(.02)
 assert.equal(a.ammo,32);game.toggle();assert.equal(gun(a),3);game.toggle();assert.equal(gun(a),0)
})
