import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { Editor } from '../worker/index.js';
import { repository } from '../src/review.ts';
import { parseIssue } from '../tools/review.mjs';
import { pendingFor, publish } from '../src/publication.ts';

const origin = 'https://redactie.example.workers.dev';
const draft = {
  path:'public/inhoud/studies/geloof/deel-1.html', line:2, date:'2026-12-29', revision:'',
  old:'<p>Lees.</p>', replacement:'<p>Lees rustig.</p>', editor:'42', requestId:crypto.randomUUID()
};

test('Alleen expliciet ingeplande voorstellen van de aangemelde redacteur worden verstuurd',()=>{
  assert.equal(pendingFor(draft,'42'),true);
  assert.equal(pendingFor(draft,'12'),false);
  assert.equal(pendingFor({...draft,number:123},'42'),false);
  assert.equal(pendingFor({...draft,requestId:undefined},'42'),false);
  assert.equal(pendingFor({...draft,editor:undefined},''),false);
});

function setup(t, userId=42) {
  const values = new Map();
  const storage = {
    get:async k=>values.get(k), put:async (k,v)=>values.set(k,v), delete:async k=>values.delete(k),
    getAlarm:async()=>null, setAlarm:async()=>{},
    transaction:async fn=>fn(storage)
  };
  const env = {
    ORIGIN:origin, EDITOR_IDS:'12, 42', CLIENT_ID:'test', CLIENT_SECRET:'secret',
    ASSETS:{fetch:async url=>{
      if (url === origin+'/catalogus.json') {
        return Response.json({themes:[{subjects:[{parts:[{path:draft.path.slice(7),title:'Geloof'}]}]}]});
      }
      assert.equal(url,origin+draft.path.slice(6));
      return new Response('<h1>Geloof</h1>\n'+draft.old);
    }}
  };
  const editor = new Editor({storage},env);
  env.EDITORS = {idFromName:id=>id,get:()=>({fetch:(url,init)=>editor.fetch(new Request(url,init))})};
  const issues = [];
  let cookie = '';
  let challenge;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if (url === 'https://github.com/login/oauth/access_token') {
      const body = JSON.parse(options.body);
      assert.equal(body.client_secret,'secret');
      assert.equal(Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body.code_verifier))).toString('base64url'),challenge);
      return Response.json({access_token:'private-token',expires_in:3600});
    }
    assert.equal(options.headers.Authorization,'Bearer private-token');
    if (url === 'https://api.github.com/user') return Response.json({id:userId});
    assert.equal(url,'https://api.github.com/repos/'+repository+'/issues');
    issues.push(JSON.parse(options.body));
    return new Response('{"number":123}',{status:201});
  });
  function call(path,body,from=origin) {
    return worker.fetch(new Request(origin+'/api/'+path,{
      method:body ? 'POST' : 'GET',headers:{Cookie:cookie,Origin:from,'Content-Type':'application/json'},
      body:body && JSON.stringify(body)
    }),env);
  }
  async function login() {
    const start = await call('login');
    const query = new URL(start.headers.get('Location')).searchParams;
    challenge = query.get('code_challenge');
    cookie = start.headers.get('Set-Cookie').split(';')[0];
    const response = await call('callback?code=abc&state='+query.get('state'));
    const session = response.headers.getSetCookie().find(c=>c.startsWith('__Host-berea='));
    cookie = session?.split(';')[0] ?? '';
    return response;
  }
  return {call,login,env,issues,storage};
}

test('Alleen toegelaten gebruikers met een geldige sessie en dezelfde herkomst kunnen publiceren',async t=>{
  const {call,login,env,issues} = setup(t);
  assert.equal((await call('issues',draft)).status,401);
  assert.equal((await call('callback?state=bad&code=x')).status,303);
  assert.equal(globalThis.fetch.mock.callCount(),0);
  const response = await login();
  assert.match(response.headers.get('Set-Cookie'),/Secure; HttpOnly; SameSite=Lax/);
  const session = await call('session');
  assert.equal(session.headers.get('Cache-Control'),'no-store');
  assert.deepEqual(await session.json(),{id:'42'});
  assert.equal((await call('issues',draft,'https://example.org')).status,403);
  assert.equal((await call('issues',{...draft,editor:'12'})).status,400);
  env.EDITOR_IDS = '12';
  assert.equal((await call('issues',draft)).status,401);
  env.EDITOR_IDS = '42';
  await call('logout',{});
  assert.equal((await call('session')).status,401);
  assert.equal(issues.length,0);
});

test('Een onbekend GitHub-account krijgt geen sessie',async t=>{
  const {login,call} = setup(t,99);
  assert.equal((await login()).headers.get('Location'),'/?login=denied');
  assert.equal((await call('session')).status,401);
});

test('Een voorstel wordt één keer aangemaakt met de vertrouwde titel en het bestaande formaat',async t=>{
  const {call,login,issues} = setup(t);
  await login();
  for (const change of [{path:'../private'},{old:'<p>Anders</p>'},{line:3},{replacement:'<p><script>x</script></p>'},
    {date:'2026-01-01\n@all'},{revision:'evil'}]) {
    assert.equal((await call('issues',{...draft,...change})).status,422);
  }
  assert.equal(issues.length,0);
  assert.equal((await call('issues',{...draft,title:'Spam',labels:['admin']})).status,201);
  assert.deepEqual(await (await call('issues',draft)).json(),{number:123});
  assert.equal(issues.length,1);
  assert.deepEqual(Object.keys(issues[0]).sort(),['body','title']);
  assert.match(issues[0].title,/Geloof/);
  assert.deepEqual(parseIssue({state:'open',...issues[0]}),{path:draft.path,old:draft.old,replacement:draft.replacement});
});

test('Een onderbroken GitHub-verzoek wordt niet dubbel verzonden',async t=>{
  const {call,login} = setup(t);
  await login();
  globalThis.fetch.mock.mockImplementation(async ()=>{throw Error('timeout');});
  assert.equal((await call('issues',draft)).status,503);
  assert.equal((await call('issues',draft)).status,409);
  assert.equal(globalThis.fetch.mock.callCount(),3);
});

test('De browser accepteert alleen een bevestigd issuenummer',async t=>{
  const send = t.mock.method(globalThis,'fetch',async (path,options)=>{
    assert.equal(path,'/api/issues');
    assert.equal(options.method,'POST');
    assert.equal(options.mode,'same-origin');
    assert.deepEqual(JSON.parse(options.body),draft);
    return Response.json({number:123});
  });
  assert.equal(await publish(draft),123);
  for (const [status,expected] of [[401,'login'],[409,'unknown'],[422,'invalid'],[429,'blocked'],[200,'unknown']]) {
    send.mock.mockImplementation(async()=>Response.json({number:'123'},{status}));
    assert.equal(await publish(draft),expected);
  }
  send.mock.mockImplementation(async()=>{throw Error('offline');});
  assert.equal(await publish(draft),'unknown');
});
