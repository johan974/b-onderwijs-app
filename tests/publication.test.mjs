import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { Editor } from '../worker/index.js';
import { issueFields, issueHash, previewLabel, repository, testSite } from '../src/review.ts';
import { approvedChange, approvedHashes, parseIssue } from '../tools/review.mjs';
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

function mockStorage() {
  const values = new Map();
  const storage = {
    get:async k=>Array.isArray(k) ? new Map(k.map(key=>[key,values.get(key)])) : values.get(k),
    put:async (k,v)=>values.set(k,v), delete:async k=>values.delete(k),
    getAlarm:async()=>null, setAlarm:async()=>{},
    transaction:async fn=>fn(storage)
  };
  return storage;
}

function setup(t, userId=42, api) {
  const storage = mockStorage();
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
  const editor = new Editor({storage:mockStorage()},env);
  const other = new Editor({storage:mockStorage()},env);
  const approvals = new Editor({storage},env);
  env.EDITORS = {idFromName:id=>id,get:id=>({fetch:(url,init)=>{
    const request = new Request(url,init);
    assert.equal(['/approvals','/preview'].includes(new URL(request.url).pathname),id === 'approvals');
    if (id === 'approvals') return approvals.fetch(request);
    return (id === '12' ? other : editor).fetch(request);
  }})};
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
    if (url.startsWith(testSite+'catalogus.json?')) {
      assert.equal(options.headers,undefined);
      return api(url,options);
    }
    assert.equal(options.headers.Authorization,'Bearer private-token');
    if (url === 'https://api.github.com/user') return Response.json({id:userId});
    if (api) return api(url,options);
    assert.equal(url,'https://api.github.com/repos/'+repository+'/issues');
    issues.push(JSON.parse(options.body));
    return new Response('{"number":123}',{status:201});
  });
  function call(path,body,from=origin, session=cookie) {
    return worker.fetch(new Request(origin+'/api/'+path,{
      method:body ? 'POST' : 'GET',headers:{Cookie:session,Origin:from,'Content-Type':'application/json'},
      body:body && JSON.stringify(body)
    }),env);
  }
  async function login(path='login',account=userId) {
    userId = account;
    const start = await call(path);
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

test('Aanmelden vanaf de ster keert terug bij Redactie zonder vrije doorverwijzing',async t=>{
  const {login,env,call} = setup(t);
  env.REVIEWER_IDS = '42';
  const reply = await login('login?redactie&next=https://example.org');
  assert.equal(reply.headers.get('Location'),'/?redactie');
  const current = await call('session');
  assert.deepEqual(await current.json(),{id:'42',reviewer:true});
  await call('logout',{});
  assert.equal((await call('redactie')).status,401);
});

const proposal = {
  ...issueFields({...draft,title:'Geloof'}),number:12,state:'open',
  labels:[{name:'taal'}],user:{login:'auteur'}
};
const ready = {...proposal,labels:[{name:previewLabel}]};
const apiRoot = 'https://api.github.com/repos/'+repository+'/';
const previewRuns = apiRoot+'actions/workflows/review.yml/runs?';

async function reviewSetup(t) {
  const head = 'a'.repeat(40);
  const base = 'b'.repeat(40);
  const pr = {
    number:72,id:'PR_72',isDraft:true,headRefName:'feature/review-69-70-71',headRefOid:head,baseRefOid:base,
    isCrossRepository:false,headRepository:{nameWithOwner:repository},author:{__typename:'Bot',login:'github-actions'},
    mergeable:'MERGEABLE',mergeStateStatus:'DRAFT',reviewDecision:null,
    commits:{nodes:[{commit:{statusCheckRollup:null}}]}
  };
  const run = {id:100,status:'completed',conclusion:'success',head_sha:base};
  const deploy = {name:'preview / deploy',conclusion:'success',steps:[{name:'Testversie '+head,conclusion:'success'}]};
  const state = {
    pr,run,deploy,revision:head,permission:'WRITE',pushes:[],open:[pr],readyState:'CLEAN',merged:true
  };
  const writes = [];
  const {call,env,login} = setup(t,42,(url,options)=>{
    if (url.startsWith(testSite)) return state.pagesError ?? Response.json({revision:state.revision});
    if (url === 'https://api.github.com/graphql') {
      const {query,variables} = JSON.parse(options.body);
      if (query.startsWith('query')) {
        if (state.graphError) return state.graphError.clone();
        return Response.json({data:{repository:{viewerPermission:state.permission,
          pullRequests:{pageInfo:{hasNextPage:false},nodes:state.open}}}});
      }
      assert.match(query,/markPullRequestReadyForReview/);
      assert.deepEqual(variables,{id:pr.id});
      writes.push('ready');
      pr.isDraft = false;
      pr.mergeStateStatus = state.readyState;
      return Response.json({data:{markPullRequestReadyForReview:{pullRequest:pr}}});
    }
    if (url.startsWith(previewRuns)) return Response.json({workflow_runs:[run]});
    if (url.startsWith(apiRoot+'actions/workflows/build.yml/runs?')) return Response.json({workflow_runs:state.pushes});
    if (url.startsWith(apiRoot+'compare/')) return Response.json({behind_by:0,status:'ahead'});
    if (url === apiRoot+'actions/runs/100/jobs') return state.jobsError ?? Response.json({jobs:[deploy]});
    if (url === apiRoot+'pulls/72/merge' && options.method === 'PUT') {
      writes.push(JSON.parse(options.body));
      return Response.json({merged:state.merged});
    }
    throw Error('Onverwachte GitHub-aanvraag');
  });
  env.REVIEWER_IDS = '42';
  await login();
  const status = async ()=> (await call('redactie/publication')).json();
  const confirm = {action:'publish',number:72,sha:head,base,draft:true};
  const merge = (changes={})=>call('redactie',{...confirm,...changes});
  return {state,pr,head,base,writes,status,merge};
}

test('Publiceer haalt de bevestigde concept-PR uit concept en voegt uitsluitend de geteste SHA samen',async t=>{
  const {status,merge,writes,head,base} = await reviewSetup(t);
  assert.deepEqual(await status(),{ready:true,number:72,sha:head,base,draft:true,run:100,branch:'feature/review-69-70-71'});
  assert.deepEqual(await (await merge()).json(),{merged:true});
  assert.deepEqual(writes,['ready',{sha:head,merge_method:'merge'}]);
  assert.equal((await merge()).status,409);
  assert.equal(writes.length,2);
});

test('Een mislukte, verouderde of onbevestigde testversie kan nooit worden gepubliceerd',async t=>{
  const {status,merge,writes,state,pr} = await reviewSetup(t);
  for (const [object,key,value] of [
    [state,'open',[]],[pr,'headRefName','feature/anders'],[pr,'isCrossRepository',true],
    [pr,'author',{__typename:'User',login:'auteur'}],[state,'permission','READ'],
    [state.run,'conclusion','failure'],[state.run,'status','in_progress'],[state.run,'head_sha','c'.repeat(40)],
    [state,'revision','d'.repeat(40)],[state.deploy,'conclusion','failure'],[state.deploy,'steps',[]],
    [pr,'mergeable','CONFLICTING'],[pr,'reviewDecision','CHANGES_REQUESTED'],
    [pr,'commits',{nodes:[{commit:{statusCheckRollup:{state:'FAILURE'}}}]}]
  ]) {
    const saved = object[key];
    object[key] = value;
    const result = await status();
    assert.equal(result.ready,false,key);
    assert.ok(result.message);
    assert.equal((await merge()).status,409,key);
    object[key] = saved;
  }
  assert.equal((await merge({number:99})).status,409);
  assert.equal((await merge({sha:'c'.repeat(40)})).status,409);
  assert.equal((await merge({base:'c'.repeat(40)})).status,409);
  assert.equal((await merge({number:'72/merge'})).status,400);
  assert.deepEqual(writes,[]);
});

test('Een ontbrekend GitHub-recht toont de bouw en de mislukte controle, zonder publicatie',async t=>{
  const {state,status,merge,writes} = await reviewSetup(t);
  state.graphError = Response.json({
    errors:[{type:'FORBIDDEN',path:['repository','pullRequests','nodes',0,'commits','nodes',0,'commit','statusCheckRollup'],message:'private-token'}],
    data:{repository:{viewerPermission:'WRITE',pullRequests:{pageInfo:{hasNextPage:false},nodes:state.open}}}
  });
  const result = await status();
  assert.equal(result.ready,false);
  assert.equal(result.run,100);
  assert.match(result.message,/testbouw geslaagd/i);
  assert.match(result.message,/Checks en Commit statuses/);
  assert.doesNotMatch(result.message,/private-token/);
  assert.equal((await merge()).status,409);
  assert.deepEqual(writes,[]);
  state.graphError = null;
  assert.equal((await status()).ready,true);
});

test('Vernieuwen onderscheidt de testsite, de sessie en de publicatiestappen',async t=>{
  const {state,status,writes} = await reviewSetup(t);
  state.pagesError = new Response('private-token',{status:404});
  const pages = await status();
  assert.equal(pages.ready,false);
  assert.match(pages.message,/testsite.*404/);
  assert.doesNotMatch(pages.message,/private-token/);
  state.pagesError = null;
  state.graphError = new Response(null,{status:401});
  assert.match((await status()).message,/opnieuw aan/);
  state.graphError = null;
  state.jobsError = new Response(null,{status:403});
  const jobs = await status();
  assert.equal(jobs.ready,false);
  assert.match(jobs.message,/stappen.*403/);
  assert.deepEqual(writes,[]);
});

test('GitHub kan na Ready for review nog goedkeuring vereisen',async t=>{
  const {state,merge,writes,status} = await reviewSetup(t);
  state.readyState = 'BLOCKED';
  assert.equal((await merge()).status,409);
  assert.equal((await status()).ready,false);
  assert.deepEqual(writes,['ready']);
});

test('Na een handmatige push telt de geslaagde publicatie van de nieuwe commit',async t=>{
  const {state,pr,head,merge,status,writes} = await reviewSetup(t);
  pr.isDraft = false;
  pr.mergeStateStatus = 'CLEAN';
  state.pushes = [{...state.run,head_sha:head}];
  state.deploy.name = 'pages / deploy';
  assert.equal((await status()).ready,true);
  state.merged = false;
  assert.equal((await merge({draft:false})).status,409);
  assert.deepEqual(writes,[{sha:head,merge_method:'merge'}]);
});

test('Een zichtbaar redactiescherm of geraden ID verleent geen beheerrechten',async t=>{
  const {call,login,env} = setup(t);
  const preview = {action:'preview',selection:[{number:12,hash:'0'.repeat(64)}]};
  assert.equal((await call('redactie')).status,401);
  env.REVIEWER_IDS = '42';
  assert.equal((await call('redactie',preview,origin,'__Host-berea=42.'+'a'.repeat(64))).status,401);
  await login();
  assert.deepEqual(await (await call('session')).json(),{id:'42',reviewer:true});
  assert.equal((await call('redactie',preview,'https://andere.example')).status,403);
  env.REVIEWER_IDS = '142';
  for (const [path,body] of [['redactie'],['redactie/batch'],['redactie/preview'],['redactie/publication'],
    ['redactie',{action:'publish'}],['redactie',preview],['redactie',{action:'close',number:12}]]) {
    assert.equal((await call(path,body)).status,403);
  }
  assert.deepEqual(await (await call('session')).json(),{id:'42'});
  env.REVIEWER_IDS = '42';
  env.EDITOR_IDS = '12';
  assert.equal((await call('redactie')).status,401);
  assert.equal(globalThis.fetch.mock.callCount(),2);
});

test('Redactie toont open issues als tekst, met oude en nieuwe alinea, zonder pull requests of tokens',async t=>{
  const {call,login,env} = setup(t,42,(url,options)=>{
    const target = new URL(url);
    assert.ok(url.startsWith(apiRoot+'issues?'));
    assert.equal(target.searchParams.get('state'),'open');
    assert.equal(target.searchParams.get('page'),'2');
    assert.equal(options.method,'GET');
    return Response.json([ready,{...proposal,number:6,pull_request:{}},
      {...proposal,number:5,title:'Vraag',body:'<script>tekst</script>'},
      {...proposal,number:4,state:'closed'}],{headers:{Link:'<https://example.invalid>; rel="next"'}});
  });
  env.REVIEWER_IDS = '12, 42';
  await login();
  const response = await call('redactie?page=2');
  assert.equal(response.status,200);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  const data = await response.json();
  assert.deepEqual(data.issues.map(i=>i.number),[12,5]);
  assert.equal(data.issues[0].ready,true);
  assert.deepEqual(data.issues[0].change,parseIssue(proposal));
  assert.equal(data.issues[1].description,'<script>tekst</script>');
  assert.equal(data.more,true);
  assert.doesNotMatch(JSON.stringify(data),/private-token|EDITOR_IDS|REVIEWER_IDS/);
  assert.equal((await call('redactie?page=-1')).status,400);
});

test('Wijzig uitsluitend het testlabel of sluit één open issue, ook bij handmatige voorstellen',async t=>{
  const calls = [];
  let current = proposal;
  const {call,login,env} = setup(t,42,(url,options)=>{
    const path = apiRoot+'issues/12';
    const body = options.body && JSON.parse(options.body);
    if (url.startsWith(apiRoot+'issues?')) return Response.json([current]);
    assert.ok(url.startsWith(path));
    if (options.method === 'GET') return Response.json(current);
    calls.push([options.method,url,body]);
    if (options.method === 'PATCH') return Response.json({state:'closed',number:12});
    if (options.method === 'DELETE') return Response.json(proposal.labels);
    return Response.json([...proposal.labels,...ready.labels]);
  });
  env.REVIEWER_IDS = '42';
  await login();
  for (const data of [{action:'close',number:'12/labels'},{action:'patch',number:12},{action:'close',number:0}]) {
    assert.equal((await call('redactie',data)).status,400);
  }
  const hash = await issueHash(proposal);
  const act = action=>call('redactie',{action,number:12,hash,label:'admin',repo:'other'});
  current = {...proposal,pull_request:{}};
  assert.equal((await act('close')).status,409);
  current = {...proposal,state:'closed'};
  assert.equal((await act('add')).status,409);
  current = {...proposal,body:'Onvolledig'};
  assert.equal((await act('add')).status,422);
  current = {...proposal,body:proposal.body.replace(draft.replacement,'<p>Anders.</p>')};
  assert.equal((await act('add')).status,409);
  current = proposal;
  assert.equal((await call('redactie',{action:'add',number:12})).status,409);
  assert.equal((await act('add')).status,200);
  current = ready;
  assert.equal((await (await call('redactie')).json()).issues[0].approved,true);
  assert.equal((await act('remove')).status,200);
  assert.equal((await (await call('redactie')).json()).issues[0].approved,false);
  assert.equal((await act('close')).status,200);
  assert.deepEqual(calls,[
    ['POST',apiRoot+'issues/12/labels',{labels:[previewLabel]}],
    ['DELETE',apiRoot+'issues/12/labels/'+previewLabel,undefined],
    ['PATCH',apiRoot+'issues/12',{state:'closed'}]
  ]);
});

test('Alleen de bevestigde, actuele selectie start de vaste testworkflow één keer',async t=>{
  const starts = [];
  const hash = await issueHash(ready);
  const fourth = {...ready,number:4};
  const selection = [{number:4,hash:await issueHash(fourth)},{number:12,hash}];
  let queue = [ready,fourth];
  const {call,login,env,storage} = setup(t,42,(url,options)=>{
    if (url.startsWith(previewRuns)) return Response.json({workflow_runs:[]});
    if (options.method === 'GET') {
      assert.equal(new URL(url).searchParams.get('labels'),previewLabel);
      return Response.json(queue);
    }
    starts.push([url,options.method,JSON.parse(options.body)]);
    return Response.json({workflow_run_id:772});
  });
  env.REVIEWER_IDS = '42';
  await login();
  const start = selection=>call('redactie',{action:'preview',selection,ref:'feature/anders',workflow:'build.yml'});
  assert.equal((await call('redactie/batch')).status,409);
  for (const item of selection) await storage.put('approval:'+item.number,item.hash);
  assert.deepEqual(await (await call('redactie/batch')).json(),{selection});
  assert.equal((await start([])).status,400);
  assert.equal((await start(selection.slice(0,1))).status,409);
  queue = [{...ready,title:'Geen voorstel'}];
  assert.equal((await start(selection.slice(1))).status,422);
  queue = [{...ready,body:ready.body.replace(draft.replacement,'<p>Anders.</p>')}];
  assert.equal((await start(selection.slice(1))).status,409);
  queue = [ready];
  assert.equal((await start([{number:12,hash:'0'.repeat(64)}])).status,409);
  assert.deepEqual(await (await start(selection.slice(1))).json(),{run:772});
  assert.equal((await start(selection.slice(1))).status,429);
  assert.deepEqual(starts,[[apiRoot+'actions/workflows/review.yml/dispatches','POST',
    {ref:'master',inputs:{expected_issues:'12:'+hash}}]]);
});

test('Een onzekere workflowaanvraag wordt niet nog eens verzonden',async t=>{
  let count = 0;
  const {call,login,env,storage} = setup(t,42,(url,options)=>{
    if (url.startsWith(previewRuns)) return Response.json({workflow_runs:[]});
    if (options.method === 'GET') return Response.json([ready]);
    count++;
    throw Error('Verbinding weg');
  });
  env.REVIEWER_IDS = '42';
  await login();
  const hash = await issueHash(ready);
  await storage.put('approval:12',hash);
  const data = {action:'preview',selection:[{number:12,hash}]};
  assert.equal((await call('redactie',data)).status,503);
  assert.equal((await call('redactie',data)).status,429);
  assert.equal(count,1);
});

test('Redactie blokkeert een tweede bouw zolang GitHub de testversie voorbereidt of publiceert',async t=>{
  let state = 'queued';
  let starts = 0;
  const {call,login,env,storage} = setup(t,42,(url,options)=>{
    if (url.startsWith(previewRuns)) {
      assert.equal(options.method,'GET');
      assert.equal(new URL(url).searchParams.get('branch'),'master');
      if (state === 'denied') return new Response(null,{status:403});
      return Response.json({workflow_runs:[{id:234,status:'completed'},{id:123,status:state}]});
    }
    if (options.method === 'GET') return Response.json([ready]);
    starts++;
    return new Response(null,{status:204});
  });
  env.REVIEWER_IDS = '42';
  await login();
  const hash = await issueHash(ready);
  await storage.put('approval:12',hash);
  const start = ()=>call('redactie',{action:'preview',selection:[{number:12,hash}]});
  const status = async ()=> (await call('redactie/preview')).json();
  for (state of ['queued','pending','waiting','in_progress']) {
    assert.deepEqual(await status(),{active:true,run:123});
    assert.equal((await start()).status,429);
  }
  state = 'denied';
  assert.equal((await start()).status,403);
  assert.equal(starts,0);
  state = 'completed';
  assert.deepEqual(await status(),{active:false});
  assert.equal((await start()).status,200);
  assert.deepEqual(await status(),{active:true});
  env.REVIEWER_IDS = '42,12';
  await login('login',12);
  assert.equal((await start()).status,429);
  assert.equal(starts,1);
});

test('Geen testversie bij te veel gelabelde voorstellen of een gewijzigde selectie',async t=>{
  const {call,login,env} = setup(t,42,(_,options)=>{
    assert.equal(options.method,'GET');
    return Response.json(Array.from({length:21},(_,i)=>({...ready,number:i+1})));
  });
  env.REVIEWER_IDS = '42';
  await login();
  assert.equal((await call('redactie/batch')).status,422);
  assert.equal((await call('redactie',{action:'preview',selection:[{number:12,hash:'0'.repeat(64)}]})).status,422);
  assert.equal((await call('redactie',{action:'preview',selection:[{number:'12',hash:''}]})).status,400);
});

test('Bij geweigerde GitHub-toegang blijft de servertekst privé', async t=>{
  const {call,login,env} = setup(t,42,()=>new Response('internal failure',{status:403}));
  env.REVIEWER_IDS = '42';
  await login();
  const response = await call('redactie');
  assert.equal(response.status,403);
  assert.doesNotMatch(await response.text(),/internal failure/);
});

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

test('De redactiesite accepteert een nieuwe interne verslink en weigert een misleidend doel',async t=>{
  const {call,login,issues} = setup(t);
  await login();
  const replacement = '<p>Lees <a href="#vers/1_Korinthe_14:3">1 Korinthe 14:3</a>.</p>';
  assert.equal((await call('issues',{...draft,replacement:replacement.replace('14:3','14:29')})).status,422);
  assert.equal((await call('issues',{...draft,replacement})).status,201);
  assert.equal(parseIssue({state:'open',...issues[0]}).replacement,replacement);
});

test('De redactiesite bewaart een afkorting in het issue en controleert het volledige boek in de link',async t=>{
  const {call,login,issues} = setup(t);
  await login();
  const replacement = '<p>Lees <a href="#vers/Openbaring_19:10">Op 19:10</a>.</p>';
  assert.equal((await call('issues',{...draft,replacement:replacement.replace('Openbaring','Johannes')})).status,422);
  assert.equal((await call('issues',{...draft,replacement})).status,201);
  assert.equal(parseIssue({state:'open',...issues[0]}).replacement,replacement);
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

test('De Worker bewaart extra HTML-blokken en een verwijdering in de ReviewIssue',async t=>{
  const {call,login,issues} = setup(t);
  await login();
  for (const replacement of ['<p>Lees.</p>\n<li>Vraag</li>','<p>Lees.</p>\n<p onclick="x">Vraag</p>']) {
    assert.equal((await call('issues',{...draft,html:true,replacement})).status,422);
  }
  for (const replacement of [draft.old+'\n<p><strong>Vraag</strong></p>','']) {
    const change = {...draft,requestId:crypto.randomUUID(),html:true,replacement};
    assert.equal((await call('issues',change)).status,201);
    assert.deepEqual(parseIssue({state:'open',...issues.at(-1)}),{path:draft.path,old:draft.old,replacement,html:true});
  }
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

test('De workflow verwerkt uitsluitend de goedgekeurde versie van het opgehaalde issue',async ()=>{
  const hash = await issueHash(ready);
  const expected = '12:'+hash;
  for (const input of [undefined,'','12','12:','13:'+hash,expected+','+expected]) {
    assert.throws(()=>approvedHashes(['12'],input),/Redactie/);
  }
  const approval = approvedHashes(['12'],expected).get('12');
  assert.deepEqual(await approvedChange('12',ready,approval),parseIssue(ready));
  await assert.rejects(approvedChange('12',proposal,approval),/label/);
  for (const changed of [{title:ready.title+'!'},{body:ready.body+'!'},
      {body:ready.body.replace(draft.replacement,'<p>Anders.</p>')},{number:13}]) {
    await assert.rejects(approvedChange('12',{...ready,...changed},approval),/gewijzigd/);
  }
});
