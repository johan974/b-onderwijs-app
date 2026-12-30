import type { ReviewIssue } from './review';

export interface Draft extends ReviewIssue {
  editor?: string;
  requestId?: string;
  number?: number;
}

export function pendingFor(draft: Draft, id:string) {
  return Boolean(id && draft.editor === id && draft.requestId && !draft.number);
}

export async function api(action: 'session'|'logout'|'issues', draft?: Draft) {
  const post = action !== 'session';
  return fetch('/api/'+action,{
    method:post ? 'POST' : 'GET', mode:'same-origin', credentials:'same-origin',
    headers:post ? {'Content-Type':'application/json'} : {},
    body:draft && JSON.stringify(draft), cache:'no-store', redirect:'error',
    signal:AbortSignal.timeout(30000)
  });
}

export async function publish(draft: Draft) {
  try {
    const response = await api('issues',draft);
    if (response.status === 401) return 'login';
    if (response.status === 422 || response.status === 400 || response.status === 413) {
      return 'invalid';
    }
    if (response.status === 403 || response.status === 429) return 'blocked';
    if (response.ok) {
      const {number} = await response.json();
      if (Number.isSafeInteger(number) && number > 0) return number as number;
    }
  } catch {
    // The server might have sent the request before the connection was lost.
  }
  return 'unknown';
}
