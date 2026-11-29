/* ---------------- account en sync (stap 1, vlag 'account') ----------------
   De telefoon blijft de bron. Bij elk opslaan krijgt een gewijzigd record een
   updatedAt, en wat verdwijnt wordt een tombstone in state.sync.tomb, zodat de
   sync het wissen doorgeeft. Dat stempelen gebeurt altijd (onzichtbaar, zodat een
   later account niets mist); inloggen, het scherm en de sync zelf zitten achter
   featOn('account'). Online (D1) staat een kopie; merge per record op updatedAt,
   laatste wint. Foto's (data:) gaan niet mee, die blijven op de telefoon. */
const ACCT_LIJST={bean:'beans',brew:'brews',gear:'gear',recipe:'recipes'};
const ACCT_MAX_REC=64*1024,ACCT_BATCH=200,ACCT_BATCH_BYTES=2*1024*1024,ACCT_TOMB_MAX=5000;
let acctFp=null,acctBezig=false,acctTimer=null,acctMelding='',acctOpnieuw=false;
const acctBytes=t=>new TextEncoder().encode(t).length;
const acctDialId=key=>String(key).replace(/\|/g,'--');
function acctSync0(){if(!state.sync||typeof state.sync!=='object')state.sync={};const s=state.sync;if(!Array.isArray(s.tomb))s.tomb=[];if(!s.dialAt||typeof s.dialAt!=='object')s.dialAt={};return s;}
function acctIngelogd(){return !!(state.sync&&state.sync.user&&state.sync.user.handle);}
// vingerafdruk zonder updatedAt; lange tekst (foto's) ingekort, dat is genoeg om een wijziging te zien
function acctVinger(o){return JSON.stringify(o,(k,v)=>k==='updatedAt'?undefined:(typeof v==='string'&&v.length>300?v.length+':'+v.slice(0,80)+v.slice(-80):v));}
function acctRecords(){
  const out=[];
  for(const [kind,veld] of Object.entries(ACCT_LIJST)){const l=state[veld];if(Array.isArray(l))for(const r of l)if(r&&r.id!=null&&BrewSecurity.identifier(String(r.id)))out.push({kind,id:String(r.id),rec:r});}
  const dl=state.dialLog&&typeof state.dialLog==='object'?state.dialLog:{};
  for(const key of Object.keys(dl))if(Array.isArray(dl[key])&&BrewSecurity.identifier(acctDialId(key)))out.push({kind:'dial',id:acctDialId(key),key,rec:dl[key]});
  return out;
}
function acctVingers(){const m=new Map();for(const x of acctRecords())m.set(x.kind+'/'+x.id,acctVinger(x.rec));return m;}
function acctAt(x){return x.kind==='dial'?(acctSync0().dialAt[x.id]||0):(x.rec.updatedAt||0);}
function acctZetAt(x,t){if(x.kind==='dial')acctSync0().dialAt[x.id]=t;else x.rec.updatedAt=t;}
/* Aangeroepen vanuit save(), vóór de kopie naar IndexedDB. */
function acctStamp(){
  if(!acctFp){acctFp=acctVingers();return;}
  const now=Date.now(),nieuw=new Map(),s=acctSync0();let veranderd=false;
  for(const x of acctRecords()){
    const k=x.kind+'/'+x.id,f=acctVinger(x.rec);nieuw.set(k,f);
    if(acctFp.get(k)!==f){acctZetAt(x,now);veranderd=true;
      const i=s.tomb.findIndex(t=>t.kind===x.kind&&t.id===x.id);if(i>=0)s.tomb.splice(i,1);}
  }
  for(const k of acctFp.keys())if(!nieuw.has(k)){
    const [kind,id]=k.split('/');veranderd=true;
    if(kind==='dial')delete s.dialAt[id];
    // ook na uitloggen, zolang dit toestel bij een account hoorde: anders komt het gewiste terug
    if((acctIngelogd()||s.lastHandle)&&!s.tomb.some(t=>t.kind===kind&&t.id===id))s.tomb.push({kind,id,at:now});
  }
  if(s.tomb.length>ACCT_TOMB_MAX)s.tomb.splice(0,s.tomb.length-ACCT_TOMB_MAX);
  acctFp=nieuw;
  if(veranderd)acctPlan();
}
function acctPlan(){
  if(!featOn('account')||!acctIngelogd())return;
  if(acctBezig){acctOpnieuw=true;return;}
  clearTimeout(acctTimer);acctTimer=setTimeout(()=>acctSync(),5000);
}
/* data:-foto's eruit voor online; bij binnenkomst de eigen foto terugzetten */
function acctZonderFotos(v,d=0){
  if(d>24)return null;
  if(typeof v==='string')return v.startsWith('data:')?null:v;
  if(Array.isArray(v))return v.map(x=>acctZonderFotos(x,d+1));
  if(v&&typeof v==='object'){const o={};for(const [k,x] of Object.entries(v))o[k]=acctZonderFotos(x,d+1);return o;}
  return v;
}
function acctMetFotos(nieuw,oud,d=0){
  if(d>24)return nieuw;
  if(nieuw===null&&typeof oud==='string'&&oud.startsWith('data:'))return oud;
  if(Array.isArray(nieuw))return nieuw.map((x,i)=>acctMetFotos(x,Array.isArray(oud)?oud[i]:undefined,d+1));
  if(nieuw&&typeof nieuw==='object'){
    const o={};for(const [k,x] of Object.entries(nieuw))o[k]=acctMetFotos(x,oud&&typeof oud==='object'?oud[k]:undefined,d+1);
    if(oud&&typeof oud==='object'&&!Array.isArray(oud))for(const [k,x] of Object.entries(oud))if(!(k in o)&&typeof x==='string'&&x.startsWith('data:'))o[k]=x;
    return o;
  }
  return nieuw;
}
/* wat de server stuurde in state zetten, alleen als het nieuwer is */
function acctToepassen(changes){
  const s=acctSync0();let n=0;
  for(const c of changes||[]){
    if(!c||typeof c.id!=='string'||!Number.isFinite(c.updatedAt))continue;
    // hier gewist en nog niet doorgegeven: een oudere versie van online mag niet terugkomen
    const ti=s.tomb.findIndex(t=>t.kind===c.kind&&t.id===c.id);
    if(ti>=0){if(s.tomb[ti].at>=c.updatedAt)continue;s.tomb.splice(ti,1);}
    try{
      if(c.kind==='dial'){
        if(!state.dialLog||typeof state.dialLog!=='object')state.dialLog={};
        const key=(c.data&&typeof c.data.key==='string')?c.data.key:Object.keys(state.dialLog).find(k=>acctDialId(k)===c.id);
        if(!key||acctDialId(key)!==c.id||(s.dialAt[c.id]||0)>=c.updatedAt)continue;
        if(c.deleted){delete state.dialLog[key];delete s.dialAt[c.id];n++;continue;}
        if(!Array.isArray(c.data.attempts))continue;
        BrewSecurity.validateImport({dialLog:{x:c.data.attempts}});
        state.dialLog[key]=c.data.attempts;s.dialAt[c.id]=c.updatedAt;n++;continue;
      }
      const veld=ACCT_LIJST[c.kind];if(!veld)continue;
      if(!Array.isArray(state[veld]))state[veld]=[];
      const lijst=state[veld],i=lijst.findIndex(r=>r&&String(r.id)===c.id),lokaal=i>=0?lijst[i]:null;
      if(lokaal&&(lokaal.updatedAt||0)>=c.updatedAt)continue;
      if(c.deleted){if(i>=0){lijst.splice(i,1);n++;}continue;}
      if(!c.data||typeof c.data!=='object'||Array.isArray(c.data))continue;
      const rec=acctMetFotos(c.data,lokaal);rec.id=c.id;rec.updatedAt=c.updatedAt;
      // een brew zonder geldige tijd: de tijd van de wijziging, anders "NaN days ago" op Home
      if(c.kind==='brew'&&!(Number.isFinite(+rec.ts)&&+rec.ts>0))rec.ts=c.updatedAt;
      BrewSecurity.validateImport({[veld]:[rec]});
      if(i>=0)lijst[i]=rec;else lijst.push(rec);n++;
    }catch(e){/* ongeldig record van de server: overslaan, de telefoon houdt het zijne */}
  }
  return n;
}
async function acctApi(path,{method='POST',body}={}){
  const r=await fetch(path,{method,credentials:'same-origin',headers:method==='GET'?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  let data=null;try{data=await r.json();}catch(e){}
  if(!r.ok){const e=new Error((data&&data.error)||('error '+r.status));e.status=r.status;throw e;}
  return data||{};
}
function acctUitgelogd(){const s=acctSync0();s.user=null;clearTimeout(acctTimer);if(typeof volg!=='undefined'){volg.me=null;volg.feed=[];volg.geladen=false;}save();try{volgNav();}catch(e){}}
/* Eén sync: alles sinds de vorige keer heen, en wat er online nieuw is terug. */
async function acctSync(handmatig){
  if(!featOn('account')||!acctIngelogd()||acctBezig||acctSwitchPending)return false;
  if(navigator.onLine===false){acctMelding='offline, will sync later';acctRender();return false;}
  acctBezig=true;acctMelding='syncing…';acctRender();
  const s=acctSync0(),merk=Date.now();
  try{
    acctStamp();
    // bestaande data zonder updatedAt: de eigen tijd van het record, anders nu
    for(const x of acctRecords())if(!acctAt(x)){
      const r=x.rec,t=x.kind==='dial'?Math.max(0,...r.map(a=>+a.ts||0)):(+r.ts||Date.parse(r.at||'')||0);
      acctZetAt(x,t>0&&t<=merk?t:merk);
    }
    const vanaf=s.sentUpTo||0,uit=[];let teGroot=0,tot=merk;
    for(const x of acctRecords())if(acctAt(x)>vanaf){
      const data=x.kind==='dial'?{key:x.key,attempts:acctZonderFotos(x.rec)}:acctZonderFotos(x.rec);
      const n=acctBytes(JSON.stringify(data));if(n>ACCT_MAX_REC){teGroot++;continue;}
      uit.push({c:{kind:x.kind,id:x.id,updatedAt:acctAt(x),data},n});
    }
    for(const t of s.tomb)if(t.at>vanaf)uit.push({c:{kind:t.kind,id:t.id,updatedAt:t.at,deleted:true},n:60});
    // in stukjes van max 200 records of 2 MB; daarna doorvragen zolang de server "more" zegt
    const stukken=[];let stuk=[],bytes=0;
    for(const u of uit){if(stuk.length&&(stuk.length>=ACCT_BATCH||bytes+u.n>ACCT_BATCH_BYTES)){stukken.push(stuk);stuk=[];bytes=0;}stuk.push(u.c);bytes+=u.n;}
    stukken.push(stuk);
    let since=s.since||0,binnen=0;
    for(let i=0;i<stukken.length||i<60;i++){
      const res=await acctApi('/api/sync',{body:{since,changes:stukken[i]||[]}});
      binnen+=acctToepassen(res.changes);acctFp=acctVingers();
      // door de server geweigerd: sentUpTo blijft ervoor staan, zodat het opnieuw mee kan
      for(const r of res.rejected||[]){const u=(stukken[i]||[]).find(c=>c.kind===r.kind&&c.id===r.id);if(u)tot=Math.min(tot,u.updatedAt-1);teGroot++;}
      since=res.now;
      if(i>=stukken.length-1&&!res.more)break;
    }
    s.since=since;s.sentUpTo=Math.max(vanaf,tot);s.last=Date.now();
    s.tomb=s.tomb.filter(t=>t.at>tot);
    acctMelding=(binnen?binnen+' change'+(binnen===1?'':'s')+' from online':'')+(teGroot?(binnen?' · ':'')+teGroot+' too big to sync':'');
    await save();
    if(handmatig)toast('✓ synced');
    if(typeof volgFotos==='function')volgFotos();
    if(s.socialUit&&!featOn('social')&&typeof volgVlagUit==='function')volgVlagUit();
    return true;
  }catch(e){
    if(e.status===401){acctMelding='signed out — sign in again to sync';acctUitgelogd();}
    else acctMelding=navigator.onLine===false?'offline, will sync later':e.status===413?e.message:'sync did not work, will try again later';
    if(handmatig)toast(acctMelding);
    return false;
  }finally{
    acctBezig=false;
    // binnengekomen records niet als eigen wijziging zien; was er tussendoor opgeslagen, dan nog een ronde
    acctFp=acctVingers();
    if(acctOpnieuw){acctOpnieuw=false;acctPlan();}
    acctRender();
  }
}
/* ---- passkeys ---- */
const acctB64={
  enc(buf){const b=new Uint8Array(buf);let s='';for(const x of b)s+=String.fromCharCode(x);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');},
  dec(str){const s=atob(str.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-str.length%4)%4));return Uint8Array.from(s,c=>c.charCodeAt(0));}
};
function acctKan(){return !!(window.PublicKeyCredential&&navigator.credentials&&window.isSecureContext);}
function acctNaInloggen(user){
  const s=acctSync0();
  // een ander account op deze telefoon: online begint dan bij nul
  if(s.lastHandle!==user.handle){s.since=0;s.sentUpTo=0;s.tomb=[];s.fotos={};}
  s.user={handle:user.handle,visibility:user.visibility||'private'};s.lastHandle=user.handle;s.later=false;
  if(typeof volg!=='undefined'){volg.me=null;volg.fout='';volg.geladen=false;volg.feed=[];}
  save();acctRender();acctSync();
  if(typeof acctMeHaal==='function')acctMeHaal();
}
async function acctLogin(){
  if(!acctKan()){toast('Face ID sign-in is not available in this browser');return;}
  try{
    const o=await acctApi('/api/auth/login/options',{body:{}});
    const pk=o.publicKey;
    const cred=await navigator.credentials.get({publicKey:{challenge:acctB64.dec(pk.challenge),rpId:pk.rpId,timeout:pk.timeout,userVerification:pk.userVerification,allowCredentials:[]}});
    if(!cred)return;
    const r=cred.response;
    const res=await acctApi('/api/auth/login/verify',{body:{credential:{id:cred.id,rawId:acctB64.enc(cred.rawId),type:cred.type,response:{clientDataJSON:acctB64.enc(r.clientDataJSON),authenticatorData:acctB64.enc(r.authenticatorData),signature:acctB64.enc(r.signature),userHandle:r.userHandle?acctB64.enc(r.userHandle):null}}}});
    acctNaInloggen(res.user);toast('✓ signed in as '+res.user.handle);
  }catch(e){
    if(e&&e.name==='NotAllowedError'){acctMelding='no passkey picked. New here? Create an account below.';acctNieuw=true;acctRender();return;}
    toast(e&&e.message?e.message:'sign-in did not work');
  }
}
let acctNieuw=false;
async function acctRegister(){
  if(!acctKan()){toast('Face ID sign-in is not available in this browser');return;}
  const inp=document.getElementById('acct-handle');
  const handle=((inp&&inp.value)||'').trim().toLowerCase();
  if(!/^[a-z0-9_]{3,20}$/.test(handle)){toast('pick a name of 3 to 20 letters, digits or _');return;}
  try{
    const o=await acctApi('/api/auth/register/options',{body:{handle}});
    const pk=o.publicKey;
    const cred=await navigator.credentials.create({publicKey:{...pk,challenge:acctB64.dec(pk.challenge),user:{...pk.user,id:acctB64.dec(pk.user.id)}}});
    if(!cred)return;
    const r=cred.response;
    const res=await acctApi('/api/auth/register/verify',{body:{credential:{id:cred.id,rawId:acctB64.enc(cred.rawId),type:cred.type,response:{clientDataJSON:acctB64.enc(r.clientDataJSON),attestationObject:acctB64.enc(r.attestationObject)}}}});
    acctNieuw=false;acctNaInloggen(res.user);toast('✓ account made: '+res.user.handle);
  }catch(e){
    if(e&&e.name==='NotAllowedError'){toast('cancelled');return;}
    toast(e&&e.message?e.message:'that did not work');
  }
}
async function acctLogout(){
  try{await acctApi('/api/auth/logout',{body:{}});}catch(e){}
  acctMelding='';acctUitgelogd();acctRender();toast('signed out. everything stays on this phone');
}
async function acctWis(){
  if(!acctIngelogd())return;
  if(!confirm('Delete your account and everything online? Your beans and brews stay on this phone.'))return;
  if(!confirm('Sure? This cannot be undone.'))return;
  try{
    await acctApi('/api/account',{method:'DELETE'});
    state.sync={tomb:[],dialAt:{}};acctMelding='';save();acctRender();
    toast('account deleted. remove the passkey in Settings → Passwords too');
  }catch(e){toast(e&&e.message?e.message:'deleting did not work. try again when online');}
}
function acctLater(){acctSync0().later=true;save();acctRender();}
function acctWanneer(t){
  if(!t)return 'not yet';
  const s=Math.round((Date.now()-t)/1000);
  if(s<60)return 'just now';if(s<3600)return Math.round(s/60)+' min ago';
  if(s<86400)return Math.round(s/3600)+' h ago';
  return new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
}
const acctInitialResult=new URL(location.href).searchParams.get('signin');
let acctSwitchPending=!!acctInitialResult;
let acctMethods=null,acctMethodsPending=false,acctChoice='',acctEmailChallenge='',acctEmail='',acctMethodBusy=false,acctLink=false;
const acctResultText={
  missing:'No account uses this method. Choose Sign up, or use your passkey to link it.',
  cancelled:'Sign-in cancelled.',
  locked:'This account is locked.',
  'link-conflict':'This method could not be linked. Check whether it already belongs to another account.',
  error:'Sign-in could not be verified. Try again.'
};
function acctFetchMethods(){
  if(acctMethods||acctMethodsPending)return;
  acctMethodsPending=true;
  acctApi('/api/auth/methods',{method:'GET'}).then(data=>{acctMethods=data;})
    .catch(()=>{acctMethods={};}).finally(()=>{acctMethodsPending=false;acctRender();});
}
function acctMethodMode(mode){
  if(acctMethodBusy)return;
  acctChoice=mode;acctEmailChallenge='';acctEmail='';acctMelding='';
  if(mode!=='link')acctLink=false;
  acctRender();
}
function acctCancelLink(){acctMethodMode('');}
function acctLinkMethods(){acctLink=true;acctChoice='link';acctEmailChallenge='';acctMelding='';acctRender();}
function acctChooseEmail(){
  if(acctMethodBusy||!acctMethods?.email)return;
  acctChoice=acctLink?'link-email':acctChoice==='signup'?'signup-email':'email';
  acctMelding='';acctRender();document.getElementById('acct-email')?.focus();
}
async function acctMethodStart(provider){
  if(acctMethodBusy||!acctMethods?.[provider])return;
  if(provider==='email'){
    const field=document.getElementById('acct-email');
    if(!field?.reportValidity())return;
    acctEmail=field.value.trim();
  }
  acctMethodBusy=true;acctMelding='';
  const create=acctChoice.startsWith('signup');
  try{
    const data=await acctApi('/api/auth/methods/'+provider+'/start',{body:{create,link:acctLink,email:provider==='email'?acctEmail:undefined}});
    if(provider==='email')acctEmailChallenge=data.challenge;
    else{
      const url=new URL(data.url);
      if(url.origin!==(provider==='google'?'https://accounts.google.com':'https://appleid.apple.com'))throw Error('Invalid sign-in destination.');
      location.assign(url.href);return;
    }
  }catch(e){acctMelding=e.message;}
  finally{acctMethodBusy=false;acctRender();}
  if(acctEmailChallenge)document.getElementById('acct-email-code')?.focus();
}
async function acctUseNewSession(user){
  const previous=acctSync0().lastHandle;
  if(previous&&previous!==user.handle&&
      !confirm('Sync the beans and brews on this device with '+user.handle+'? This device was previously linked to '+previous+'.')){
    await acctApi('/api/auth/logout',{body:{}}).catch(()=>{});
    acctUitgelogd();
    return false;
  }
  acctChoice='';acctEmailChallenge='';acctEmail='';acctMelding='';acctLink=false;acctSwitchPending=false;
  acctNaInloggen(user);
  return true;
}
async function acctConfirmCode(){
  if(acctMethodBusy||!acctEmailChallenge)return;
  const field=document.getElementById('acct-email-code');
  if(!field?.reportValidity())return;
  const code=field.value.trim();
  acctMethodBusy=true;
  try{
    const data=await acctApi('/api/auth/methods/email/verify',{body:{challenge:acctEmailChallenge,code}});
    if(acctLink){acctLink=false;acctChoice='';acctEmailChallenge='';acctMelding='Email connected to your account.';}
    else if(await acctUseNewSession(data.user))toast('Signed in as '+data.user.handle);
  }catch(e){acctMelding=e.message;}
  finally{acctMethodBusy=false;acctRender();}
}
async function acctHandleAuthResult(){
  if(!acctInitialResult)return;
  const url=new URL(location.href);url.searchParams.delete('signin');history.replaceState(history.state,'',url);
  if(acctInitialResult==='ok'){
    try{
      const data=await acctApi('/api/auth/me',{method:'GET'});
      if(data.user&&await acctUseNewSession(data.user))toast('Signed in as '+data.user.handle);
    }catch{acctMelding='Sign-in could not be completed. Try again.';}
  }else acctMelding=acctInitialResult==='linked'?'Sign-in method connected.':acctResultText[acctInitialResult]||acctResultText.error;
  acctSwitchPending=false;acctRender();
}
function acctSignInPanel(){
  acctFetchMethods();
  const signup=acctChoice.startsWith('signup');
  const title=acctLink?'Add a sign-in method':signup?'Start your coffee notebook':'Back to your brews';
  const button=(provider,label,action)=>'<button type="button" class="profile-btn auth-provider" '+(acctMethodBusy||!acctMethods?.[provider]?'disabled ':'')+'onclick="'+action+'">'+label+'</button>';
  const email=acctChoice.endsWith('email');
  const back=acctLink?"acctMethodMode('')":signup?"acctMethodMode('signup')":"acctMethodMode('')";
  let fields='';
  if(email&&acctEmailChallenge){
    fields='<form class="auth-fields" onsubmit="event.preventDefault();acctConfirmCode()">'+
      '<p>Check your inbox for an eight-digit code.</p><label for="acct-email-code">Sign-in code</label>'+
      '<input id="acct-email-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" maxlength="8" required>'+
      '<button type="submit" class="profile-btn auth-primary" '+(acctMethodBusy?'disabled':'')+'>Verify code</button></form>';
  }else if(email){
    fields=`<form class="auth-fields" onsubmit="event.preventDefault();acctMethodStart('email')">`+
      '<label for="acct-email">Email address</label><input id="acct-email" type="email" autocomplete="email" required maxlength="254" value="'+esc(acctEmail)+'">'+
      '<button type="submit" class="profile-btn auth-primary" '+(acctMethodBusy?'disabled':'')+'>Send sign-in code</button></form>';
  }else{
    fields='<div class="auth-methods">'+button('email','Continue with email','acctChooseEmail()')+
      button('google','Continue with Google',"acctMethodStart('google')")+
      button('apple','Continue with Apple',"acctMethodStart('apple')")+'</div>';
    if(acctMethods&&Object.keys(acctMethods).filter(key=>acctMethods[key]).length<3)
      fields+='<p class="set-d">Some sign-in methods are still being set up.</p>';
  }
  const switcher=email?'<button type="button" class="auth-text-btn" onclick="'+back+'">Choose another method</button>':
    !acctLink?`<button type="button" class="auth-text-btn" onclick="acctMethodMode('${signup?'':'signup'}')">${signup?'Back to sign in':'New here? Sign up'}</button>`:
      '<button type="button" class="auth-text-btn" onclick="acctCancelLink()">Back to account</button>';
  return '<section class="auth-panel"><img class="auth-brand" src="logo.png" alt="Lets Brew">'+
    '<h2 class="hand">'+title+'</h2><p>'+(acctLink?'Use this method on your existing Lets Brew account.':'Keep your beans and brews with you across devices.')+'</p>'+
    fields+switcher+(acctMelding?'<p class="auth-feedback" role="status">'+esc(acctMelding)+'</p>':'')+'</section>';
}
const ACCT_PRIVACY='<b>what is online:</b> a copy of your beans, brews, gear, own recipes and dial-in attempts. Photos stay on this phone, unless you turn on follow & feed: then a smaller copy goes online for the people who may see it; photos already online stay there until you delete the bean or brew, or your account. '+
  '<b>where:</b> Cloudflare, in the EU. '+
  '<b>private:</b> price and your own notes are never shown to anyone else — also not later, when you share. Your sign-in method verifies access to your private account. '+
  '<b>delete:</b> the button below removes your account and everything online at once. This phone keeps its own copy.';
function acctRender(){
  const card=document.getElementById('acct-card');if(!card)return;
  const aan=featOn('account');card.style.display=aan?'block':'none';
  try{renderSetGroot();setWaarden();}catch(e){}
  const body=document.getElementById('acct-body');if(!aan||!body)return;
  const s=state.sync||{};
  // niet ingelogd: de rij staat open, inloggen is dan het enige wat hier te doen is
  if(!acctIngelogd())card.classList.add('open');
  // de vlag gaat uit met een knop onderaan (hij staat niet meer in de lijst met functies)
  const uit='<button class="profile-btn acct-uit" onclick="toggleFeature(\'account\')">turn off account &amp; sync</button>';
  if(acctIngelogd()){
    body.innerHTML='<div class="acct-wie">signed in as <b class="hand">'+esc(s.user.handle)+'</b></div>'+
      '<div class="set-d" id="acct-status">last sync: '+esc(acctWanneer(s.last))+(acctMelding?' · '+esc(acctMelding):'')+'</div>'+
      '<button class="profile-btn acct-hoofd" id="acct-sync" onclick="acctSync(true)"'+(acctBezig?' disabled':'')+'>sync now</button>'+
      '<div class="set-d acct-privacy">'+ACCT_PRIVACY+'</div>'+
      (acctLink?acctSignInPanel():'<button class="profile-btn" onclick="acctLinkMethods()">add a sign-in method</button>')+
      '<button class="profile-btn" onclick="acctLogout()">sign out on this phone</button>'+
      '<button class="profile-btn acct-wis" id="acct-wis" onclick="acctWis()">delete account and everything online</button>'+uit;
    return;
  }
  if(s.later&&!acctNieuw){
    body.innerHTML='<div class="set-d">not signed in. Everything stays on this phone.</div>'+
      '<button class="profile-btn" onclick="acctSync0().later=false;acctRender()">sign in</button>'+uit;
    return;
  }
  body.innerHTML=acctSignInPanel()+
    '<div class="auth-passkey"><button class="profile-btn acct-hoofd" id="acct-login" onclick="acctLogin()">Sign in with a passkey</button>'+
    (acctNieuw?'<div class="field"><label for="acct-handle">Pick an account name</label><input id="acct-handle" autocomplete="username webauthn" autocapitalize="none" spellcheck="false" maxlength="20" placeholder="e.g. jesse_brews"></div>'+
      '<button class="profile-btn" id="acct-maak" onclick="acctRegister()">Create account with a passkey</button>':
      '<button class="profile-btn" id="acct-nieuw" onclick="acctNieuw=true;acctRender()">Create a passkey account</button>')+
    '</div><button class="profile-btn acct-later" onclick="acctNieuw=false;acctLater()">not now, keep it on this phone</button>'+
    '<details class="auth-privacy"><summary>Privacy</summary><div class="set-d acct-privacy">'+ACCT_PRIVACY+'</div></details>'+uit;
}
/* bij openen: vingerafdrukken vastleggen en, als je ingelogd bent, meteen syncen */
function acctStart(){
  if(!acctFp)acctFp=acctVingers();
  if(acctInitialResult)return;
  if(featOn('account')&&acctIngelogd()){acctSync();if(typeof acctMeHaal==='function')acctMeHaal();}
}
window.addEventListener('online',()=>{if(featOn('account')&&acctIngelogd())acctSync();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&featOn('account')&&acctIngelogd()&&Date.now()-((state.sync||{}).last||0)>60000)acctSync();});
