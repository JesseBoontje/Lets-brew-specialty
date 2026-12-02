'use strict';
// Shared domain model. Recipes are plans; brews and dial-in attempts are facts.
globalThis.BrewModel=(()=>{
 const copy=v=>structuredClone(v),short=(v,n=600)=>String(v??'').slice(0,n);
 const family=(s,mid)=>s.methods.find(m=>m.id===mid)?.family||(mid==='espresso'?'espresso':'filter');
 function migrate(source){
  const s=copy(source);for(const key of ['beans','brews','methods','recipes','gear'])if(!Array.isArray(s[key]))s[key]=[];
  for(const b of s.brews)if(!b.outputMeaning)b.outputMeaning=family(s,b.method)==='espresso'?'cup_yield':'water_used';
  for(const m of s.methods){if(!m.family)m.family=family(s,m.id);if((s.dataVersion||0)<2&&['perculator','senseo'].includes(m.id))m.family='filter';}
  for(const r of s.recipes){r.fam=family(s,r.mid);r.eigen=true;}
  linkBeansByName(s);
  for(const b of s.brews){b.kind=b.dialIn?'dial-in':'brew';const bean=s.beans.find(x=>x.id===b.beanId);if(bean&&!b.beanSnapshot)b.beanSnapshot=beanSnapshot(bean);}
  s.dataVersion=2;s.dialInCollapsed=true;return s;
 }
 // Elke brew hoort bij een boon. Oude brews zonder (geldige) beanId koppelen we
 // alleen als de ingetypte naam precies één boon raakt (hoofdletters en spaties
 // aan de randen tellen niet). De rest blijft ongekoppeld en de ingetypte naam
 // (b.beans) blijft altijd staan. Geeft het aantal nieuw gekoppelde brews terug.
 const nameKey=v=>String(v??'').trim().toLowerCase();
 function linkBeansByName(s){
  if(!Array.isArray(s.brews)||!Array.isArray(s.beans))return 0;
  const byName=new Map();
  for(const bean of s.beans){const k=nameKey(bean&&bean.name);if(!k)continue;byName.set(k,byName.has(k)?null:bean.id);}
  let n=0;
  for(const b of s.brews){
   if(!b||(b.beanId&&s.beans.some(x=>x.id===b.beanId)))continue;
   const id=byName.get(nameKey(b.beans));
   if(id){b.beanId=id;n++;}
  }
  return n;
 }
 function beanSnapshot(b){return Object.fromEntries(['id','name','roaster','origin','process','roastdate','fam'].map(k=>[k,b[k]??null]));}
 function attachBrew(s,b,recipe){
  if(recipe){b.recipeId=recipe.id;b.recipeSnapshot=copy(recipe);}else{b.recipeId=b.recipeId??null;}
  const bean=s.beans.find(x=>x.id===b.beanId);if(bean&&!b.beanSnapshot)b.beanSnapshot=beanSnapshot(bean);
  b.outputMeaning=b.outputMeaning||(family(s,b.method)==='espresso'?'cup_yield':'water_used');b.kind=b.dialIn?'dial-in':'brew';return b;
 }
 function canonicalRecipe(s,r){const mid=r.mid||r.voor?.find(id=>s.methods.some(m=>m.id===id))||s.methods.find(m=>m.family===(r.fam||'filter')&&m.on)?.id||null;return{id:r.id,name:r.naam,methodId:mid,beanId:r.beanId||null,family:r.fam||family(s,mid),own:!!r.eigen,dose:r.dose,output:Math.round(r.dose*r.ratio),temperature:r.temp,grind:r.maling||'',targetGrind:r.stand||'',tasteGoal:r.brewGoal||'',paper:r.paper||'',orientation:r.houding||null,time:r.tijd||'',steps:copy(r.stappen||[])};}
 function context(s,templates=[],selection={}){
  const selectedBean=s.beans.find(b=>b.id===selection.beanId),selectedMethod=s.methods.find(m=>m.id===selection.methodId);
  const terms=String(selection.query||'').toLowerCase().match(/[\p{L}\d]{4,}/gu)?.slice(0,16)||[];
  const rank=values=>{
   const text=values.filter(Boolean).join(' ').toLowerCase();
   return terms.filter(term=>text.includes(term)).length;
  };
  const recent=s.brews.filter(b=>(!selectedBean||b.beanId===selectedBean.id)&&(!selectedMethod||b.method===selectedMethod.id))
   .map(b=>({b,score:b.id===selection.brewId?100:rank([b.title,b.beans,b.notes,b.brewGoal])})).sort((a,b)=>b.score-a.score||b.b.ts-a.b.ts).map(row=>row.b);
  const chosenRecipe=s.recipes.concat(templates).find(r=>r.id===selection.recipeId);
  const beans=selectedBean?[selectedBean]:s.beans.slice().sort((a,b)=>rank([b.name,b.roaster,b.origin])-rank([a.name,a.roaster,a.origin])||Number(b.inStock!==false)-Number(a.inStock!==false)).slice(0,20);
  return{schema:2,selection:{beanId:selectedBean?.id||null,methodId:selectedMethod?.id||null,recipeId:chosenRecipe?.id||null},
   beans:beans.map(b=>({...beanSnapshot(b),inStock:b.inStock!==false,roast:b.roast||null,variety:b.variety||null,altitude:b.altitude||null,roasterNotes:short(b.roasternotes),personalNotes:String(b.notes??'').slice(-1800)})),
   methods:s.methods.filter(m=>m.on||m.id===selectedMethod?.id).map(m=>({id:m.id,name:m.name,family:m.family,gearIds:m.gear||[],profile:m.id==='senseo'?'pads':m.id==='perculator'?'moka':m.family})),
   gear:s.gear.filter(g=>!selectedMethod||g.category==='algemeen'||g.category===selectedMethod.family||selectedMethod.gear?.includes(g.id)).slice(0,30).map(g=>({id:g.id,name:g.name,kind:g.kind||null,category:g.category,grindMin:g.grindMin,grindMax:g.grindMax,grindDirection:g.grindDirection,grindStep:g.grindStep})),
   recipes:s.recipes.concat(templates).slice().sort((a,b)=>(b.id===chosenRecipe?.id?1:0)-(a.id===chosenRecipe?.id?1:0)).filter(r=>!selectedMethod||(r.mid===selectedMethod.id||r.voor?.includes(selectedMethod.id)||(!r.mid&&r.fam===selectedMethod.family))).slice(0,20).map(r=>canonicalRecipe(s,r)),
   recentBrews:recent.slice(0,12).map(b=>({id:b.id,methodId:b.method,beanId:b.beanId||null,previousBrewId:b.previousBrewId||null,kind:b.kind||(b.dialIn?'dial-in':'brew'),outputMeaning:b.outputMeaning||'historical_value',dose:b.dose,output:b.yield,time:b.time,temperature:b.temp,grind:b.grindMeasured===false?null:b.grind,plannedGrind:b.grindTarget||b.target?.grind||null,grinder:b.grinder||null,drawdown:b.draw||null,taste:b.cup||null,goal:short(b.brewGoal,160),score:b.score,paper:short(b.paper||b.recipeSnapshot?.paper,120),notes:short(b.notes),recipeId:b.recipeId||null,at:Number.isFinite(new Date(b.ts||0).getTime())?new Date(b.ts||0).toISOString():null})),
   missing:!selectedBean?['Geen specifieke boon gekozen: doe niet alsof er een boon gekozen is.']:[]};
 }
 function validateRecipe(s,input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('The AI answer holds no brew idea.');
  const method=s.methods.find(m=>m.id===input.methodId);if(!method)throw Error('The proposal uses an unknown brew method.');
  if(input.beanId&&!s.beans.some(b=>b.id===input.beanId))throw Error('The proposal points to an unknown bean.');
  const number=(v,min,max,name)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('Ongeldige '+name+' in het recept.');return v;};
  const dose=number(input.dose,1,100,'dose'),output=number(input.output,5,5000,'opbrengst'),ratio=output/dose;
  if(ratio<(method.family==='espresso'?.5:4)||ratio>(method.family==='espresso'?6:40))throw Error('The ratio does not fit this brew method.');
  const temp=number(input.temperature,50,100,'temperatuur');
  if(typeof input.name!=='string'||!input.name.trim()||input.name.length>160)throw Error('Give the brew idea a valid name.');
  if(!Array.isArray(input.steps)||!input.steps.length||input.steps.length>20)throw Error('The proposal has no valid step plan.');
  let previousTime=-1,previousGrams=0;
  const allowed=['bloom','giet','swirl','roer','wacht','keer','pers','doorloop','dose','shot','stop','melk'];
  const steps=input.steps.map(st=>{const t=number(st.seconds,0,1800,'staptijd');if(t<previousTime)throw Error('The steps are not in time order.');previousTime=t;
   if(!allowed.includes(st.action)||typeof st.text!=='string'||!st.text.trim()||st.text.length>1000)throw Error('A step in the proposal is invalid.');
   let p=0;if(st.grams!=null){const g=number(st.grams,0,output,'stapgewicht');if(g<previousGrams)throw Error('The total weight has to go up step by step.');previousGrams=g;p=g/output;}
   return{t,p,k:st.action,d:st.text.trim(),klep:['open','dicht'].includes(st.valve)?st.valve:null};});
  return{id:'r_'+crypto.randomUUID(),eigen:true,mid:method.id,fam:method.family,beanId:input.beanId||null,naam:input.name.trim(),dose,ratio,temp,maling:short(input.grind||'',160),stand:short(input.targetGrind||'',80),brewGoal:short(input.tasteGoal,160).trim(),paper:short(input.filter,120).trim(),houding:input.orientation==='inverted'?'omgekeerd':input.orientation==='standard'?'normaal':null,over:short(input.explanation||'',2000),tijd:Math.floor(previousTime/60)+':'+String(previousTime%60).padStart(2,'0'),voor:[method.id],stappen:steps,source:'ai',createdAt:Date.now()};
 }
 return Object.freeze({migrate,linkBeansByName,nameKey,attachBrew,context,canonicalRecipe,validateRecipe,beanSnapshot});
})();
