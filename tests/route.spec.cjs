const{test,expect}=require('@playwright/test');
// Route (25-11): boon -> brew -> dial-in of pour coach. Omni vraagt de weg, vorige keuze bovenaan.
async function open(page,maak){
 await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
 await page.route('https://api.openai.com/**',r=>r.abort());
 if(maak)await page.addInitScript(maak);
 await page.goto('/',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>currentPage==='home'&&typeof BrewWorkspace!=='undefined');
}
const zet=()=>{if(localStorage.getItem('rtTest'))return;localStorage.setItem('rtTest','1');
 localStorage.setItem('scc_state',JSON.stringify({methods:[
   {id:'espresso',name:'Espresso',family:'espresso',on:true},{id:'v60',name:'V60',family:'filter',on:true},{id:'aeropress',name:'AeroPress',family:'filter',on:true}],
  beans:[{id:'omni',name:'Guji omni',inStock:true,fam:'both',roast:'light'},
   {id:'esp',name:'Brazil',inStock:true,fam:'espresso'},
   {id:'fil',name:'Kenya',inStock:true,fam:'filter'},
   {id:'twee',name:'Duo',inStock:true,methods:['v60','aeropress']}],
  brews:[{id:'b1',method:'espresso',beanId:'omni',dose:18,yield:45,grind:'11',ts:Date.now()-86400000}],gear:[]}));};

test('omni bean asks the way, last choice on top, espresso lands on dial-in prefilled from the last shot',async({page})=>{
 await open(page,zet);
 await page.evaluate(()=>brewBean('omni'));
 const pop=page.locator('#route-pop');
 await expect(pop).toBeVisible();
 await expect(pop.locator('.route-knop')).toHaveCount(3);
 await expect(pop).toContainText('last time 18 g → 45 g');
 await expect(pop).toContainText('light roast');
 // kies V60: naar het formulier, en die keuze komt de volgende keer bovenaan
 await pop.locator('.route-knop[data-m="v60"]').tap();
 await expect(pop).toBeHidden();
 await expect(page.locator('#page-form')).toBeVisible();
 expect(await page.evaluate(()=>beanById('omni').lastMethod)).toBe('v60');
 await page.evaluate(()=>{go('home');brewBean('omni');});
 await expect(pop.locator('.route-knop').first()).toHaveAttribute('data-m','v60');
 // espresso: dial-in met dosis, yield en maalstand van het vorige shot met deze boon
 await pop.locator('.route-knop[data-m="espresso"]').tap();
 await expect(page.locator('#page-dialin')).toBeVisible();
 await page.waitForFunction(()=>document.getElementById('di-yield').value==='45');
 expect(await page.evaluate(()=>[document.getElementById('di-dose').value,document.getElementById('di-grind').value,formBean])).toEqual(['18','11','omni']);
});

test('a bean preference never replaces an explicitly selected brewing method',async({page})=>{
 await open(page,zet);
 await page.evaluate(()=>{
  const bean=beanById('omni');
  bean.method='espresso';
  bean.methods=['espresso','aeropress','v60'];
 });
 for(const [method,label] of [['aeropress','AeroPress'],['v60','V60'],['espresso','Espresso']]){
  await page.locator('#nav [data-p="home"]').tap();
  await page.locator('#page-home [data-ws="new-brew"]').tap();
  await page.locator('#choosebean-list .bean-card',{hasText:'Guji omni'}).tap();
  await page.locator('#route-pop [data-m="'+method+'"]').tap();
  if(method==='espresso'){
   await expect(page.locator('#page-dialin')).toBeVisible();
   await expect(page.locator('#di-methods .sel')).toContainText(label);
   await expect(page.locator('#di-beans .sel')).toHaveText('Guji omni');
  }else{
   await expect(page.locator('#page-form')).toBeVisible();
   await expect(page.locator('#form-methods .sel')).toContainText(label);
   await expect(page.locator('#form-beans .sel')).toHaveText('Guji omni');
   expect(await page.evaluate(()=>pc.mid)).toBe(method);
  }
  expect(await page.evaluate(()=>[formMethod,formBean])).toEqual([method,'omni']);
 }
});

test('espresso and filter beans go straight on; two own methods ask; switch off skips the question',async({page})=>{
 await open(page,zet);
 await page.evaluate(()=>brewBean('esp'));
 await expect(page.locator('#page-dialin')).toBeVisible();
 await expect(page.locator('#route-pop')).toBeHidden();
 await page.evaluate(()=>{go('home');brewBean('fil');});
 await expect(page.locator('#page-form')).toBeVisible();
 await expect(page.locator('#route-pop')).toBeHidden();
 await page.evaluate(()=>{go('home');brewBean('twee');});
 await expect(page.locator('#route-pop .route-knop')).toHaveCount(2);
 await page.evaluate(()=>{routeWeg();toggleFeature('route');go('home');brewBean('omni');});
 await expect(page.locator('#route-pop')).toBeHidden();
 await expect(page.locator('#page-dialin')).toBeVisible();
});

test('one Brews tab: five tabs, my brews and brew ideas, last choice remembered',async({page})=>{
 await open(page,zet);
 await expect(page.locator('#nav [data-p]:visible')).toHaveCount(5); // feed alleen met vlag social
 await expect(page.locator('#nav')).toContainText('Home');
 await page.locator('#nav [data-p="brews"]').tap();
 await expect(page.locator('#page-brews')).toBeVisible();
 await page.locator('#page-brews [data-ws="brews-kant"][data-value="ideas"]').tap();
 await expect(page.locator('#page-recipes')).toBeVisible();
 await expect(page.locator('#nav [data-p="brews"]')).toHaveClass(/on/);
 await expect(page.locator('#page-recipes [data-ws="brews-kant"][data-value="ideas"]')).toHaveClass(/selected/);
 await page.locator('#nav [data-p="home"]').tap();
 await page.locator('#nav [data-p="brews"]').tap();
 await expect(page.locator('#page-recipes')).toBeVisible();   // onthouden: brew ideas
 await page.locator('#page-recipes [data-ws="brews-kant"][data-value="my"]').tap();
 await expect(page.locator('#page-brews')).toBeVisible();
});


test('switching brew methods starts fresh with the same bean and keeps the original back destination',async({page})=>{
 await open(page,zet);
 await page.evaluate(()=>{
  state.features.smartdefaults=false;
  state.methods.find(m=>m.id==='espresso').gear=['machine'];
  state.methods.find(m=>m.id==='v60').gear=['dripper'];
  state.gear=[{id:'machine',kind:'brewer',name:'Test espresso machine',category:'espresso'},{id:'dripper',kind:'brewer',name:'Test V60',category:'filter'}];
 });
 await page.locator('#page-home [data-ws="new-brew"]').tap();
 await page.locator('#choosebean-list .bean-card',{hasText:'Guji omni'}).tap();
 await page.locator('#route-pop [data-m="v60"]').tap();
 await expect(page.locator('#form-beans .sel')).toHaveText('Guji omni');
 await expect(page.locator('#f-brewer')).toHaveValue('Test V60');
 await page.locator('#f-title').fill('Draft title');
 const count=await page.evaluate(()=>state.brews.length);
 await page.locator('#form-methods [data-method="espresso"]').tap();
 await expect(page.locator('#page-dialin')).toBeVisible();
 await expect(page.locator('#di-beans .sel')).toHaveText('Guji omni');
 await expect(page.locator('#di-methods .sel')).toHaveAttribute('data-method','espresso');
 await expect(page.locator('#di-title')).toHaveValue('');
 await expect(page.locator('#di-gear')).toHaveText('Test espresso machine');
 await expect(page.locator('#di-clock-card')).toBeVisible();
 await page.locator('#di-title').fill('Shot draft');
 await page.locator('#di-dose').fill('19');
 await page.locator('#di-methods [data-method="aeropress"]').tap();
 await expect(page.locator('#page-form')).toBeVisible();
 await expect(page.locator('#form-methods .sel')).toHaveAttribute('data-method','aeropress');
 await expect(page.locator('#form-beans .sel')).toHaveText('Guji omni');
 await expect(page.locator('#f-title')).toHaveValue('');
 expect(await page.evaluate(()=>[pc.mid,state.brews.length])).toEqual(['aeropress',count]);
 await page.locator('#page-form').getByRole('button',{name:'Cancel'}).tap();
 await expect(page.locator('#page-choosebean')).toBeVisible();
});

test('moka pot and Senseo use their own compact brew steps without pour or shot timers',async({page})=>{
 await open(page);
 await page.evaluate(()=>beginBrew('perculator',state.beans[0].id));
 await expect(page.locator('#bloom-field')).toBeHidden();
 await expect(page.locator('#filter-extra')).toBeHidden();
 await expect(page.locator('#pc-stack')).toBeHidden();
 await expect(page.locator('#fb-dose')).toBeVisible();
 await expect(page.locator('#fb-compact summary')).toBeVisible();
 await page.locator('#fb-compact summary').tap();
 await expect(page.locator('#compact-steps li')).toHaveCount(3);
 await page.locator('#form-methods [data-method="senseo"]').tap();
 await expect(page.locator('#page-form')).toBeVisible();
 await expect(page.locator('#form-methods .sel')).toHaveAttribute('data-method','senseo');
 await expect(page.locator('#f-gear-lbl')).toHaveText('machine');
 await expect(page.locator('#fb-dose')).toBeHidden();
 await expect(page.locator('#fb-ratio')).toBeHidden();
 await expect(page.locator('#fb-grind')).toBeHidden();
 await expect(page.locator('#f-yield-label')).toHaveText('water (g)');
});
