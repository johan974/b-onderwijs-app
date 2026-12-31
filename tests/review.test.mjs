import { test } from 'node:test';
import assert from 'node:assert/strict';
import { github, issueLink, citationPattern, verseHref, validMarkup } from '../src/review.ts';
import { parseIssue, applyIssues, previewIds } from '../tools/review.mjs';
import { inspect } from '../tools/catalogus.mjs';
import { complete } from '../tools/hsv.mjs';

test('De preview heeft één vaste volgorde en weigert een lege of te grote selectie', () => {
  assert.deepEqual(previewIds([{number:22},{number:3}],[]),['3','22']);
  assert.deepEqual(previewIds([{number:3}],['feature/review-13']),['3']);
  assert.throws(() => previewIds([],[]),/ready-for-preview/);
  assert.throws(() => previewIds(Array.from({length:21},(_,i)=>({number:i+1})),[]),/20/);
  assert.throws(() => previewIds([{number:'1; echo test'}],[]),/Ongeldige/);
  assert.throws(() => previewIds([{number:3},{number:3}],[]),/dubbele/);
});

test('Een voorstel in een open review-PR blokkeert ook een deels overlappende selectie', () => {
  assert.throws(() => previewIds([{number:3},{number:17}],['feature/review-2-3-4']),/#3/);
});

const path = 'public/inhoud/studies/geloof/deel-1.html';
const link = '<a href="#vers/Psalm_1:1-2">Psalm 1:1-2</a>';
const original = '<p>Lees '+link+' &amp; bid.</p>';
const replacement = '<p>Lees rustig '+link+' &amp; bid.</p>';
const source = '<h1>Studie</h1>\n'+original+'\n<li>Vraag</li>\n';

function issue() {
  const url = new URL(issueLink({
    title:'Hoop & geloof', path, line:2, date:'2026-12-29', revision:'a'.repeat(40),
    old:original, replacement
  }));
  assert.equal(url.origin+url.pathname,github+'/issues/new');
  return {state:'open',...Object.fromEntries(url.searchParams)};
}

test('Het vooraf ingevulde issue bewaart de bronversie, datum en beide HTML-blokken', () => {
  const data = issue();
  assert.match(data.title,/Hoop & geloof.*2026-12-29/);
  assert.ok(data.body.includes('/blob/'+'a'.repeat(40)+'/'+path+'#L2'));
  assert.ok(data.body.includes('/blob/master/'+path+'#L2'));
  assert.deepEqual(parseIssue({...data,body:data.body.replaceAll('\n','\r\n')}),{path,old:original,replacement});
  assert.throws(() => parseIssue({...data,state:'closed'}));
  assert.throws(() => parseIssue({...data,pull_request:{}}));
  assert.throws(() => parseIssue({...data,body:data.body.replace(path,'public/inhoud/../test.html')}));
});

test('Meerdere voorstellen wijzigen uitsluitend hun eigen alinea en behouden de Bijbelkoppelingen', async () => {
  const edits = [
    {...parseIssue(issue()),number:12},
    {path,number:13,old:'<li>Vraag</li>',replacement:'<li>Een vraag?</li>'}
  ];
  const updated = applyIssues(source,edits);
  assert.equal(updated,'<h1>Studie</h1>\n'+replacement+'\n<li>Een vraag?</li>\n');
  assert.throws(() => applyIssues(source.replace('Lees','Bekijk'),edits),/#12/);
  assert.throws(() => applyIssues(source+original,edits),/#12/);
  assert.throws(() => applyIssues(source,[edits[0],edits[0]]),/#12/);
  const refs = inspect(updated,path).references;
  const partial = '<div id="currentBookName">Psalm 1</div><div class="bible-content"><!--SOV:1-->Eén<!--EOV:1--></div>';
  await assert.rejects(complete({'Psalm 1:1':'a'},refs,()=>partial),/Psalm 1:2/);
});

test('Redactie kan verzen toevoegen, vervangen en verwijderen', () => {
  const text = 'Regel 20 (1 Korinthe 14:3; Openbaring 19:10). Psalm 23 en Efeze 4:26-27,31-32.';
  assert.deepEqual(text.match(citationPattern),['1 Korinthe 14:3','Openbaring 19:10','Psalm 23','Efeze 4:26-27,31-32']);
  const linked = text.replace(citationPattern,ref=>'<a href="'+verseHref(ref)+'">'+ref+'</a>');
  for (const html of ['<p>Lees.</p>','<p>'+linked+'</p>',original.replace(link,link+' '+linked)]) {
    const updated = applyIssues(source,[{path,old:original,replacement:html,number:33}]);
    assert.ok(updated.includes(html));
  }
});

test('Issues weigeren scripts, extra alinea’s en misleidende of externe koppelingen', () => {
  for (const html of ['<p><script>1</script></p>','<p>Een</p><p>Twee</p>',
    replacement.replace('Psalm_1','Psalm_2'),replacement.replace('Lees','Lees Psalm 3:2'),
    replacement.replace('rustig','<em onclick="test()">rustig</em>')]) {
    const change = {...parseIssue(issue()),replacement:html,number:12};
    assert.throws(() => applyIssues(source,[change]));
  }
  for (const href of ['https://example.org','javascript:alert(1)','#vers/Psalm_2:1-2','#vers/Psalm_1:1-2" onclick="x']) {
    const html = replacement.replace('#vers/Psalm_1:1-2',href);
    assert.equal(validMarkup(original,html),false);
    assert.throws(() => applyIssues(source,[{path,old:original,replacement:html,number:33}]));
  }
});
