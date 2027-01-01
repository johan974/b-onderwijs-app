import { batchLimit, github } from './review';

export interface Approval {
  number: number;
  hash: string;
}

export interface DeskIssue extends Approval {
  approved?: boolean;
  title: string;
  author: string;
  labels: string[];
  ready: boolean;
  change?: {path:string; old:string; replacement:string; html?:boolean};
  description?: string;
}

export type Decision = 'add' | 'remove' | 'close';
export const builds = github+'/actions/workflows/review.yml';

interface Blocked {
  ready:false;
  message:string;
  number?:number;
  run?:number;
}

export interface PublishTarget {
  ready:true;
  run:number;
  number:number;
  branch:string;
  sha:string;
  base:string;
  draft:boolean;
}

type Mutation = {action:Decision; number:number; hash:string} | {action:'preview'; selection:Approval[]}
  | {action:'publish'; number:number; sha:string; base:string; draft:boolean};

async function request(query:string, signal:AbortSignal, body?:Mutation) {
  const response = await fetch('/api/redactie'+query,{
    method:body ? 'POST' : 'GET', mode:'same-origin', credentials:'same-origin',
    headers:body ? {'Content-Type':'application/json'} : {},
    body:body && JSON.stringify(body), cache:'no-store', redirect:'error',
    signal:AbortSignal.any([signal,AbortSignal.timeout(30000)])
  });
  if (response.status === 401) throw Error('Je sessie is verlopen. Meld je opnieuw aan met GitHub.');
  if (response.status === 503) throw Error('De redactieserver is tijdelijk niet beschikbaar. Probeer het later opnieuw.');
  const result = await response.json();
  if (!response.ok) throw Error(typeof result?.message === 'string' ? result.message : 'Controleer je toegang tot Redactie.');
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw Error();
  return result;
}

function validApproval(item:Approval) {
  return Number.isSafeInteger(item?.number) && item.number > 0 && typeof item.hash === 'string' && /^[a-f0-9]{64}$/.test(item.hash);
}

function validIssue(item:DeskIssue) {
  return validApproval(item) && typeof item.title === 'string' && (!item.ready || typeof item.approved === 'boolean')
    && typeof item.author === 'string' && typeof item.ready === 'boolean'
    && Array.isArray(item.labels) && item.labels.every(label=>typeof label === 'string')
    && (item.change ? (item.change.html === undefined || item.change.html === true)
      && typeof item.change.path === 'string' && typeof item.change.old === 'string'
      && typeof item.change.replacement === 'string' : typeof item.description === 'string');
}

export async function listIssues(page:number, signal:AbortSignal):Promise<{issues:DeskIssue[];more:boolean}> {
  const data = await request('?page='+page,signal);
  if (!Array.isArray(data.issues) || !data.issues.every(validIssue) || typeof data.more !== 'boolean') throw Error();
  return data;
}

export async function changeIssue(action:Decision, {number,hash}:DeskIssue, signal:AbortSignal) {
  await request('',signal,{action,number,hash});
}

export async function selectedIssues(signal:AbortSignal):Promise<Approval[]> {
  const {selection} = await request('/batch',signal);
  if (!Array.isArray(selection) || selection.length > batchLimit || !selection.every(validApproval)) throw Error();
  return selection;
}

function runLink(run:unknown) {
  if (run === undefined) return builds;
  if (typeof run !== 'number' || !Number.isSafeInteger(run) || run <= 0) throw Error();
  return github+'/actions/runs/'+run;
}

export async function activePreview(signal:AbortSignal) {
  const {active,run} = await request('/preview',signal);
  if (typeof active !== 'boolean') throw Error();
  return active ? runLink(run) : '';
}

export async function startPreview(selection:Approval[],signal:AbortSignal) {
  const {run} = await request('',signal,{action:'preview',selection});
  return runLink(run);
}

export async function publicationStatus(signal:AbortSignal):Promise<Blocked | PublishTarget> {
  const data = await request('/publication',signal).catch(error=>{
    if (signal.aborted) throw error;
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw Error('Het controleren duurde te lang. Kies Vernieuwen.');
    }
    if (error instanceof TypeError || error instanceof SyntaxError) {
      throw Error('Geen geldig antwoord van de redactieserver. Controleer je verbinding en kies Vernieuwen.');
    }
    throw error;
  });
  if (typeof data.ready !== 'boolean') throw Error();
  if (data.run !== undefined) runLink(data.run);
  if (data.number !== undefined && (!Number.isSafeInteger(data.number) || data.number <= 0)) throw Error();
  if (!data.ready) {
    if (typeof data.message !== 'string' || !data.message) throw Error();
    return data;
  }
  if (!data.number || !data.run || typeof data.draft !== 'boolean' || typeof data.branch !== 'string'
      || !/^feature\/review-\d+(-\d+)*$/.test(data.branch)
      || ![data.sha,data.base].every(value=>typeof value === 'string' && /^[a-f0-9]{40}$/.test(value))) throw Error();
  return data;
}

export async function publishReview({number,sha,base,draft}:PublishTarget,signal:AbortSignal) {
  const result = await request('',signal,{action:'publish',number,sha,base,draft});
  if (result.merged !== true) throw Error();
}
