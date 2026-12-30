export const repository = 'johan974/b-onderwijs-app';
export const github = 'https://github.com/' + repository;

export const previewLabel = 'ready-for-preview';

// Keep the full batch in a single Git ref component, even for 10-digit IDs.
export const batchLimit = 20;

export function parseIssue(issue: {state:string; pull_request?:unknown; title?:string; body?:string | null}) {
  if (issue.state !== 'open' || issue.pull_request || !issue.title?.startsWith('[ReviewIssue] ')) {
    throw Error('Kies een open ReviewIssue.');
  }
  const body = (issue.body ?? '').replaceAll('\r\n','\n');
  const path = /^Waar: `(public\/inhoud\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+\.html)`$/m.exec(body)?.[1];
  const blocks = [...body.matchAll(/^### (Oud|Nieuw)\n\n```html\n([\s\S]*?)\n```$/gm)];
  if (!path || blocks.length !== 2 || blocks[0][1] !== 'Oud' || blocks[1][1] !== 'Nieuw') {
    throw Error('Controleer het pad en de blokken Oud en Nieuw.');
  }
  return {path, old:blocks[0][2], replacement:blocks[1][2]};
}

export interface ReviewIssue {
  path: string;
  title: string;
  line: number;
  date: string;
  revision: string;
  old: string;
  replacement: string;
}

export function issueFields(issue: ReviewIssue) {
  const {path, title, line, date, revision, old, replacement} = issue;
  const file = github + '/blob/';
  const location = revision ? `[Gelezen versie](${file}${revision}/${path}#L${line}) · ` : '';
  const body = [
    'Datum: ' + date,
    'Waar: `' + path + '`',
    location + '[Huidig bestand](' + file + 'master/' + path + '#L' + line + ')',
    '### Oud', '```html\n' + old + '\n```',
    '### Nieuw', '```html\n' + replacement + '\n```'
  ].join('\n\n');
  return {title:`[ReviewIssue] ${title} · regel ${line} · ${date}`, body};
}

export function issueLink(issue: ReviewIssue) {
  const {title,body} = issueFields(issue);
  const url = new URL(github + '/issues/new');
  url.searchParams.set('title', title);
  url.searchParams.set('body', body);
  return url.href;
}

export const paragraphPattern = /<(p|li)>[\s\S]*?<\/\1>/g;
