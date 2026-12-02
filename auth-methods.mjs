const providers={
 google:{issuer:['https://accounts.google.com','accounts.google.com'],
  authorize:'https://accounts.google.com/o/oauth2/v2/auth',token:'https://oauth2.googleapis.com/token',keys:'https://www.googleapis.com/oauth2/v3/certs'},
 apple:{issuer:['https://appleid.apple.com'],
  authorize:'https://appleid.apple.com/auth/authorize',token:'https://appleid.apple.com/auth/token',keys:'https://appleid.apple.com/auth/keys'}
};
const enc=new TextEncoder(),dec=new TextDecoder();
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const duration=10*60*1000;
const emailFormat=/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;
const isEmail=value=>typeof value==='string'&&value.length<=254&&emailFormat.test(value);
const authHeaders={'Cache-Control':'no-store','Referrer-Policy':'no-referrer'};
const digest=async value=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value)));
const hex=bytes=>Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
const hash=async value=>hex(await digest(value));
const clean=value=>typeof value==='string'?value.trim():'';
const failure='Sign-in could not be verified. Start again.';
const random=b64=>b64.enc(crypto.getRandomValues(new Uint8Array(32)));
const credentials=(env,provider)=>({
 id:clean(env[provider.toUpperCase()+'_CLIENT_ID']),
 secret:clean(env[provider.toUpperCase()+'_CLIENT_SECRET'])
});
function available(env,provider){
 if(provider==='email')return !!(env.EMAIL?.send&&isEmail(clean(env.AUTH_EMAIL_FROM))&&clean(env.EMAIL_LOGIN_KEY).length>=32);
 const {id,secret}=credentials(env,provider);return !!(id&&secret);
}
function providerCookie(provider,value,maxAge){
 return `__Host-lb_oauth_${provider}=${value}; HttpOnly; Secure; Path=/; SameSite=${provider==='apple'?'None':'Lax'}; Max-Age=${maxAge}`;
}
function result(status,cookies=[]){
 const headers=new Headers({...authHeaders,Location:'/?signin='+status});
 for(const cookie of cookies)headers.append('Set-Cookie',cookie);
 return new Response(null,{status:303,headers});
}
async function complete(env,api,{provider,subject,session_hash,create_account}){
 let account=await env.DB.prepare('SELECT u.* FROM auth_identities a JOIN users u ON u.id=a.user_id WHERE a.provider=? AND a.subject=?').bind(provider,subject).first();
 if(session_hash){
  const owner=await env.DB.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.locked=0').bind(session_hash,Date.now()).first();
  if(!owner||(account&&account.id!==owner.id))return {status:'link-conflict'};
  if(!account){
   try{await env.DB.prepare('INSERT INTO auth_identities(provider,subject,user_id) VALUES(?,?,?)').bind(provider,subject,owner.id).run();}
   catch{return {status:'link-conflict'};}
  }
  return {status:'linked',account:owner};
 }
 if(!account){
  if(!create_account)return {status:'missing'};
  const id=random(api.b64u);
  const handle='brew_'+hex(crypto.getRandomValues(new Uint8Array(6)));
  try{
   await env.DB.batch([
    env.DB.prepare('INSERT INTO users(id,handle,created_at) VALUES(?,?,?)').bind(id,handle,Date.now()),
    env.DB.prepare('INSERT INTO auth_identities(provider,subject,user_id) VALUES(?,?,?)').bind(provider,subject,id)
   ]);
  }catch(e){
   account=await env.DB.prepare('SELECT u.* FROM auth_identities a JOIN users u ON u.id=a.user_id WHERE a.provider=? AND a.subject=?').bind(provider,subject).first();
   if(!account)throw e;
  }
  if(!account)account={id,handle,visibility:'private'};
 }
 if(account.locked)return {status:'locked'};
 return {status:'ok',account,session:api.sessieCookie(await api.nieuweSessie(env,account.id))};
}
async function sessionForLink(request,env,api,body){
 if(body.link!==true)return null;
 const user=await api.gebruiker(request,env);
 return user?hash(api.cookie(request,'lb_s')):false;
}
async function emailCodeHash(env,id,code){
 const key=await crypto.subtle.importKey('raw',enc.encode(env.EMAIL_LOGIN_KEY.trim()),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(id+':'+code))));
}
async function emailStart(request,env,api,body,sessionHash){
 const email=clean(body.email).toLowerCase();
 if(!isEmail(email))return api.json({error:'Enter a valid email address.'},400);
 const subject=await hash(email);
 const now=Date.now(),id=random(api.b64u);
 await env.DB.prepare('DELETE FROM auth_requests WHERE expires_at<=?').bind(now).run();
 const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0');
 const stored=await env.DB.prepare(`INSERT INTO auth_requests(id,provider,subject,expires_at,secret_hash,session_hash,create_account)
 VALUES(?,'email',?,?,?,?,?)
 ON CONFLICT(subject) WHERE provider='email' DO UPDATE SET id=excluded.id,expires_at=excluded.expires_at,secret_hash=excluded.secret_hash,
 session_hash=excluded.session_hash,create_account=excluded.create_account,attempts=0
 WHERE auth_requests.expires_at<=? RETURNING id`)
 .bind(id,subject,now+duration,await emailCodeHash(env,id,code),sessionHash,body.create===true?1:0,now+duration-60000).first();
 if(!stored)return api.json({error:'Wait a minute before asking for a new code.'},429);
 try{
  await env.EMAIL.send({to:email,from:clean(env.AUTH_EMAIL_FROM),subject:'Your Lets Brew sign-in code',
   text:`Your Lets Brew code is ${code}. It expires in 10 minutes. Enter it in Lets Brew. If you did not request this code, you can ignore this email.`,
   html:`<p>Your Lets Brew code is <strong>${code}</strong>.</p><p>It expires in 10 minutes. Enter it in Lets Brew. If you did not request this code, you can ignore this email.</p>`});
 }catch{
  await env.DB.prepare('DELETE FROM auth_requests WHERE id=?').bind(id).run();
  return api.json({error:'Email delivery is temporarily unavailable.'},503);
 }
 return api.json({challenge:id});
}
async function emailVerify(request,env,api,body){
 if(!tokenPattern.test(body.challenge||'')||typeof body.code!=='string'||!/^\d{8}$/.test(body.code))
  return api.json({error:'Enter your eight-digit code.'},400);
 const session=await api.gebruiker(request,env);
 const sessionHash=session?await hash(api.cookie(request,'lb_s')):null;
 const now=Date.now();
 const attempt=await env.DB.prepare(`UPDATE auth_requests SET attempts=attempts+1
 WHERE id=? AND provider='email' AND expires_at>? AND attempts<6 AND (session_hash IS NULL OR session_hash=?)
 RETURNING id`).bind(body.challenge,now,sessionHash).first();
 const verified=attempt&&await env.DB.prepare(`DELETE FROM auth_requests WHERE id=? AND provider='email'
 AND expires_at>? AND secret_hash=? AND (session_hash IS NULL OR session_hash=?) RETURNING *`)
 .bind(body.challenge,now,await emailCodeHash(env,body.challenge,body.code),sessionHash).first();
 if(!verified)return api.json({error:'The code is incorrect or has expired.'},401);
 const done=await complete(env,api,verified);
 if(!done.account)return api.json({error:statusText(done.status),code:done.status},done.status==='missing'?404:403);
 return api.json(await api.ik(env,done.account),200,done.session?{'Set-Cookie':done.session}:{});
}
function statusText(status){
 return {'missing':'No account uses this sign-in method yet. Choose Sign up, or sign in with your passkey to add this method.',
  'locked':'This account is locked.','link-conflict':'This sign-in method could not be linked to your account.'}[status]||failure;
}
function baseOrigin(env){return clean(env.AUTH_ORIGIN)||'https://letsbrew.djez.app';}
function callback(env,provider){return baseOrigin(env)+'/api/auth/methods/'+provider+'/callback';}
async function oauthStart(env,api,provider,body,sessionHash){
 const now=Date.now(),state=random(api.b64u),browser=random(api.b64u),nonce=random(api.b64u);
 const verifier=provider==='google'?random(api.b64u):null;
 await env.DB.prepare('DELETE FROM auth_requests WHERE expires_at<=?').bind(now).run();
 await env.DB.prepare('INSERT INTO auth_requests(id,provider,expires_at,secret_hash,verifier,nonce,session_hash,create_account) VALUES(?,?,?,?,?,?,?,?)')
  .bind(state,provider,now+duration,await hash(browser),verifier,nonce,sessionHash,body.create===true?1:0).run();
 const url=new URL(providers[provider].authorize);
 url.search=new URLSearchParams({client_id:credentials(env,provider).id,redirect_uri:callback(env,provider),response_type:'code',state,nonce}).toString();
 if(provider==='google'){
  url.searchParams.set('scope','openid');
  url.searchParams.set('code_challenge',api.b64u.enc(await digest(verifier)));url.searchParams.set('code_challenge_method','S256');
 }else url.searchParams.set('response_mode','form_post');
 return api.json({url:url.href},200,{'Set-Cookie':providerCookie(provider,browser,duration/1000)});
}
async function limitedText(body,limit){
 const reader=body?.getReader();
 if(!reader)return '';
 const decoder=new TextDecoder();
 let size=0,text='';
 while(true){
  const {done,value}=await reader.read();
  if(done)return text+decoder.decode();
  size+=value.length;
  if(size>limit){await reader.cancel();throw Error(failure);}
  text+=decoder.decode(value,{stream:true});
 }
}
async function providerJson(url,init={}){
 const r=await fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok){await r.body?.cancel();throw Error(failure);}
 return JSON.parse(await limitedText(r.body,32768));
}
async function verifyIdentity(api,provider,idToken,clientId,flow){
 if(typeof idToken!=='string'||idToken.length>10000)throw Error(failure);
 const parts=idToken.split('.');
 if(parts.length!==3)throw Error(failure);
 const [head,body,sig]=parts;
 const h=JSON.parse(dec.decode(api.b64u.dec(head))),p=JSON.parse(dec.decode(api.b64u.dec(body)));
 const now=Math.floor(Date.now()/1000);
 if(h.alg!=='RS256'||typeof h.kid!=='string'||!providers[provider].issuer.includes(p.iss)||
  p.aud!==clientId||(p.azp&&p.azp!==clientId)||p.nonce!==flow.nonce||!Number.isFinite(p.exp)||p.exp<=now||
  !Number.isFinite(p.iat)||p.iat>now+60||typeof p.sub!=='string'||!p.sub||p.sub.length>255)throw Error(failure);
 const {keys}=await providerJson(providers[provider].keys);
 const jwk=Array.isArray(keys)&&keys.find(k=>k.kid===h.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));
 if(!jwk)throw Error(failure);
 const alg={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
 const key=await crypto.subtle.importKey('jwk',jwk,alg,false,['verify']);
 if(!await crypto.subtle.verify(alg,key,api.b64u.dec(sig),enc.encode(head+'.'+body)))throw Error(failure);
 return hash(p.sub);
}
async function oauthCallback(request,env,api,provider,url){
 const clear=providerCookie(provider,'',0);
 try{
  if(url.origin!==baseOrigin(env)||!available(env,provider))return result('error',[clear]);
  const query=provider==='apple'?new URLSearchParams(await limitedText(request.body,16384)):url.searchParams;
  const state=query.get('state'),code=query.get('code'),browser=api.cookie(request,'__Host-lb_oauth_'+provider);
  if(!tokenPattern.test(state||'')||!tokenPattern.test(browser||''))return result('error',[clear]);
  const flow=await env.DB.prepare(`DELETE FROM auth_requests WHERE id=? AND provider=? AND expires_at>?
   AND secret_hash=? RETURNING *`).bind(state,provider,Date.now(),await hash(browser)).first();
  if(!flow)return result('error',[clear]);
  if(query.has('error'))return result('cancelled',[clear]);
  if(!code||code.length>4096)return result('error',[clear]);
  const cred=credentials(env,provider);
  const body=new URLSearchParams({client_id:cred.id,client_secret:cred.secret,redirect_uri:callback(env,provider),
   grant_type:'authorization_code',code});
  if(flow.verifier)body.set('code_verifier',flow.verifier);
  const tokens=await providerJson(providers[provider].token,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
  const subject=await verifyIdentity(api,provider,tokens.id_token,cred.id,flow);
  const done=await complete(env,api,{...flow,subject});
  return result(done.status,done.session?[clear,done.session]:[clear]);
 }catch{return result('error',[clear]);}
}

export async function authMethodRoute(request,env,api){
 const url=new URL(request.url),suffix=url.pathname.slice('/api/auth/methods'.length);
 if(suffix===''){
  if(request.method!=='GET')return api.json({error:'Method not allowed.'},405);
  const canonical=url.origin===baseOrigin(env);
  return api.json({email:canonical&&available(env,'email'),google:canonical&&available(env,'google'),apple:canonical&&available(env,'apple')});
 }
 const match=suffix.match(/^\/(email|google|apple)\/(start|verify|callback)$/);
 if(!match)return api.json({error:'Not found.'},404);
 const [,provider,action]=match;
 const expected=action==='callback'&&provider==='google'?'GET':'POST';
 if(request.method!==expected)return api.json({error:'Method not allowed.'},405);
 if(action==='callback'&&provider!=='email'){
  if(provider==='apple'&&!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('Content-Type')||''))
   return api.json({error:'Invalid callback format.'},415);
  return oauthCallback(request,env,api,provider,url);
 }
 if(action!=='start'&&(provider!=='email'||action!=='verify'))return api.json({error:'Not found.'},404);
 if(request.headers.get('Origin')!==url.origin||url.origin!==baseOrigin(env))
  return api.json({error:'This request does not belong to the app.'},403);
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))return api.json({error:'JSON required.'},415);
 if(!available(env,provider))return api.json({error:'This sign-in method is not available yet.'},503);
 if(env.RATE_LIMITER){
  const attempt=await env.RATE_LIMITER.limit({key:'signin:'+provider+':'+action+':'+(request.headers.get('CF-Connecting-IP')||'unknown')});
  if(!attempt.success)return api.json({error:'Too many tries. Wait a minute.'},429);
 }
 let body;
 try{body=await api.leesBody(request,4096);}catch{return api.json({error:'Invalid request.'},400);}
 if(action==='verify')return emailVerify(request,env,api,body);
 const sessionHash=await sessionForLink(request,env,api,body);
 if(sessionHash===false)return api.json({error:'Sign in before linking another method.'},401);
 return provider==='email'?emailStart(request,env,api,body,sessionHash):oauthStart(env,api,provider,body,sessionHash);
}
