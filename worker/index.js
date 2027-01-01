import { issueFields, paragraphPattern, repository, studyPath, validMarkup } from '../src/review.ts';
import { desk, deskAccess } from './redactie.js';

const sessionAge = 8 * 3600;
const githubApi = 'https://api.github.com/';
const sessionName = '__Host-berea';
const loginName = '__Host-login';
const random = () => crypto.randomUUID().replaceAll('-','') + crypto.randomUUID().replaceAll('-','');

function cookie(name, value, seconds) {
  return `${name}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Lax`;
}

function redirect(location, cookies) {
  const headers = new Headers({location, 'Referrer-Policy':'no-referrer'});
  for (const value of cookies) headers.append('Set-Cookie',value);
  return new Response(null,{status:303,headers});
}

function result(status, data = {}) {
  return Response.json(data,{status});
}

async function github(path, token, body, method = body ? 'POST' : 'GET') {
  return fetch(githubApi+path,{
    method, redirect:'manual', signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+token, Accept:'application/vnd.github+json', 'X-GitHub-Api-Version':'2026-03-10',
      'Content-Type':'application/json', 'User-Agent':'Berea-review'},
    body:body && JSON.stringify(body)
  });
}

async function login(env,returnToDesk) {
  const state = random();
  const verifier = random();
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
  const query = new URLSearchParams({
    client_id:env.CLIENT_ID, redirect_uri:env.ORIGIN+'/api/callback', state,
    code_challenge:challenge, code_challenge_method:'S256'
  });
  return redirect('https://github.com/login/oauth/authorize?'+query,
    [cookie(loginName,state+'.'+verifier+(returnToDesk ? '.redactie' : ''),600)]);
}

function approved(env, id) {
  return /^[1-9]\d{0,15}$/.test(id) && env.EDITOR_IDS.split(',').map(s=>s.trim()).includes(id);
}

async function callback(env, query, cookies) {
  const clear = cookie(loginName,'',0);
  const [state,verifier,destination] = cookies.get(loginName)?.split('.') ?? [];
  if (!state || !verifier || state !== query.get('state') || !query.get('code')) {
    return redirect('/?login=failed',[clear]);
  }
  const response = await fetch('https://github.com/login/oauth/access_token',{
    method:'POST', redirect:'manual', signal:AbortSignal.timeout(10000),
    headers:{Accept:'application/json','Content-Type':'application/json'},
    body:JSON.stringify({client_id:env.CLIENT_ID,client_secret:env.CLIENT_SECRET,
      code:query.get('code'),code_verifier:verifier,redirect_uri:env.ORIGIN+'/api/callback'})
  });
  const auth = response.ok && await response.json();
  if (!auth.access_token) return redirect('/?login=failed',[clear]);
  const user = await github('user',auth.access_token);
  const account = user.ok && await user.json();
  const id = String(account.id);
  if (!approved(env,id)) return redirect('/?login=denied',[clear]);

  const key = id+'.'+random();
  const seconds = Math.min(auth.expires_in || sessionAge,sessionAge);
  const stored = await editor(env,id).fetch(env.ORIGIN+'/session',{
    method:'POST',body:JSON.stringify({key,token:auth.access_token,expires:Date.now()+seconds*1000})
  });
  if (!stored.ok) return result(503);
  return redirect(destination === 'redactie' ? '/?redactie' : '/',[clear,cookie(sessionName,key,seconds)]);
}

function editor(env,id) {
  return env.EDITORS.get(env.EDITORS.idFromName(id));
}

async function route(request,env) {
  const url = new URL(request.url);
  if (url.pathname === '/') {
    const page = await env.ASSETS.fetch(url.origin+'/index.html');
    const output = new Response(page.body,page);
    output.headers.set('Content-Security-Policy',"frame-ancestors 'none'");
    return output;
  }
  if (url.origin !== env.ORIGIN || url.protocol !== 'https:' || !env.EDITOR_IDS ||
      !env.CLIENT_ID || !env.CLIENT_SECRET) return result(403);
  const cookies = readCookies(request);
  const action = request.method+' '+url.pathname;
  if (action === 'GET /api/login') return login(env,url.searchParams.has('redactie'));
  if (action === 'GET /api/callback') return callback(env,url.searchParams,cookies);
  if (!['GET /api/session','GET /api/redactie','GET /api/redactie/batch','GET /api/redactie/preview','GET /api/redactie/publication'].includes(action)) {
    if (!['POST /api/logout','POST /api/issues','POST /api/redactie'].includes(action) ||
        request.headers.get('Origin') !== env.ORIGIN ||
        request.headers.get('Content-Type') !== 'application/json') return result(403);
  }
  const key = cookies.get(sessionName) ?? '';
  const id = key.split('.')[0];
  if (!approved(env,id) || !/^\d+\.[a-f0-9]{64}$/.test(key)) return result(401);
  if (action === 'POST /api/issues' && Number(request.headers.get('Content-Length')) > 60000) return result(413);
  if (action === 'POST /api/redactie' && Number(request.headers.get('Content-Length')) > 3072) return result(413);
  return editor(env,id).fetch(request);
}

function readCookies(request) {
  return new Map((request.headers.get('Cookie') ?? '').split(/; */).map(c=>c.split('=')));
}

export default {
  async fetch(request,env) {
    let response;
    try {
      response = await route(request,env);
    } catch {
      response = result(503);
    }
    const output = new Response(response.body,response);
    output.headers.set('Cache-Control','no-store');
    output.headers.set('X-Content-Type-Options','nosniff');
    return output;
  }
};

// Build the issue from the deployed study. The browser supplies only the edit and its location.
async function proposal(env, data) {
  const {path,line,old,replacement,date,revision} = data;
  if (typeof path !== 'string' || !path.startsWith('public/') || !studyPath.test(path.slice('public/'.length))
    || !Number.isSafeInteger(line) || line < 1 || typeof old !== 'string' || typeof replacement !== 'string'
    || old === replacement || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || typeof revision !== 'string' || (revision && !/^[a-f0-9]{40}$/.test(revision))) return null;
  const asset = path.slice('public'.length);
  const catalog = await (await env.ASSETS.fetch(env.ORIGIN+'/catalogus.json')).json();
  const study = catalog.themes.flatMap(t=>t.subjects).flatMap(s=>s.parts).find(p=>'/'+p.path === asset);
  if (!study) return null;
  const page = await env.ASSETS.fetch(env.ORIGIN+asset);
  if (!page.ok) throw Error();
  const source = await page.text();
  const matches = Array.from(source.matchAll(paragraphPattern)).filter(m=>m[0] === old);
  if (matches.length !== 1 || source.slice(0,matches[0].index).split('\n').length !== line) return null;
  const html = data.html === true;
  if (!validMarkup(old,replacement,html)) return null;
  return issueFields({title:study.title,path,line,date,revision,old,replacement,html});
}

// One SQLite-backed Durable Object per approved account serializes claims across tabs and devices.
export class Editor {
  constructor(ctx,env) {
    this.storage = ctx.storage;
    this.env = env;
  }

  async alarm() {
    const sessions = await this.storage.list({prefix:'session:'});
    for (const [name,session] of sessions) {
      if (session.expires <= Date.now()) await this.storage.delete(name);
    }
    if (sessions.size) await this.storage.setAlarm(Date.now()+3600000);
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    // Internal only. All reviewers use the same object, independent of their session.
    if (path === '/preview') {
      // Bridge the interval between a dispatch and its appearance in GitHub Actions.
      const reserved = await this.storage.transaction(async txn=>{
        if ((await txn.get('previewAfter') ?? 0) > Date.now()) return true;
        if (request.method === 'POST') await txn.put('previewAfter',Date.now()+30000);
        return false;
      });
      return result(200,reserved);
    }
    if (path === '/approvals') {
      const {numbers,hash} = await request.json();
      const keys = numbers.map(number=>'approval:'+number);
      if (hash === undefined) {
        const saved = await this.storage.get(keys);
        return result(200,keys.map(key=>saved.get(key) ?? null));
      }
      if (hash === null) await this.storage.delete(keys[0]);
      else await this.storage.put(keys[0],hash);
      return result(200);
    }
    if (path === '/session') {
      const {key,token,expires} = await request.json();
      if (await this.storage.getAlarm() === null) await this.storage.setAlarm(expires);
      await this.storage.put('session:'+key,{token,expires});
      return result(200);
    }
    const key = readCookies(request).get(sessionName);
    const session = await this.storage.get('session:'+key);
    if (!session || session.expires <= Date.now()) return result(401);
    const id = key.split('.')[0];
    const reviewer = deskAccess(this.env,id);
    if (path === '/api/session') return result(200,reviewer ? {id,reviewer} : {id});
    if (path === '/api/redactie' || path === '/api/redactie/batch' || path === '/api/redactie/preview' || path === '/api/redactie/publication') {
      if (!reviewer) return result(403);
      const shared = async (route,data) => {
        const response = await editor(this.env,'approvals').fetch(this.env.ORIGIN+route,{
          method:data ? 'POST' : 'GET',body:JSON.stringify(data)
        });
        if (!response.ok) throw Error();
        return response.json();
      };
      return desk(request,(path,body,method)=>github(path,session.token,body,method),shared);
    }
    if (path === '/api/logout') {
      await this.storage.delete('session:'+key);
      return new Response(null,{headers:{'Set-Cookie':cookie(sessionName,'',0)}});
    }
    const raw = await request.text();
    if (raw.length > 60000) return result(413);
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return result(400);
    }
    if (data?.editor !== id || typeof data.requestId !== 'string'
      || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data.requestId)) return result(400);
    const name = 'issue:'+data.requestId;
    const previous = await this.storage.get(name);
    if (previous) return previous.number ? result(200,previous) : result(409);
    const fields = await proposal(this.env,data);
    if (!fields) return result(422);

    // Asset reads may interleave. Claim atomically before making the external POST.
    const claimed = await this.storage.transaction(async txn=>{
      if (await txn.get(name)) return false;
      await txn.put(name,{pending:true});
      return true;
    });
    if (!claimed) return result(409);
    const response = await github('repos/'+repository+'/issues',session.token,fields);
    if ([401,403,422,429].includes(response.status)) {
      await this.storage.delete(name);
      if (response.status === 401) await this.storage.delete('session:'+key);
      return result(response.status);
    }
    if (response.status !== 201) return result(409);
    const {number} = await response.json();
    if (!Number.isSafeInteger(number) || number <= 0) return result(409);
    await this.storage.put(name,{number});
    return result(201,{number});
  }
}
