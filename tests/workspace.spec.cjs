const{test,expect}=require('@playwright/test');
async function open(page){await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));await page.route('https://api.openai.com/**',r=>r.abort());await page.route('https://api.anthropic.com/**',r=>r.abort());await page.goto('/',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>currentPage==='home'&&typeof BrewWorkspace!=='undefined');}
test('back button and browser back return to the correct section, without losing filters',async({page})=>{
 await open(page);await page.locator('#nav [data-p="brews"]').tap();await page.evaluate(()=>setFilter('v60'));await page.locator('#all-list [data-ws="brew"]').first().tap();await expect(page.locator('#page-detail')).toBeVisible();await expect(page.locator('#nav [data-p="brews"]')).toHaveClass(/on/);await page.locator('#detail-body .detail-top button').first().tap();await expect(page.locator('#page-brews')).toBeVisible();expect(await page.evaluate(()=>filterMethod)).toBe('v60');await page.locator('#nav [data-p="learn"]').tap();await page.goBack();await expect(page.locator('#page-brews')).toBeVisible();await page.locator('#nav [data-p="learn"]').tap();await page.evaluate(()=>go('cupping'));await expect(page.locator('#nav [data-p="learn"]')).toHaveClass(/on/);
});
test('old bean stock and old espresso attempts survive migration independently',async({page})=>{
 await page.addInitScript(()=>{if(!localStorage.getItem('auditLegacy')){localStorage.setItem('auditLegacy','1');localStorage.setItem('scc_state',JSON.stringify({methods:[{id:'espresso',name:'espresso',family:'espresso',on:true}],beans:[{id:'oldbean',name:'Oude lege zak',inStock:false}],brews:[{id:'attempt1',method:'espresso',beanId:'oldbean',dialIn:true,ts:1,dose:18,yield:36},{id:'attempt2',method:'espresso',beanId:'oldbean',dialIn:true,ts:2,dose:18,yield:37}],gear:[]}));}});
 await open(page);expect(await page.evaluate(()=>state.brews.length)).toBe(2);await page.locator('#nav [data-p="brews"]').tap();await expect(page.locator('#all-list [data-ws="brew"]')).toHaveCount(2);await page.locator('#nav [data-p="beans"]').tap();await page.locator('[data-ws="shelf"][data-value="empty"]').tap();await expect(page.locator('#beans-list')).toContainText('Oude lege zak');
});
test('a saved recipe is available as the method default without creating a brew',async({page})=>{
 await open(page);
 const count=await page.evaluate(()=>state.brews.length);
 await page.evaluate(()=>openRecipe(null,'espresso'));
 await expect(page.locator('#rec-water-lbl')).toContainText('yield');
 await page.locator('#rec-naam').fill('Mijn espresso');
 await page.locator('#page-recipe button[onclick="saveRecipe()"]').tap();
 await expect(page.locator('#page-home')).toBeVisible();
 expect(await page.evaluate(()=>state.recipes.some(r=>r.naam==='Mijn espresso'&&r.mid==='espresso'))).toBeTruthy();
 await page.evaluate(()=>beginBrew('espresso',state.beans[0].id));
 await expect(page.locator('#page-dialin')).toBeVisible();
 expect(await page.evaluate(()=>recipeById(state.lastRecipe.espresso).naam)).toBe('Mijn espresso');
 expect(await page.evaluate(()=>state.brews.length)).toBe(count);
});
test('new dial-in measurements append history and capture their recipe without paid AI calls',async({page})=>{
 await open(page);const result=await page.evaluate(async()=>{state.brews=[];const bean={id:'espbean',name:'Espresso test',methods:['espresso'],inStock:true};state.beans.push(bean);formBean=bean.id;openDialIn('espresso');setVal('di-dose',18);setVal('di-yield',36);setVal('di-time','0:28');setVal('di-grind','3');await saveDialInBrew(true);setVal('di-time','0:30');await saveDialInBrew(true);bean.inStock=false;go('brews');return{count:state.brews.length,unique:new Set(state.brews.map(x=>x.id)).size,names:state.brews.map(b=>b.beanSnapshot?.name)};});expect(result).toEqual({count:2,unique:2,names:['Espresso test','Espresso test']});await expect(page.locator('#all-list [data-ws="brew"]')).toHaveCount(2);
});
test('AI gets scoped database context and only saves a validated proposal after confirmation',async({page})=>{
 await open(page);await page.evaluate(()=>{localStorage.setItem('scc_ai_on','1');setAiProv('openai');document.getElementById('ai-key').value='sk-synthetic-own-key-12345678901234567890';saveKey();const original=window.fetch;window.fetch=async(url,options)=>{if(String(url).includes('api.openai.com')){window.auditBody=JSON.parse(options.body);const recipe={name:'AI espresso',methodId:'espresso',beanId:state.beans[0].id,dose:18,output:36,temperature:93,grind:'fijn',steps:[{seconds:0,action:'shot',text:'Start'},{seconds:28,action:'stop',grams:36,text:'Stop'}]};return Response.json({choices:[{message:{content:JSON.stringify({answer:'Gebaseerd op je eigen gegevens.',recipe})}}],usage:{prompt_tokens:1,completion_tokens:1}});}return original(url,options);};BrewWorkspace.openCoach({beanId:state.beans[0].id,methodId:'espresso'});});
 await page.locator('#ws-ai-question').fill('Maak een zoet recept');await page.locator('#ws-ai-send').tap();await expect(page.locator('#ws-ai-recipe')).toContainText('AI espresso');expect(await page.evaluate(()=>state.recipes.length)).toBe(0);const context=await page.evaluate(()=>JSON.stringify(window.auditBody));expect(context).toContain('recentBrews');expect(context).not.toContain('sk-synthetic');expect(context).not.toContain('data:image/');await page.locator('[data-ws="save-proposal"]').tap();expect(await page.evaluate(()=>state.recipes.length)).toBe(1);expect(await page.evaluate(()=>localStorage.getItem('scc_ai_key_openai'))).toBeNull();
});
test('moka and pads have their own recipes and do not open espresso dial-in',async({page})=>{
 await open(page);
 for(const [method,title] of [['perculator','Mokka pot'],['senseo','Koffiepad']]){
  expect(await page.evaluate(id=>methodFamily(id),method)).toBe('filter');
  await page.evaluate(id=>beginBrew(id,state.beans[0].id),method);
  await expect(page.locator('#page-form')).toBeVisible();
  await expect(page.locator('#pc-stack')).not.toBeVisible();
  await expect(page.locator('#compact-recipe')).toContainText(title);
 }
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

test('a manual filter schedule feeds the same steps into the coach and the saved brew',async({page})=>{
 await open(page);
 await page.evaluate(()=>openForm('v60',state.beans[0].id));
 await page.locator('#pcard-recipe .pc-head').tap();
 await expect(page.locator('#pcb-recipe')).not.toContainText(/edit this one|write another/i);
 await page.locator('#pc-clear-steps').tap();
 await page.locator('#f-dose').fill('16.5');
 await page.locator('#f-yield').fill('255.5');
 await page.locator('#pc-add-step').tap();
 const rows=page.locator('#pc-schema .pc-schedule-step');
 await rows.first().getByLabel('Action').selectOption('bloom');
 await rows.first().getByLabel('Water (g)').fill('45.5');
 await rows.first().getByLabel('Instruction for step 1').fill('Bloom in circles');
 await page.locator('#pc-add-step').tap();
 await rows.nth(1).getByLabel('Time').fill('045');
 await rows.nth(1).getByLabel('Water (g)').fill('255.5');
 await rows.nth(1).getByLabel('Instruction for step 2').fill('Finish the pour');
 await page.locator('#pc-btn').tap();
 await expect(page.locator('#gietcoach')).toBeVisible();
 const coach=await page.evaluate(()=>gc.stand());
 expect(coach.S.map(({t,k,g})=>[t,k,g])).toEqual([[0,'bloom',45.5],[45,'giet',255.5]]);
 await page.locator('#gc-b-dicht').tap();
 await page.locator('#page-form [onclick="saveBrew()"]').tap();
 await expect(page.locator('#page-brews')).toBeVisible();
 const snapshot=await page.evaluate(()=>state.brews.at(-1).recipeSnapshot);
 expect(snapshot.stappen.map(st=>st.d)).toEqual(['Bloom in circles','Finish the pour']);
 expect(snapshot.dose*snapshot.ratio).toBeCloseTo(255.5);
 await page.evaluate(()=>brewAgain(state.brews.at(-1).id));
 expect(await page.evaluate(()=>pc.steps.map(({t,g})=>[t,g]))).toEqual([[0,45.5],[45,255.5]]);
});

test('AI fills the editable AeroPress schedule without adding extra variant choices',async({page})=>{
 await open(page);
 await page.evaluate(()=>{
  const bean=state.beans[0];
  const own={...recipeById('aeropress'),id:'own-aero',mid:'aeropress',naam:'My extra idea',eigen:true};
  state.recipes.push(own);state.lastRecipe??={};state.lastRecipe.aeropress=own.id;
  localStorage.setItem('scc_ai_on','1');setAiProv('openai');
  document.getElementById('ai-key').value='sk-synthetic-schedule-key';saveKey();
  const original=window.fetch;
  window.fetch=async(url,options)=>{
   if(!String(url).includes('api.openai.com'))return original(url,options);
   window.schedulePrompt=JSON.parse(options.body).messages.at(-1).content;
   return Response.json({choices:[{message:{content:JSON.stringify({
    temp:88,stappen:[{t:'0:00',k:'giet',g:190,d:'Giet op de koffie'},
      {t:'1:00',k:'keer',d:'Draai om'},{t:'1:05',k:'pers',d:'Druk rustig'}]
   })}}]});
  };
  openForm('aeropress',bean.id);
 });
 await page.locator('#pcard-recipe .pc-head').tap();
 await expect(page.locator('#pc-pick .lp')).toHaveText(['standard','inverted']);
 await page.locator('#pc-pick .lp',{hasText:'inverted'}).tap();
 await page.locator('#f-yield').fill('190');
 await page.locator('#pc-ai').tap();
 await expect(page.locator('#pc-schema-status')).toContainText('Schedule filled');
 expect(await page.evaluate(()=>window.schedulePrompt)).toContain('OMGEKEERD');
 await expect(page.locator('#f-temp')).toHaveValue('88');
 await expect(page.locator('#pc-schema .pc-schedule-step')).toHaveCount(3);
 await page.locator('#pc-schema').getByLabel('Instruction for step 2').fill('Mijn draai');
 await page.locator('#pc-btn').tap();
 await expect(page.locator('#apcoach')).toBeVisible();
 expect(await page.evaluate(()=>pc.steps[1].d)).toBe('Mijn draai');
});

test('Espresso and filter put the bean chooser inside the bean card below the method',async({page})=>{
 await open(page);
 await page.evaluate(()=>beginBrew('espresso',state.beans[0].id));
 await expect(page.locator('#di-beans')).toBeHidden();
 await expect(page.locator('#di-bean-summary')).not.toBeEmpty();
 await page.locator('#di-bean-card summary').tap();
 await expect(page.locator('#di-beans .sel')).toBeVisible();
 await page.locator('#di-idea-card > summary').tap();
 await page.locator('#di-target-dose').fill('19.5');
 await page.locator('#di-target-yield').fill('40');
 await page.locator('#di-target-time').fill('31');
 await page.locator('#di-idea-card > summary').tap();
 await expect(page.locator('#di-idea-summary')).toHaveText('19.5 g → 40 g · 0:31');
 await expect(page.locator('#e61-tgt')).toContainText('full 0:31');
 await page.evaluate(()=>{state.methods.find(m=>m.id==='v60').on=true;renderDialIn();});
 await page.locator('#di-methods [data-method="v60"]').tap();
 await expect(page.locator('#form-methods [data-method="v60"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#form-beans')).toBeHidden();
 await expect(page.locator('#pcard-gear')).toHaveCount(0);
 await page.locator('#pcard-bean summary').tap();
 await expect(page.locator('#form-beans .sel')).toBeVisible();
});

test('online recipes require real search metadata and apply only when approved',async({page})=>{
 await open(page);
 await page.evaluate(()=>{
  localStorage.setItem('scc_ai_on','1');setAiProv('anthropic');
  document.getElementById('ai-key').value='sk-ant-synthetic-schedule-key';saveKey();
  const original=window.fetch;
  window.fakeRecipeSource=false;
  window.fetch=async(url,options)=>{
   if(!String(url).includes('api.anthropic.com'))return original(url,options);
   window.webBrewRequest=JSON.parse(options.body);
   return Response.json({stop_reason:'end_turn',content:[
    {type:'web_search_tool_result',content:[{type:'web_search_result',url:'https://example.org/aero',title:'Published AeroPress recipe'}]},
    {type:'text',text:JSON.stringify({name:'Web AeroPress',source:window.fakeRecipeSource?'https://example.org/invented':'https://example.org/aero',
     dose:15,output:220,temp:90,steps:[{t:0,k:'giet',g:220,d:'Giet het water op'},{t:75,k:'pers',d:'Druk rustig'}]})}
   ]});
  };
  openForm('aeropress',state.beans[0].id);
 });
 await page.locator('#pcard-recipe .pc-head').tap();
 await page.locator('#pc-brew-goal').fill('Private taste goal');
 await page.getByRole('button',{name:'Find a new recipe online'}).tap();
 const web=page.locator('#pc-web-proposal');
 await expect(web.getByRole('link')).toHaveAttribute('href','https://example.org/aero');
 expect(await page.evaluate(()=>webBrewRequest.tools[0].type)).toBe('web_search_20250305');
 expect(await page.evaluate(()=>JSON.stringify(webBrewRequest))).not.toContain('Private taste goal');
 await expect(page.locator('#f-yield')).not.toHaveValue('220');
 await web.getByRole('button',{name:'Use this schedule'}).tap();
 await expect(page.locator('#f-yield')).toHaveValue('220');
 await expect(page.locator('#pc-plan-source a')).toHaveText('Published AeroPress recipe');
 await expect(page.locator('#pc-timeline .coach-current')).toContainText('Giet het water op');
 await expect(page.locator('#pc-art #inline-ap-tek')).toBeVisible();
 await page.evaluate(()=>{window.fakeRecipeSource=true;});
 await page.getByRole('button',{name:'Find a new recipe online'}).tap();
 await expect(web).toContainText('No published recipe with a verified search source');
 await expect(page.locator('#f-yield')).toHaveValue('220');
});

test('espresso feedback saves the measured brew and applies proposed targets to a fresh draft',async({page})=>{
 await open(page);
 await page.evaluate(()=>{
  localStorage.setItem('scc_ai_on','1');setAiProv('openai');
  document.getElementById('ai-key').value='sk-synthetic-schedule-key';saveKey();
  const original=window.fetch;
  window.fetch=async(url,options)=>{
   if(!String(url).includes('api.openai.com'))return original(url,options);
   window.nextBrewRequest=JSON.parse(options.body);
   return Response.json({choices:[{message:{content:JSON.stringify({name:'Sweeter shot',reason:'Maal iets fijner.',
    dose:18,output:38,temp:93,grind:'iets fijner',shotTime:31,steps:[{t:0,k:'shot',d:'Start de extractie'},{t:31,k:'stop',d:'Stop de shot'}]})}}]});
  };
  beginBrew('espresso',state.beans[0].id);
 });
 await page.locator('#di-idea-card > summary').tap();
 await page.locator('#di-brew-goal').fill('Sweeter');
 await page.locator('#di-time').fill('024');
 await page.locator('#di-yield').fill('38');
 await page.locator('#di-taste').fill('Sour and thin');
 await page.getByRole('button',{name:'Adjust next brew with AI'}).tap();
 const result=page.locator('#di-next-proposal');
 await expect(result).toContainText('Maal iets fijner.');
 expect(await page.evaluate(()=>JSON.stringify(nextBrewRequest))).toContain('Sour and thin');
 await result.getByRole('button',{name:'Save brew and use for next'}).tap();
 await expect(page.locator('#di-time')).toHaveValue('');
 await expect(page.locator('#di-target-time')).toHaveValue('0:31');
 await expect(page.locator('#di-brew-goal')).toHaveValue('Sweeter');
 await expect(page.locator('#di-timeline')).toContainText('Start de extractie');
 expect(await page.evaluate(()=>Object.fromEntries(['time','yield','notes','brewGoal'].map(key=>[key,state.brews.at(-1)[key]]))))
   .toEqual({time:'0:24',yield:38,notes:'Sour and thin',brewGoal:'Sweeter'});
});

test('espresso feedback keeps the recipe fixed and uses a calibrated coarser step for a slow shot',async({page})=>{
 await open(page);
 await page.evaluate(()=>{
  localStorage.setItem('scc_ai_on','1');setAiProv('openai');
  document.getElementById('ai-key').value='sk-synthetic-grinder-key';saveKey();
  state.gear.push({id:'g-slow',name:'Calibrated grinder',kind:'grinder',category:'espresso',
   grindMin:1,grindMax:100,grindDirection:'coarser',grindStep:1});
  const original=window.fetch;
  window.fetch=(url,options)=>String(url).includes('api.openai.com')?
   Promise.resolve(Response.json({choices:[{message:{content:'{"name":"Wrong direction from model","grind":"fijner","output":47,"shotTime":42}'}}]})):
   original(url,options);
  beginBrew('espresso',state.beans[0].id);
 });
 await page.locator('#di-dose').fill('18');
 await page.locator('#di-yield').fill('30');
 await page.locator('#di-time').fill('035');
 await page.locator('#di-grind').fill('14');
 await page.getByRole('button',{name:'Adjust next brew with AI'}).tap();
 await expect(page.locator('#di-next-proposal')).toContainText('één kleine stap grover');
 await page.getByRole('button',{name:'Save brew and use for next'}).tap();
 await expect(page.locator('#di-target-grind')).toHaveValue('15');
 await expect(page.locator('#di-target-yield')).toHaveValue('36');
 await expect(page.locator('#di-target-time')).toHaveValue('0:28');
 expect(await page.evaluate(()=>state.brews.at(-1).grinder)).toBe('Calibrated grinder');
});

test('coffee coach sends a public query separately and uses matching older records in the answer',async({page})=>{
 await open(page);
 await page.evaluate(()=>{
  localStorage.setItem('scc_ai_on','1');setAiProv('anthropic');
  document.getElementById('ai-key').value='sk-ant-synthetic-context-key';saveKey();
  state.brews.push({id:'old-deep',title:'Chelchele comparison',method:'aeropress',beanId:state.beans[0].id,
   notes:'my private tasting marker',ts:10});
  const original=window.fetch;window.scopeCalls=[];
  window.fetch=(url,options)=>{
   if(!String(url).includes('api.anthropic.com'))return original(url,options);
   const body=JSON.parse(options.body);window.scopeCalls.push(body);
   return Promise.resolve(Response.json(body.tools?{content:[
    {type:'text',text:'Grind affects flow.',citations:[{type:'web_search_result_location',url:'https://example.org/flow',title:'Flow study'}]}
   ]}:{content:[{type:'text',text:'{"answer":"Je eerdere meting is het beste startpunt."}'}]}));
  };
  BrewWorkspace.openCoach();
 });
 await page.locator('#ws-ai-question').fill('Waarom liep mijn Chelchele anders? Geef ook een bron.');
 await page.locator('#ws-ai-send').tap();
 await expect(page.locator('#ws-ai-answer')).toContainText('eerdere meting');
 await expect(page.locator('#ws-ai-answer a')).toHaveAttribute('href','https://example.org/flow');
 const calls=await page.evaluate(()=>window.scopeCalls);
 expect(calls).toHaveLength(2);
 expect(JSON.stringify(calls[0])).not.toMatch(/Chelchele|private tasting marker/);
 expect(JSON.stringify(calls[1])).toContain('my private tasting marker');
});

test('filter uses comparable recorded grind settings and saves actual grind separately from the plan',async({page})=>{
 await open(page);
 await page.evaluate(()=>{
  const bean=state.beans[0];
  state.gear=[{id:'right',name:'Filter grinder',kind:'grinder',category:'filter'}];
  state.methods.find(m=>m.id==='v60').gear=['right'];
  const previous={beanId:bean.id,method:'v60',dose:15,yield:250,time:'2:40',ts:Date.now()};
  state.brews.push({...previous,id:'grind-good',grind:'24',grinder:'Filter grinder',cup:'goed'},
   {...previous,id:'wrong-grinder',grind:'8',grinder:'Other grinder',ts:previous.ts+1},
   {...previous,id:'unverified-grind',grind:'99',grinder:'Filter grinder',grindMeasured:false,ts:previous.ts+2});
  openForm('v60',bean.id);
 });
 await page.locator('#pcard-recipe .pc-head').tap();
 await page.locator('#f-dose').fill('15');
 await page.locator('#f-yield').fill('250');
 await expect(page.locator('#f-grind-reference')).toContainText('24 · Filter grinder · 2:40');
 await page.locator('#f-grind').fill('25');
 await page.locator('#pcard-log .pc-head').tap();
 await page.locator('#f-grind-used').fill('26');
 await page.locator('#page-form [onclick="saveBrew()"]').tap();
 await expect(page.locator('#all-list').getByText(/grind 26 on Filter grinder/)).toBeVisible();
 await page.evaluate(()=>openDetail(state.brews.at(-1).id));
 await expect(page.locator('#detail-body')).toContainText('grind used26');
 await expect(page.locator('#detail-body')).toContainText('planned grind25');
 expect(await page.evaluate(()=>state.brews.at(-1))).toMatchObject({grind:'26',grindTarget:'25',grindMeasured:true,grinder:'Filter grinder'});
});

test('the empty AeroPress keeps the modern drawing while the timer stays disabled',async({page})=>{
 await open(page);
 await page.evaluate(()=>openForm('aeropress',state.beans[0].id));
 await page.locator('#pcard-recipe .pc-head').tap();
 await page.locator('#pc-clear-steps').tap();
 await expect(page.locator('#pc-art #inline-ap-tek')).toBeVisible();
 await expect(page.locator('#pc-time')).toHaveText('0:00');
 await expect(page.locator('#pc-btn')).toBeDisabled();
 await page.locator('#pc-add-step').tap();
 await expect(page.locator('#pc-art #inline-ap-tek')).toBeVisible();
 await expect(page.locator('#pc-btn')).toBeEnabled();
});

test('a new bean uses a comparable roast, process and variety as a starting reference',async({page})=>{
 await open(page);
 const result=await page.evaluate(()=>{
  const bean={id:'new-filter-bean',name:'New washed coffee',roast:'light',process:'washed',variety:'Bourbon'};
  state.beans.push(bean,{...bean,id:'old-washed'},{...bean,id:'other-variety',variety:'Geisha'},{...bean,id:'other-process',process:'natural'});
  state.gear=[{id:'filter-mill',name:'Filter mill',kind:'grinder',category:'filter'}];
  const brew={method:'v60',grinder:'Filter mill',dose:15,yield:250,ts:100};
  state.brews.push({...brew,id:'match',beanId:'old-washed',grind:'22'},
   {...brew,id:'wrong-variety',beanId:'other-variety',grind:'98',ts:200},
   {...brew,id:'wrong-process',beanId:'other-process',grind:'7',ts:300});
  openForm('v60',bean.id);
  return grindStart(bean,'v60');
 });
 expect(result).toMatchObject({stand:'22',bron:'zelfde soort'});
});

test('correcting a measured grind keeps the brew ID and brewing again records a linked attempt',async({page})=>{
 await open(page);
 await page.evaluate(()=>{
  const bean=state.beans[0];
  state.brews=[{id:'filter-original',beanId:bean.id,method:'v60',title:'V60 reference',dose:15,yield:250,time:'2:45',
    ratio:16.7,grind:'24',grindMeasured:true,grindTarget:'23',score:8,notes:'reference',ts:Date.now()-4000}];
 });
 await page.locator('#nav [data-p="brews"]').tap();
 await page.locator('#all-list [data-id="filter-original"]').tap();
 await page.locator('#page-detail').getByRole('button',{name:'Edit',exact:true}).tap();
 await page.locator('#f-grind-used').fill('25');
 await page.getByRole('button',{name:'save correction'}).tap();
 await expect(page.locator('#page-detail')).toBeVisible();
 await expect(page.locator('#page-detail')).toContainText('25');
 expect(await page.evaluate(()=>state.brews.map(({id,grind,grindTarget})=>({id,grind,grindTarget}))))
  .toEqual([{id:'filter-original',grind:'25',grindTarget:'23'}]);
 await page.locator('#page-detail').getByRole('button',{name:'Brew again'}).tap();
 await expect(page.locator('#f-grind')).toHaveValue('25');
 await expect(page.locator('#f-grind-used')).toHaveValue('');
 await page.evaluate(()=>{pcOpen.log=true;renderCards();});
 await page.locator('#f-grind-used').fill('26');
 await page.locator('#f-save').tap();
 expect(await page.evaluate(()=>state.brews.map(({id,grind,previousBrewId})=>({id,grind,previousBrewId}))))
  .toEqual([{id:'filter-original',grind:'25',previousBrewId:undefined},
   {id:expect.not.stringMatching('filter-original'),grind:'26',previousBrewId:'filter-original'}]);
 const stored=await page.evaluate(async()=>{await saveQueue;return (await idbGet(IDB_KEY)).brews;});
 expect(stored).toHaveLength(2);
 expect(stored.at(-1)).toMatchObject({previousBrewId:'filter-original',grind:'26'});
 await page.locator('#all-list [data-ws="brew"]').first().tap();
 await expect(page.getByRole('button',{name:'Previous brew · 25'})).toBeVisible();
});

test('correcting an espresso attempt keeps its shot and updates the matching journey measurement',async({page})=>{
 await open(page);
 await page.evaluate(()=>{
  const bean=state.beans[0], ts=Date.now()-1000;
  state.brews=[{id:'espresso-original',beanId:bean.id,method:'espresso',dialIn:true,score:0,grind:'3',
    dose:18,yield:36,time:'0:29',shot:{full:29},ts}];
  state.dialLog={[bean.id+'|espresso']:[{ts,g:'3',d:18,y:36,t:'0:29'}]};
 });
 await page.locator('#nav [data-p="brews"]').tap();
 await page.locator('#all-list [data-id="espresso-original"]').tap();
 await page.getByRole('button',{name:'Edit',exact:true}).tap();
 await page.locator('#f-grind-used').fill('4');
 await page.getByRole('button',{name:'save correction'}).tap();
 await expect(page.locator('#page-detail')).toBeVisible();
 const corrected=await page.evaluate(()=>({record:state.brews[0],log:Object.values(state.dialLog)[0]}));
 expect(corrected.record).toMatchObject({id:'espresso-original',dialIn:true,score:0,grind:'4',shot:{full:29}});
 expect(corrected.log).toHaveLength(1);
 expect(corrected.log[0].g).toBe('4');
});

test('My brews cards use the method drawing and tint and the detail actions fit on mobile',async({page})=>{
 await open(page);
 await page.setViewportSize({width:320,height:680});
 await page.evaluate(()=>{
  const bean=state.beans[0];
  state.brews=[
   {id:'aeropress-art',beanId:bean.id,beans:'El Vergel Gesha washed',method:'aeropress',dose:15,yield:225,time:'2:10',ts:Date.now()},
   {id:'v60-art',beanId:bean.id,beans:'Ethiopia Guji',method:'v60',dose:18,yield:300,time:'3:42',ts:Date.now()-4000},
  ];
 });
 await page.locator('#nav [data-p="brews"]').tap();
 const aero=page.locator('[data-id="aeropress-art"]');
 const v60=page.locator('[data-id="v60-art"]');
 await expect(aero.locator('img')).toHaveAttribute('src','m-aeropress.png');
 await expect(v60.locator('img')).toHaveAttribute('src','m-v60.png');
 for(const [card,tint] of [[aero,'--aeropress'],[v60,'--v60']]){
  const expected=await page.evaluate(token=>{
   const element=document.createElement('span');
   element.style.backgroundColor='var('+token+')';
   document.body.append(element);
   const color=getComputedStyle(element).backgroundColor;
   element.remove();
   return color;
  },tint);
  await expect(card).toHaveCSS('background-color',expected);
 }
 await aero.tap();
 const detail=page.locator('#page-detail');
 await expect(detail.getByRole('heading',{name:'El Vergel Gesha washed'})).toBeVisible();
 await expect(detail.locator('.brew-detail-meta')).toHaveText('aeropress');
 const repeat=detail.getByRole('button',{name:'Brew again'});
 const titleBox=await detail.locator('.brew-detail-top').boundingBox();
 const repeatBox=await repeat.boundingBox();
 expect(repeatBox.y).toBeGreaterThan(titleBox.y+titleBox.height);
 expect(repeatBox.width).toBeGreaterThan(220);
 expect(await detail.locator('.screen').evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
 await repeat.tap();
 await expect(page.locator('#page-form')).toBeVisible();
});
