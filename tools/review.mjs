import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFragment, serializeOuter } from 'parse5';
import { paragraphPattern, repository } from '../src/review.ts';
import { inspect } from './catalogus.mjs';
import { linesFor } from '../src/verzen.ts';

export function parseIssue(issue) {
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

// Anyone can edit an issue body. Only accept one paragraph with its original links.
function checkParagraph(html) {
  const block = Array.from(html.matchAll(paragraphPattern));
  if (block.length !== 1 || block[0][0] !== html) throw Error('Verwacht één alinea of lijstitem.');
  const tree = parseFragment(html);
  const links = [];
  let plain = '';
  function visit(node) {
    if (node.nodeName === '#text') {
      plain += node.value;
    } else if (node.tagName === 'a') {
      links.push(serializeOuter(node));
      plain += ' ';
    } else {
      if (!['p','li','br','strong','em'].includes(node.tagName) || node.attrs.length) throw Error('Ongeldige opmaak.');
      node.childNodes.forEach(visit);
    }
  }
  if (tree.childNodes.length !== 1) throw Error('Verwacht één alinea.');
  visit(tree.childNodes[0]);
  return {tag:block[0][1],links,plain};
}

export function applyIssues(source, changes, bible) {
  const blocks = Array.from(source.matchAll(paragraphPattern));
  const edits = new Map();
  for (const {number,old,replacement} of changes) {
    const matches = blocks.filter(m => m[0] === old);
    if (matches.length !== 1 || edits.has(old) || old === replacement) {
      throw Error(`#${number}: de oorspronkelijke alinea is gewijzigd, dubbel of al verwerkt.`);
    }
    const before = checkParagraph(old);
    const after = checkParagraph(replacement);
    if (before.tag !== after.tag || JSON.stringify(before.links) !== JSON.stringify(after.links)) {
      throw Error(`#${number}: controleer de opmaak en Bijbelkoppelingen.`);
    }
    const citations = /\b(?:[1-3] )?[A-Z][a-zëü]+ \d+:\d+(?:-\d+)?/gu;
    const existing = before.plain.match(citations) ?? [];
    for (const ref of after.plain.match(citations) ?? []) {
      const index = existing.indexOf(ref);
      if (index >= 0) existing.splice(index,1);
      else throw Error(`#${number}: voeg een Bijbelkoppeling toe voor ${ref}.`);
    }
    edits.set(old,replacement);
  }
  const result = source.replace(paragraphPattern, original => edits.get(original) ?? original);
  for (const ref of inspect(result,changes[0].path).references) {
    const lines = linesFor(ref,bible);
    if (!lines.length || lines.some(v => !v.text)) throw Error('Ontbrekende Bijbeltekst: ' + ref);
  }
  return result;
}

function git(...args) {
  return execFileSync('git',args,{encoding:'utf8',maxBuffer:8_000_000}).trimEnd();
}

const previewLabel = 'ready-for-preview';

// Keep the full batch in a single Git ref component, even for 10-digit IDs.
const batchLimit = 20;

function validIds(ids) {
  return ids.length > 0 && ids.every(id=>/^[1-9]\d{0,9}$/.test(id)) && new Set(ids).size === ids.length;
}

export function previewIds(issues, openBranches) {
  const ids = issues.map(issue=>String(issue.number));
  if (!ids.length) throw Error('Geen open issues met het label '+previewLabel+'.');
  if (ids.length > batchLimit) throw Error('Selecteer maximaal '+batchLimit+' voorstellen per testversie.');
  if (!validIds(ids)) {
    throw Error('Ongeldige of dubbele issuenummers.');
  }
  for (const branch of openBranches) {
    if (!/^feature\/review-\d+(-\d+)*$/.test(branch)) continue;
    const pending = branch.slice('feature/review-'.length).split('-');
    const overlap = ids.find(id=>pending.includes(id));
    if (overlap) throw Error('#'+overlap+' zit al in een open PR: '+branch+'. Verwijder het label of rond de PR af.');
  }
  return ids.sort((a,b)=>Number(a)-Number(b));
}

function selectedIssues() {
  const issues = execFileSync('gh',['issue','list','--repo',repository,'--state','open',
    '--label',previewLabel,'--limit',String(batchLimit+1),'--json','number'],{encoding:'utf8'});
  const branches = execFileSync('gh',['api','--paginate','repos/'+repository+'/pulls?state=open&base=master&per_page=100',
    '--jq','.[] | select(.head.repo.full_name == .base.repo.full_name) | .head.ref'],{encoding:'utf8'});
  return previewIds(JSON.parse(issues),branches.trim().split(/\r?\n/));
}

function review(args) {
  const publish = args.includes('--pr');
  const selection = args.filter(a => a !== '--pr');
  const batch = selection.length === 1 && selection[0] === '--ready-for-preview';
  if (!batch && !validIds(selection)) throw Error('Gebruik npm run review -- 123 124 [--pr]');
  if (git('status','--porcelain','--untracked-files=no')) throw Error('Commit eerst je lokale wijzigingen.');
  const remote = git('remote','get-url','origin').replace(/\.git$/,'');
  if (![ 'https://github.com/'+repository, 'git@github.com:'+repository ].includes(remote)) {
    throw Error('Controleer origin voor ' + repository);
  }
  const groups = new Map();
  const ids = batch ? selectedIssues() : selection;
  for (const id of ids) {
    try {
      const data = execFileSync('gh',['api','repos/'+repository+'/issues/'+id],{encoding:'utf8'});
      const issue = JSON.parse(data);
      if (batch && !issue.labels.some(label=>label.name === previewLabel)) {
        throw Error('Het label '+previewLabel+' is verwijderd. Start opnieuw.');
      }
      const change = parseIssue(issue);
      if (!groups.has(change.path)) groups.set(change.path,[]);
      groups.get(change.path).push({...change,number:id});
    } catch (error) {
      if (error.code === 'ENOENT') throw Error('Installeer GitHub CLI en voer gh auth login uit.');
      throw Error('#'+id+': '+error.message);
    }
  }
  git('fetch','origin','master');
  const base = git('rev-parse','FETCH_HEAD');
  if (batch && base !== git('rev-parse','HEAD')) {
    throw Error('Master is gewijzigd. Start opnieuw vanaf de laatste master.');
  }
  const read = path => execFileSync('git',['show',base+':'+path],{encoding:'utf8',maxBuffer:8_000_000});
  const index = JSON.parse(read('public/inhoud/catalogus.json'));
  if (!['HSV','EBV'].includes(index.vertaling)) throw Error('Onbekende vertaling.');
  const bible = JSON.parse(read('public/inhoud/'+index.vertaling.toLowerCase()+'.json'));
  const files = new Map();
  for (const [path,changes] of groups) {
    const source = read(path).replaceAll('\r\n','\n');
    files.set(path,{source,updated:applyIssues(source,changes,bible)});
  }

  const branch = 'feature/review-'+ids.join('-');
  const title = 'Tekstvoorstellen ' + ids.map(id=>'#'+id).join(', ');
  const body = ids.map(id=>'Closes #'+id).join('\n');
  git('switch','-c',branch,base);
  for (const [path,file] of files) {
    const local = readFileSync(path,'utf8');
    if (local.replaceAll('\r\n','\n') !== file.source) throw Error('Controleer het bestand: '+path);
    if (local.includes('\r\n')) file.updated = file.updated.replaceAll('\n','\r\n');
  }
  for (const [path,file] of files) {
    writeFileSync(path,file.updated);
  }
  const env = {...process.env};
  delete env.GH_TOKEN;
  execFileSync(process.execPath,['tools/catalogus.mjs','public'],{stdio:'inherit',env});
  execFileSync(process.execPath,['--test','tests/*.test.mjs'],{stdio:'inherit',env});
  git('commit','-m',title,'-m',body,'--',...files.keys());
  if (publish) {
    git('push','-u','origin',branch);
    const url = execFileSync('gh',['pr','create','--repo',repository,'--draft','--base','master','--head',branch,
      '--title',title,'--body',body],{encoding:'utf8'}).trim();
    console.log(url);
    if (batch && process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT,'sha='+git('rev-parse','HEAD')+'\n');
      appendFileSync(process.env.GITHUB_STEP_SUMMARY,'['+title+']('+url+') · `'+branch+'`\n');
    }
  } else {
    console.log(`Controleer met git show HEAD. Push met git push -u origin ${branch}.\nPR naar master:\n${body}`);
  }
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    review(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
