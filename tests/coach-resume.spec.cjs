const {test,expect}=require('@playwright/test');

async function open(page){
  await page.route('https://fonts.googleapis.com/**',route=>route.fulfill({contentType:'text/css',body:''}));
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#page-home')).toBeVisible();
}

test('Home coach suggests a method and hands the approved plan to the appropriate brew screen',async({page})=>{
  await open(page);
  await page.evaluate(()=>{
    const bean=state.beans[0];
    Object.assign(bean,{regions:[{land:'jamaica',i:0}],notes:'cupping 27 Nov 2026\nFlavours: jasmine',roasternotes:'pear',roast:'light'});
    state.gear=[{id:'filter-grinder',name:'Filter grinder',kind:'grinder',category:'filter'}];
    state.methods.find(m=>m.id==='v60').gear=['filter-grinder'];
    state.brews.push({id:'calibrated-v60',beanId:bean.id,method:'v60',dose:15,yield:250,grinder:'Filter grinder',grind:'24',grindMeasured:true,ts:Date.now()});
    localStorage.setItem('scc_ai_on','1');
    setAiProv('openai');document.getElementById('ai-key').value='sk-synthetic-coach-key-12345678901234567890';saveKey();
    const fetchOriginal=window.fetch;
    window.coachCalls=[];
    window.fetch=(url,options)=>{
      if(!String(url).includes('api.openai.com'))return fetchOriginal(url,options);
      const body=JSON.parse(options.body);
      window.coachCalls.push(body);
      const espresso=body.messages.at(-1).content.includes('deze boon en methode');
      const recipe=espresso?
        {name:'Sweet shot',methodId:'espresso',beanId:bean.id,dose:18,output:38,temperature:93,grind:'fijn',targetGrind:'999',tasteGoal:'zoeter',
          steps:[{seconds:0,action:'shot',text:'Start de shot'},{seconds:28,action:'stop',grams:38,text:'Stop bij 38 g'}]}:
        {name:'Jasmine cup',methodId:'v60',beanId:bean.id,dose:15,output:250,temperature:94,grind:'medium-fijn',targetGrind:'24',
          grinder:'Filter grinder',tasteGoal:'jasmijn',filter:'V60 paper',explanation:'Percolatie voor helderheid',
          steps:[{seconds:0,action:'bloom',grams:45,text:'Bevochtig het bed'},{seconds:45,action:'giet',grams:250,text:'Giet tot 250 g'},
            {seconds:120,action:'doorloop',text:'Laat doorlopen'}]};
      return Promise.resolve(Response.json({choices:[{message:{content:JSON.stringify({answer:'Probeer dit recept.',recipe})}}]}));
    };
  });
  const id=await page.evaluate(()=>state.beans[0].id);
  const homeCoach=page.locator('#page-home [data-ws="coach"]');
  await homeCoach.tap();
  await page.locator('#ws-ai-bean').selectOption(id);
  await page.locator('#ws-ai-recommend').tap();
  const recipe=page.locator('#ws-ai-recipe');
  await expect(recipe).toContainText(/Recommended method · v60/i);
  await expect(recipe).toContainText('24 on Filter grinder');
  await expect(recipe).toContainText('V60 paper');
  const query=await page.evaluate(()=>JSON.stringify(window.coachCalls.at(-1)));
  for(const term of ['Blue Mountain','Flavours: jasmine','pear','percolatie of immersie'])expect(query).toContain(term);
  const counts=await page.evaluate(()=>[state.recipes.length,state.brews.length]);
  await recipe.getByRole('button',{name:'Brew this recipe'}).tap();
  await expect(page.locator('#page-form')).toBeVisible();
  await expect(page.locator('#pc-brew-goal')).toHaveValue('jasmijn');
  await expect(page.locator('#f-dose')).toHaveValue('15');
  await expect(page.locator('#f-yield')).toHaveValue('250');
  await expect(page.locator('#f-grind')).toHaveValue('24');
  expect(await page.evaluate(()=>[state.recipes.length,state.brews.length])).toEqual(counts);
  await page.evaluate(()=>goBack());
  await expect(page.locator('#page-assistant')).toBeVisible();
  await page.locator('#ws-ai-method').selectOption('espresso');
  await page.locator('#ws-ai-recommend').tap();
  await expect(recipe).toContainText('Sweet shot');
  await expect(recipe).not.toContainText('999');
  await recipe.getByRole('button',{name:'Brew this recipe'}).tap();
  await expect(page.locator('#page-dialin')).toBeVisible();
  await expect(page.locator('#di-brew-goal')).toHaveValue('zoeter');
  await expect(page.locator('#di-target-yield')).toHaveValue('38');
  await expect(page.locator('#di-yield')).toHaveValue('');
  await expect(page.locator('#di-target-grind')).toHaveValue('fijn');
  await expect(page.locator('#di-grind')).toHaveValue('');
});

async function swipeBack(page){
  await page.evaluate(()=>{
    const phone=document.querySelector('.phone');
    const touch=(x,y)=>new Touch({identifier:1,target:phone,clientX:x,clientY:y});
    phone.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[touch(18,100)]}));
    phone.dispatchEvent(new TouchEvent('touchend',{bubbles:true,changedTouches:[touch(155,105)]}));
  });
}
test('Back and swipe return one view and restore bean and cupping drafts after reload',async({page})=>{
  await open(page);
  await page.locator('#page-home [data-ws="new-bean"]').tap();
  await page.locator('#b-name').fill('Unfinished bean');
  await page.locator('#b-notes').fill('remember this note');
  await page.locator('#b-roast').getByText('light',{exact:true}).tap();
  await page.reload({waitUntil:'domcontentloaded'});
  await expect(page.locator('#page-beanform')).toBeVisible();
  await expect(page.locator('#b-name')).toHaveValue('Unfinished bean');
  await expect(page.locator('#b-roast .sel')).toHaveText('light');
  await page.locator('#page-beanform .form-head button').tap();
  await expect(page.locator('#page-home')).toBeVisible();
  await page.locator('#page-home [data-ws="new-bean"]').tap();
  await expect(page.locator('#b-notes')).toHaveValue('remember this note');
  await swipeBack(page);
  await expect(page.locator('#page-home')).toBeVisible();

  await page.locator('#nav [data-p="learn"]').tap();
  await page.locator('#cupping-card').tap();
  const cup=page.locator('#cupping-body');
  await cup.getByRole('button',{name:'Log a past cupping'}).tap();
  await cup.locator('[data-bean]').first().tap();
  await cup.getByRole('button',{name:'Add tasting results'}).tap();
  await cup.getByLabel('Tasting notes').fill('orange blossom');
  await cup.getByText('Taste wheel',{exact:true}).tap();
  await cup.getByRole('button',{name:'floral',exact:true}).tap();
  await cup.getByRole('button',{name:'jasmine',exact:true}).tap();
  await page.reload({waitUntil:'domcontentloaded'});
  await expect(cup.getByLabel('Tasting notes')).toHaveValue('orange blossom');
  await expect(cup.getByRole('button',{name:'jasmine',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.locator('#page-cupping .form-head button').tap();
  await expect(cup.getByRole('button',{name:'Add tasting results'})).toBeVisible();
  await cup.getByRole('button',{name:'Add tasting results'}).tap();
  await expect(cup.getByLabel('Tasting notes')).toHaveValue('orange blossom');
  await swipeBack(page);
  await expect(cup.getByRole('button',{name:'Add tasting results'})).toBeVisible();
  await swipeBack(page);
  await expect(cup.getByRole('button',{name:'Log a past cupping'})).toBeVisible();
  await swipeBack(page);
  await expect(page.locator('#page-learn')).toBeVisible();
});
