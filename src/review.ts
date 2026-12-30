export const repository = 'johan974/b-onderwijs-app';
export const github = 'https://github.com/' + repository;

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
