const{test,expect}=require('@playwright/test');
async function open(page){await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));await page.route('https://api.openai.com/**',r=>r.abort());await page.route('https://api.anthropic.com/**',r=>r.abort());await page.goto('/',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>currentPage==='home'&&typeof BrewWorkspace!=='undefined');}
test('back button and browser back return to the correct section, without losing filters',async({page})=>{
 await open(page);await page.locator('#nav [data-p="brews"]').tap();await page.evaluate(()=>setFilter('v60'));await page.locator('#all-list [data-ws="brew"]').first().tap();await expect(page.locator('#page-detail')).toBeVisible();await expect(page.locator('#nav [data-p="brews"]')).toHaveClass(/on/);await page.locator('#detail-body .detail-top button').tap();await expect(page.locator('#page-brews')).toBeVisible();expect(await page.evaluate(()=>filterMethod)).toBe('v60');await page.locator('#nav [data-p="brews"]').tap();await page.locator('[data-ws="brews-kant"][data-value="ideas"]:visible').tap();await page.goBack();await expect(page.locator('#page-brews')).toBeVisible();await page.locator('#nav [data-p="learn"]').tap();await page.evaluate(()=>go('cupping'));await expect(page.locator('#nav [data-p="learn"]')).toHaveClass(/on/);
});
test('old bean stock and old espresso attempts survive migration independently',async({page})=>{
 await page.addInitScript(()=>{if(!localStorage.getItem('auditLegacy')){localStorage.setItem('auditLegacy','1');localStorage.setItem('scc_state',JSON.stringify({methods:[{id:'espresso',name:'espresso',family:'espresso',on:true}],beans:[{id:'oldbean',name:'Oude lege zak',inStock:false}],brews:[{id:'attempt1',method:'espresso',beanId:'oldbean',dialIn:true,ts:1,dose:18,yield:36},{id:'attempt2',method:'espresso',beanId:'oldbean',dialIn:true,ts:2,dose:18,yield:37}],gear:[]}));}});
 await open(page);expect(await page.evaluate(()=>state.brews.length)).toBe(2);await page.locator('#nav [data-p="brews"]').tap();await expect(page.locator('#all-list [data-ws="brew"]')).toHaveCount(2);await page.locator('#nav [data-p="beans"]').tap();await page.locator('[data-ws="shelf"][data-value="empty"]').tap();await expect(page.locator('#beans-list')).toContainText('Oude lege zak');
});
test('one recipe library supports espresso and filter; saving a recipe does not create a brew',async({page})=>{
 await open(page);await page.locator('#nav [data-p="brews"]').tap();await page.locator('[data-ws="brews-kant"][data-value="ideas"]:visible').tap();await page.locator('[data-ws="family"][data-value="espresso"]').tap();await page.locator('#ws-recipe-list [data-ws="edit-recipe"]').first().tap();await expect(page.locator('#rec-water-lbl')).toContainText('yield');await page.locator('#rec-naam').fill('Mijn espresso');await page.locator('#page-recipe button[onclick="saveRecipe()"]').tap();await expect(page.locator('#page-recipes')).toBeVisible();expect(await page.evaluate(()=>state.recipes.some(r=>r.naam==='Mijn espresso'&&r.mid==='espresso'))).toBeTruthy();const count=await page.evaluate(()=>state.brews.length);await page.locator('[data-ws="family"][data-value="filter"]').tap();await expect(page.locator('#ws-recipe-list')).not.toContainText('Mijn espresso');await page.locator('#ws-recipe-list [data-ws="start-recipe"]').first().tap();await expect(page.locator('#page-form')).toBeVisible();expect(await page.evaluate(()=>state.brews.length)).toBe(count);
});
test('new dial-in measurements append history and capture their recipe without paid AI calls',async({page})=>{
 await open(page);const result=await page.evaluate(async()=>{state.brews=[];const bean={id:'espbean',name:'Espresso test',methods:['espresso'],inStock:true};state.beans.push(bean);formBean=bean.id;openDialIn('espresso');setVal('di-dose',18);setVal('di-yield',36);setVal('di-time','0:28');setVal('di-grind','3');await saveDialInBrew(true);setVal('di-time','0:30');await saveDialInBrew(true);bean.inStock=false;go('brews');return{count:state.brews.length,unique:new Set(state.brews.map(x=>x.id)).size,names:state.brews.map(b=>b.beanSnapshot?.name)};});expect(result).toEqual({count:2,unique:2,names:['Espresso test','Espresso test']});await expect(page.locator('#all-list [data-ws="brew"]')).toHaveCount(2);
});
test('AI gets scoped database context and only saves a validated proposal after confirmation',async({page})=>{
 await open(page);await page.evaluate(()=>{localStorage.setItem('scc_ai_on','1');setAiProv('openai');document.getElementById('ai-key').value='sk-synthetic-own-key-12345678901234567890';saveKey();const original=window.fetch;window.fetch=async(url,options)=>{if(String(url).includes('api.openai.com')){window.auditBody=JSON.parse(options.body);const recipe={name:'AI espresso',methodId:'espresso',beanId:state.beans[0].id,dose:18,output:36,temperature:93,grind:'fijn',steps:[{seconds:0,action:'shot',text:'Start'},{seconds:28,action:'stop',grams:36,text:'Stop'}]};return Response.json({choices:[{message:{content:JSON.stringify({answer:'Gebaseerd op je eigen gegevens.',recipe})}}],usage:{prompt_tokens:1,completion_tokens:1}});}return original(url,options);};BrewWorkspace.openCoach({beanId:state.beans[0].id,methodId:'espresso'});});
 await page.locator('#ws-ai-question').fill('Maak een zoet recept');await page.locator('#ws-ai-send').tap();await expect(page.locator('#ws-ai-recipe')).toContainText('AI espresso');expect(await page.evaluate(()=>state.recipes.length)).toBe(0);const context=await page.evaluate(()=>JSON.stringify(window.auditBody));expect(context).toContain('recentBrews');expect(context).not.toContain('sk-synthetic');expect(context).not.toContain('data:image/');await page.locator('[data-ws="save-proposal"]').tap();expect(await page.evaluate(()=>state.recipes.length)).toBe(1);expect(await page.evaluate(()=>localStorage.getItem('scc_ai_key_openai'))).toBeNull();
});
test('moka and pads have their own recipes and do not open espresso dial-in',async({page})=>{
 await open(page);expect(await page.evaluate(()=>methodFamily('perculator'))).toBe('filter');expect(await page.evaluate(()=>methodFamily('senseo'))).toBe('filter');await page.locator('#nav [data-p="brews"]').tap();await page.locator('[data-ws="brews-kant"][data-value="ideas"]:visible').tap();await page.locator('#ws-recipe-method').selectOption('perculator');await expect(page.locator('#ws-recipe-list')).toContainText('Mokka pot');await page.locator('#ws-recipe-list [data-ws="start-recipe"]').first().tap();await expect(page.locator('#page-form')).toBeVisible();await expect(page.locator('#pc-stack')).not.toBeVisible();
});
test('a user can enable AI and enter their own key using real mobile taps',async({page})=>{
 await open(page);await page.locator('#nav [data-p="profile"]').tap();await page.locator('#ai-card .adv-head').tap();await page.locator('#ai-toggle').tap();await expect(page.locator('#ai-toggle')).toHaveAttribute('aria-pressed','true');await page.locator('#ai-key').tap();await expect(page.locator('#ai-key')).toBeFocused();await page.locator('#ai-key').fill('synthetic-own-provider-key');await page.locator('#ai-card .set-t').tap();expect(await page.evaluate(()=>getKey())).toBe('synthetic-own-provider-key');expect(await page.evaluate(()=>localStorage.getItem(aiSleutelNaam()))).toBeNull();
});
test('own ratio or yield rescales the pour schedule and survives a dose change',async({page})=>{
 await open(page);await page.evaluate(()=>openForm('v60'));
 const set=(id,v)=>page.evaluate(([id,v])=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input'));},[id,v]);
 const read=()=>page.evaluate(()=>({yield:document.getElementById('f-yield').value,ratio:document.getElementById('f-ratio').value,last:pc.steps.at(-1).water,sum:document.getElementById('sum-recipe').textContent}));
 await set('f-dose','15');await set('f-ratio','16');let r=await read();expect(r.yield).toBe('240');expect(r.last).toBe(240);expect(r.sum).toContain('15 g → 240 g');
 await set('f-dose','20');r=await read();expect(r.last).toBe(320);expect(r.ratio).toBe('16.0');
 await set('f-yield','300');r=await read();expect(r.last).toBe(300);expect(r.ratio).toBe('15.0');
 await page.evaluate(()=>pourPickRecipe('kasuya'));r=await read();expect(r.last).toBe(300);
 await set('f-dose','15');await set('f-ratio','16');await page.evaluate(()=>pourPickRecipe('hoffmann'));r=await read();expect(r.last).toBe(251);expect(r.ratio).toBe('16.7');
 await set('f-ratio','16');await page.evaluate(()=>{go('home');openForm('v60');});const nieuw=await page.evaluate(()=>({dose:parseFloat(document.getElementById('f-dose').value)||recipeById(pc.rid).dose,last:pc.steps.at(-1).water}));expect(nieuw.last).toBe(Math.round(nieuw.dose*16.7));
});


test('coffee coach clears stale answers and handles truncated responses',async({page})=>{
 await open(page);
 await page.evaluate(()=>{
  localStorage.setItem('scc_ai_on','1');
  setAiProv('openai');
  document.getElementById('ai-key').value='sk-synthetic-own-key-12345678901234567890';
  saveKey();
  const original=window.fetch;
  let call=0;
  window.fetch=(url,options)=>{
   if(!String(url).includes('api.openai.com'))return original(url,options);
   call++;
   return Promise.resolve(Response.json({choices:[call===1
    ?{message:{content:'{"answer":"Eerste antwoord"}'},finish_reason:'stop'}
    :{message:{content:'{"answer":"Afgekapt'},finish_reason:'length'}]}));
  };
  BrewWorkspace.openCoach();
 });
 const question=page.locator('#ws-ai-question');
 const ask=page.locator('#ws-ai-send');
 await question.fill('Wat past bij deze koffie?');
 await ask.tap();
 await expect(page.locator('#ws-ai-answer')).toHaveText('Eerste antwoord');
 await question.fill('En een ander idee?');
 await ask.tap();
 await expect(page.locator('#ws-ai-status')).toContainText('was cut short');
 await expect(page.locator('#ws-ai-answer')).toBeEmpty();
 await expect(page.locator('#ws-ai-recipe')).toBeEmpty();
});
