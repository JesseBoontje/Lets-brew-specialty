import test from 'node:test';
import assert from 'node:assert/strict';
import '../brew-model.js';
import worker from '../site-worker.mjs';
const M=globalThis.BrewModel;
const data=()=>({methods:[{id:'espresso',family:'espresso',name:'Espresso',on:true},{id:'v60',family:'filter',name:'V60',on:true}],beans:[{id:'bean1',name:'Eigen boon',inStock:false,photo:'private-photo',roaster:'Roaster'}],gear:[{id:'g1',name:'Mijn molen',category:'espresso',kind:'grinder'}],recipes:[],brews:[{id:'b1',beanId:'bean1',method:'espresso',dialIn:true,ts:1,dose:18,yield:36},{id:'b2',beanId:'bean1',method:'espresso',dialIn:true,ts:2,dose:18,yield:37}],dialLog:{'bean1|espresso':[{ts:1},{ts:2}]}});
const proposal=(methodId='espresso')=>({name:'Zoete kop',methodId,beanId:'bean1',dose:18,output:methodId==='espresso'?36:300,temperature:93,grind:'fijn',steps:[{seconds:0,action:'shot',text:'Begin'},{seconds:28,grams:methodId==='espresso'?36:300,action:'stop',text:'Stop'}]});
test('migration is idempotent, preserves old attempts and does not couple history to stock',()=>{
 const before=data(),m=M.migrate(before);assert.equal(m.brews.length,2);assert.equal(m.beans[0].inStock,false);assert.deepEqual(M.migrate(m),m);assert.equal(before.dataVersion,undefined);assert.equal(m.brews[0].beanSnapshot.name,'Eigen boon');
});
test('brew snapshot cannot change when its recipe or bean changes later',()=>{
 const s=M.migrate(data()),r={id:'r1',naam:'Basis',dose:18,ratio:2};const b={id:'new',method:'espresso',beanId:'bean1'};M.attachBrew(s,b,r);r.naam='Veranderd';s.beans[0].name='Andere naam';assert.equal(b.recipeSnapshot.naam,'Basis');assert.equal(b.beanSnapshot.name,'Eigen boon');
});
test('AI context is scoped and excludes images, credentials and unbounded history',()=>{
 const s=M.migrate(data());s.openaiKey='secret-not-context';s.brews=Array.from({length:30},(_,i)=>({...s.brews[0],id:'b'+i,ts:i}));const c=M.context(s,[],{beanId:'bean1',methodId:'espresso'});const json=JSON.stringify(c);assert.equal(c.recentBrews.length,12);assert.ok(!json.includes('private-photo'));assert.ok(!json.includes('secret-not-context'));assert.equal(c.gear[0].name,'Mijn molen');
});
test('AI recipe proposals validate IDs, family ratio and cumulative step quantities',()=>{
 const s=M.migrate(data());for(const mid of ['espresso','v60'])assert.equal(M.validateRecipe(s,proposal(mid)).mid,mid);
 for(const mutate of [p=>p.methodId='unknown',p=>p.output=900,p=>p.temperature=150,p=>p.steps[1].seconds=-1,p=>p.steps[1].grams=1000,p=>p.beanId='other-user']){const p=proposal();mutate(p);assert.throws(()=>M.validateRecipe(s,p));}
});
test('the removed live voice endpoint returns 404', async () => {
 const response=await worker.fetch(new Request('https://coffee.test/api/realtime/session',{method:'POST'}),{});
 assert.equal(response.status,404);
});
test('moka and pad-machine migration corrects classification without altering measured values',()=>{
 const old={methods:[{id:'perculator',family:'espresso'},{id:'senseo',family:'espresso'}],brews:[{id:'m1',method:'perculator',dose:18,yield:120}],beans:[],gear:[],recipes:[]};const next=M.migrate(old);assert.equal(next.methods[0].family,'filter');assert.equal(next.methods[1].family,'filter');assert.equal(next.brews[0].yield,120);assert.equal(next.brews[0].outputMeaning,'cup_yield');
});
