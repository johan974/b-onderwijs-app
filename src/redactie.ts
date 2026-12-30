import { batchLimit, github } from './review';

export interface DeskIssue {
  number: number;
  title: string;
  author: string;
  labels: string[];
  ready: boolean;
  change?: {path:string; old:string; replacement:string};
  description?: string;
}

export type Decision = 'add' | 'remove' | 'close';
export const builds = github+'/actions/workflows/review.yml';

type Mutation = {action:Decision; number:number} | {action:'preview'; numbers:number[]};

async function request(query:string, signal:AbortSignal, body?:Mutation) {
  const response = await fetch('/api/redactie'+query,{
    method:body ? 'POST' : 'GET', mode:'same-origin', credentials:'same-origin',
    headers:body ? {'Content-Type':'application/json'} : {},
    body:body && JSON.stringify(body), cache:'no-store', redirect:'error',
    signal:AbortSignal.any([signal,AbortSignal.timeout(30000)])
  });
  const result = await response.json();
  if (response.status === 401) throw Error('Je sessie is verlopen. Meld je opnieuw aan met GitHub.');
  if (!response.ok) throw Error(typeof result?.message === 'string' ? result.message : 'Controleer je toegang tot Redactie.');
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw Error();
  return result;
}

function validIssue(item:DeskIssue) {
  return Number.isSafeInteger(item?.number) && item.number > 0 && typeof item.title === 'string'
    && typeof item.author === 'string' && typeof item.ready === 'boolean'
    && Array.isArray(item.labels) && item.labels.every(label=>typeof label === 'string')
    && (item.change ? typeof item.change.path === 'string' && typeof item.change.old === 'string'
      && typeof item.change.replacement === 'string' : typeof item.description === 'string');
}

export async function listIssues(page:number, signal:AbortSignal):Promise<{issues:DeskIssue[];more:boolean}> {
  const data = await request('?page='+page,signal);
  if (!Array.isArray(data.issues) || !data.issues.every(validIssue) || typeof data.more !== 'boolean') throw Error();
  return data;
}

export async function changeIssue(action:Decision, number:number, signal:AbortSignal) {
  await request('',signal,{action,number});
}

export async function selectedIssues(signal:AbortSignal):Promise<number[]> {
  const {numbers} = await request('/batch',signal);
  if (!Array.isArray(numbers) || numbers.length > batchLimit ||
      !numbers.every(n=>Number.isSafeInteger(n) && n > 0)) throw Error();
  return numbers;
}

export async function startPreview(numbers:number[],signal:AbortSignal) {
  const {run} = await request('',signal,{action:'preview',numbers});
  if (run === undefined) return builds;
  if (!Number.isSafeInteger(run) || run <= 0) throw Error();
  return github+'/actions/runs/'+run;
}
