import { batchLimit, parseIssue, previewLabel, repository } from '../src/review.ts';

const repo = 'repos/'+repository+'/';
const openIssues = repo+'issues?state=open&sort=created&direction=asc';
const pageSize = 25;

export function deskAccess(env,id) {
  return Boolean(env.REVIEWER_IDS?.split(',').some(entry=>entry.trim() === id));
}

function error(status, message) {
  return Response.json({message},{status});
}

function denied(response) {
  if (response.status === 401) return error(401,'Meld je opnieuw aan met GitHub.');
  if (response.status === 429 || response.headers.get('x-ratelimit-remaining') === '0') {
    return error(429,'GitHub heeft de aanvraaglimiet bereikt. Probeer het later opnieuw.');
  }
  if ([403,404].includes(response.status)) {
    return error(403,'Controleer je GitHub-rechten en de installatie van de GitHub App.');
  }
  return error(502,'GitHub kon de actie niet bevestigen. Controleer GitHub voor je het opnieuw probeert.');
}

function issueInfo(issue) {
  if (!Number.isSafeInteger(issue.number) || issue.number < 1 || typeof issue.title !== 'string'
      || !Array.isArray(issue.labels)) throw Error();
  const ready = issue.labels.some(label=>label.name === previewLabel);
  let change;
  try {
    change = parseIssue(issue);
  } catch {
    // All issues can be inspected and closed, but only structured proposals can join the preview.
  }
  return {
    number:issue.number, title:issue.title, author:issue.user?.login ?? '', ready,
    labels:issue.labels.map(l=>l.name).filter(name=>name !== previewLabel),
    change, description:change ? undefined : (issue.body ?? '').slice(0,2000)
  };
}

async function list(github,page,selection) {
  const filter = selection ? '&labels='+previewLabel : '';
  const count = selection ? 100 : pageSize;
  const response = await github(openIssues+filter+'&per_page='+count+'&page='+page);
  if (!response.ok) return denied(response);
  const items = await response.json();
  if (!Array.isArray(items)) throw Error();
  const issues = items.filter(item=>item.state === 'open' && !item.pull_request).map(issueInfo);
  const more = (response.headers.get('link') ?? '').includes('rel="next"');
  if (!selection) return Response.json({issues,more});
  if (more || issues.length > batchLimit) return error(422,'Kies maximaal '+batchLimit+' voorstellen per testversie.');
  const invalid = issues.filter(item=>!item.change).map(item=>'#'+item.number);
  if (invalid.length) return error(422,'Verwijder het label bij '+invalid.join(', ')+'. Het voorstelformaat klopt niet.');
  return Response.json({numbers:issues.map(i=>i.number).sort((a,b)=>a-b)});
}

async function startPreview(github,storage,numbers) {
  if (!Array.isArray(numbers) || !numbers.length || numbers.length > batchLimit ||
      !numbers.every(n=>Number.isSafeInteger(n) && n > 0)) return error(400,'Ongeldige selectie.');
  const selected = await list(github,1,true);
  if (!selected.ok) return selected;
  const current = await selected.json();
  if (current.numbers.join(',') !== numbers.join(',')) {
    return error(409,'De selectie is gewijzigd. Vernieuw de lijst en controleer de nummers opnieuw.');
  }
  // Serialize double taps across tabs. Never repeat an uncertain workflow dispatch automatically.
  const allowed = await storage.transaction(async txn=>{
    if ((await txn.get('previewAfter') ?? 0) > Date.now()) return false;
    await txn.put('previewAfter',Date.now()+30000);
    return true;
  });
  if (!allowed) return error(429,'Er is net een testversie aangevraagd. Controleer GitHub Actions.');
  const response = await github(repo+'actions/workflows/review.yml/dispatches',{
    ref:'master',inputs:{expected_issues:numbers.join(',')}
  });
  if (!response.ok) return denied(response);
  if (response.status === 204) return Response.json({});
  const {workflow_run_id} = await response.json();
  return Response.json(Number.isSafeInteger(workflow_run_id) && workflow_run_id > 0 ? {run:workflow_run_id} : {});
}

export async function desk(request,storage,github) {
  const url = new URL(request.url);
  if (request.method === 'GET') {
    const page = url.searchParams.get('page') ?? '1';
    if (!/^[1-9]\d{0,4}$/.test(page)) return error(400,'Ongeldige pagina.');
    return list(github,Number(page),url.pathname === '/api/redactie/batch');
  }
  const raw = await request.text();
  if (raw.length > 1024) return error(413,'Aanvraag te groot.');
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return error(400,'Ongeldige aanvraag.');
  }
  if (data?.action === 'preview') return startPreview(github,storage,data.numbers);
  const {number,action} = data ?? {};
  if (!Number.isSafeInteger(number) || number < 1 || !['add','remove','close'].includes(action)) {
    return error(400,'Ongeldige actie of ongeldig issuenummer.');
  }
  const path = repo+'issues/'+number;
  const issue = await github(path);
  if (!issue.ok) return denied(issue);
  const current = await issue.json();
  if (current.pull_request || current.state !== 'open' || current.number !== number) {
    return error(409,'Dit is geen open issue meer. Vernieuw de lijst.');
  }
  const item = issueInfo(current);
  if (action === 'add' && !item.change) return error(422,'Het voorstelformaat klopt niet. Controleer het issue op GitHub.');
  if (action === 'add' && item.ready || action === 'remove' && !item.ready) return Response.json({});
  let response;
  if (action === 'close') response = await github(path,{state:'closed'},'PATCH');
  else if (action === 'add') response = await github(path+'/labels',{labels:[previewLabel]});
  else response = await github(path+'/labels/'+previewLabel,undefined,'DELETE');
  if (!response.ok) return denied(response);
  const result = await response.json();
  if (action === 'close') {
    if (result.state !== 'closed' || result.number !== number) return error(409,'Sluiten niet bevestigd.');
  } else if (!Array.isArray(result) || result.some(l=>l.name === previewLabel) !== (action === 'add')) {
    return error(409,'Labelwijziging niet bevestigd. Controleer je rechten op GitHub.');
  }
  return Response.json({});
}
