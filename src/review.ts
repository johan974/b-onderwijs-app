export const repository = 'johan974/b-onderwijs-app';
export const github = 'https://github.com/' + repository;
const [owner,project] = repository.split('/');
export const testSite = 'https://'+owner+'.github.io/'+project+'/test/';

export const previewLabel = 'ready-for-preview';
export const studyPath = /^inhoud\/(?:bijbelboeken|[a-z0-9-]+\/[a-z0-9-]+)\/[a-z0-9-]+\.html$/;

// Keep the full batch in a single Git ref component, even for 10-digit IDs.
export const batchLimit = 20;

export async function issueHash(issue:{number:number; title:string; body?:string | null}) {
  const text = JSON.stringify([issue.number,issue.title,issue.body ?? '']);
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

export function parseIssue(issue: {state:string; pull_request?:unknown; title?:string; body?:string | null}) {
  if (issue.state !== 'open' || issue.pull_request || !issue.title?.startsWith('[ReviewIssue] ')) {
    throw Error('Kies een open ReviewIssue.');
  }
  const body = (issue.body ?? '').replaceAll('\r\n','\n');
  const path = /^Waar: `(public\/[^\n`]+)`$/m.exec(body)?.[1];
  const blocks = [...body.matchAll(/^### (Oud|Nieuw)\n\n```html\n([\s\S]*?)\n```$/gm)];
  if (!path || !studyPath.test(path.slice('public/'.length)) || blocks.length !== 2 || blocks[0][1] !== 'Oud' || blocks[1][1] !== 'Nieuw') {
    throw Error('Controleer het pad en de blokken Oud en Nieuw.');
  }
  const change = {path, old:blocks[0][2], replacement:blocks[1][2]};
  return body.startsWith('Bewerking: HTML\n\n') ? {...change,html:true} : change;
}

export interface ReviewIssue {
  html?: boolean;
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
    ...(issue.html ? ['Bewerking: HTML'] : []),
    'Datum: ' + date,
    'Waar: `' + path + '`',
    location + '[Huidig bestand](' + file + 'master/' + path + '#L' + line + ')',
    ...(replacement === '' ? ['Voorstel om dit '+(old.startsWith('<li>') ? 'lijstitem' : 'tekstblok')+' te verwijderen.'] : []),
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

export function emptyBlock(value:string, old:string) {
  const input = value.trim();
  if (!input) return true;
  const tag = old.startsWith('<p>') ? 'p' : 'li';
  return input.startsWith('<'+tag+'>') && input.endsWith('</'+tag+'>')
    && !input.slice(tag.length+2,-tag.length-3)
      .replace(/<\/?(?:strong|em)>|<br>|&nbsp;|<a href="#vers\/[^"<>]+"><\/a>/g,'').trim();
}

// Recognise chapter numbers only after a book name (e.g. "Psalm 23", never "regel 23").
const books = [
  'Genesis','Exodus','Leviticus','Numeri','Deuteronomium','Jozua','Richteren','Ruth','[12] Samuel',
  '[12] Koningen','[12] Kronieken','Ezra','Nehemia','Esther','Job','Psalm','Spreuken','Prediker',
  'Hooglied','Jesaja','Jeremia','Klaagliederen','Ezechiël','Daniël','Hosea','Joël','Amos','Obadja',
  'Jona','Micha','Nahum','Habakuk','Zefanja','Haggaï','Zacharia','Maleachi','Mattheüs','Markus',
  'Lukas','Johannes','Handelingen','Romeinen','[12] Korinthe','Galaten','Efeze','Filippenzen',
  'Kolossenzen','[12] Thessalonicenzen','[12] Timotheüs','Titus','Filemon','Hebreeën','Jakobus',
  '[12] Petrus','[123] Johannes','Judas','Openbaring'
];
// Require a verse for abbreviations so "Op 1 januari" stays plain text.
const abbreviations = new Map([
  ['Ps','Psalm'], ['Jes','Jesaja'], ['Matt','Mattheüs'], ['Luk','Lukas'], ['Lu','Lukas'],
  ['Joh','Johannes'], ['Hand','Handelingen'], ['Rom','Romeinen'], ['Ro','Romeinen'],
  ['1 Kor','1 Korinthe'], ['2 Kor','2 Korinthe'], ['1 Cor','1 Korinthe'], ['2 Cor','2 Korinthe'],
  ['Gal','Galaten'], ['Ef','Efeze'], ['Fil','Filippenzen'], ['Kol','Kolossenzen'], ['Col','Kolossenzen'],
  ['1 Thes','1 Thessalonicenzen'], ['2 Thes','2 Thessalonicenzen'],
  ['1 Tim','1 Timotheüs'], ['2 Tim','2 Timotheüs'], ['Heb','Hebreeën'], ['Jak','Jakobus'],
  ['1 Petr','1 Petrus'], ['2 Petr','2 Petrus'], ['1 Joh','1 Johannes'], ['2 Joh','2 Johannes'],
  ['3 Joh','3 Johannes'], ['Op','Openbaring']
]);
const shortBooks = [...abbreviations.keys()].join('|');
const passage = /\d{1,3}(?::\d{1,3}-\d{1,3}:\d{1,3}|:\d{1,3}(?:-\d{1,3})?(?:,\d{1,3}(?:-\d{1,3})?)*|-\d{1,3})?/;
export const citationPattern = new RegExp(
  String.raw`\b(?:${books.join('|')}|(?:${shortBooks})\.?(?= \d{1,3}:)) ${passage.source}(?![\d:]|[,-]\d)`, 'gu');

export function verseHref(label:string) {
  const split = label.lastIndexOf(' ');
  const book = label.slice(0,split);
  const fullName = abbreviations.get(book.replace(/\.$/,'')) ?? book;
  return '#vers/' + fullName.replaceAll(' ','_') + '_' + label.slice(split+1);
}

// A selection always refers to one source block. HTML proposals may add siblings of that type.
export function validMarkup(old:string, replacement:string, html = false) {
  if (!old || old.match(paragraphPattern)?.[0] !== old || /`{3}/.test(replacement)) return false;
  if (replacement === '') return true;
  const blocks = replacement.match(paragraphPattern) ?? [];
  if (!blocks.length || (!html && blocks.length !== 1)
    || replacement.replace(paragraphPattern,'').trim()) return false;
  const tag = old.startsWith('<p>') ? 'p' : 'li';
  return blocks.every(block => block.startsWith('<'+tag+'>') && !/[\r\n]/.test(block)
    && validInline(old,block.slice(tag.length+2,-tag.length-3),html));
}

// Check the source before a browser can silently repair malformed tags.
function validInline(old:string, inner:string, html:boolean) {
  const anchor = /<a href="#vers\/[1-3]?[A-Za-zëïü_]+_[\d:,-]+">([^<>]+)<\/a>/g;
  const content = inner.replace(anchor,(link,label) => {
    if (old.includes(link)) return label;
    if (label.match(citationPattern)?.[0] === label && link === '<a href="'+verseHref(label)+'">'+label+'</a>') return label;
    return link;
  });
  const tags = content.match(/<[^<>]*>|</g) ?? [];
  if (!html) {
    const emphasis = old.match(/<\/?(?:strong|em)>/g) ?? [];
    if (tags.filter(tag => tag !== '<br>').join('') !== emphasis.join('')) return false;
  }
  const closing: string[] = [];
  for (const token of tags) {
    if (token === '<br>') continue;
    if (token === '<strong>') closing.push('</strong>');
    else if (token === '<em>') closing.push('</em>');
    else if (token !== closing.pop()) return false;
  }
  return !closing.length && !!content.replace(/<[^>]*>/g,'').trim();
}
