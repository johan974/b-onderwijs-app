import { batchLimit, issueHash, parseIssue, previewLabel, repository } from '../src/review.ts';
import { publication } from './publiceren.js';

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

async function list(github,approvals,page,selection) {
  const filter = selection ? '&labels='+previewLabel : '';
  const count = selection ? 100 : pageSize;
  const response = await github(openIssues+filter+'&per_page='+count+'&page='+page);
  if (!response.ok) return denied(response);
  const items = await response.json();
  if (!Array.isArray(items)) throw Error();
  const issues = await Promise.all(items.filter(item=>item.state === 'open' && !item.pull_request)
    .map(async item=>({...issueInfo(item),hash:await issueHash(item)})));
  const more = (response.headers.get('link') ?? '').includes('rel="next"');
  if (selection && (more || issues.length > batchLimit)) return error(422,'Kies maximaal '+batchLimit+' voorstellen per testversie.');
  const labeled = issues.filter(item=>item.ready);
  const saved = labeled.length ? await approvals(labeled.map(item=>item.number)) : [];
  labeled.forEach((item,index)=>item.approved = saved[index] === item.hash);
  if (!selection) return Response.json({issues,more});
  const invalid = issues.filter(item=>!item.change).map(item=>'#'+item.number);
  if (invalid.length) return error(422,'Verwijder het label bij '+invalid.join(', ')+'. Het voorstelformaat klopt niet.');
  const missing = issues.filter(item=>!item.approved).map(item=>'#'+item.number);
  if (missing.length) return error(409,'Controleer '+missing.join(', ')+' opnieuw. De tekst is gewijzigd of de goedkeuring ontbreekt. Verwijder het label en voeg het na controle opnieuw toe.');
  return Response.json({selection:issues.map(({number,hash})=>({number,hash})).sort((a,b)=>a.number-b.number)});
}

const workflow = repo+'actions/workflows/review.yml';

async function activePreview(github,shared,reserve=false) {
  const response = await github(workflow+'/runs?branch=master&event=workflow_dispatch&exclude_pull_requests=true');
  if (!response.ok) return denied(response);
  const {workflow_runs:runs} = await response.json();
  if (!Array.isArray(runs) || runs.some(run=>typeof run?.status !== 'string')) throw Error();
  const active = runs.find(run=>run.status !== 'completed');
  if (active) return Response.json({active:true,run:active.id});
  return Response.json({active:await shared('/preview',reserve ? {} : undefined)});
}

async function startPreview(github,shared,selection) {
  if (!Array.isArray(selection) || !selection.length || selection.length > batchLimit ||
      !selection.every(i=>Number.isSafeInteger(i?.number) && i.number > 0 && typeof i.hash === 'string')) {
    return error(400,'Ongeldige selectie.');
  }
  const selected = await list(github,numbers=>shared('/approvals',{numbers}),1,true);
  if (!selected.ok) return selected;
  const current = await selected.json();
  if (current.selection.length !== selection.length || current.selection.some((item,index)=>
      item.number !== selection[index].number || item.hash !== selection[index].hash)) {
    return error(409,'De selectie is gewijzigd. Vernieuw de lijst en controleer de voorstellen opnieuw.');
  }
  const status = await activePreview(github,shared,true);
  if (!status.ok) return status;
  if ((await status.json()).active) {
    return error(429,'Er is al een testversie aangevraagd. Controleer GitHub Actions.');
  }
  const response = await github(workflow+'/dispatches',{
    ref:'master',inputs:{expected_issues:current.selection.map(item=>item.number+':'+item.hash).join(',')}
  });
  if (!response.ok) return denied(response);
  if (response.status === 204) return Response.json({});
  const {workflow_run_id} = await response.json();
  return Response.json(Number.isSafeInteger(workflow_run_id) && workflow_run_id > 0 ? {run:workflow_run_id} : {});
}

export async function desk(request,github,shared) {
  const url = new URL(request.url);
  const approvals = (numbers,hash)=>shared('/approvals',{numbers,hash});
  if (request.method === 'GET') {
    if (url.pathname === '/api/redactie/publication') return publication(github,shared);
    if (url.pathname === '/api/redactie/preview') return activePreview(github,shared);
    const page = url.searchParams.get('page') ?? '1';
    if (!/^[1-9]\d{0,4}$/.test(page)) return error(400,'Ongeldige pagina.');
    return list(github,approvals,Number(page),url.pathname === '/api/redactie/batch');
  }
  const raw = await request.text();
  if (raw.length > 3072) return error(413,'Aanvraag te groot.');
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return error(400,'Ongeldige aanvraag.');
  }
  if (data?.action === 'preview') return startPreview(github,shared,data.selection);
  if (data?.action === 'publish') return publication(github,shared,data);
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
  if (action === 'add' && (item.ready || data.hash !== await issueHash(current))) {
    return error(409,'Het voorstel is gewijzigd. Vernieuw de lijst en controleer de tekst opnieuw.');
  }
  // An old approval must never survive a failed attempt to apply a new label.
  await approvals([number],null);
  if (action === 'remove' && !item.ready) return Response.json({});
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
  if (action === 'add') await approvals([number],data.hash);
  return Response.json({});
}
