import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyBlock, github, issueLink, citationPattern, verseHref, validMarkup } from '../src/review.ts';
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

function issue(overrides = {}) {
  const url = new URL(issueLink({
    title:'Hoop & geloof', path, line:2, date:'2026-12-29', revision:'a'.repeat(40),
    old:original, replacement, ...overrides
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
  const book = 'public/inhoud/bijbelboeken/01-genesis.html';
  assert.equal(parseIssue({...data,body:data.body.replace(path,book)}).path,book);
  assert.throws(() => parseIssue({...data,body:data.body.replace(path,'public/inhoud/studies/test.html')}));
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

test('Voorstel #41 behoudt de korte tekst en koppelt de verzen aan de volledige HSV-boeknamen', () => {
  const existing = '<a href="#vers/1_Korinthe_14:29">1 Kor 14:29</a>';
  const old = '<li>Profetie. '+existing+'.</li>';
  const text = 'Profetie (1 Kor 14:3; Op 19:10). Lees 1 Kor 14:24-25 en toets (1 Kor 14:29; 1 Thes 5:20-21).';
  const html = '<li>'+text.replace(citationPattern,ref=>'<a href="'+verseHref(ref)+'">'+ref+'</a>')+'</li>';
  assert.ok(html.includes(existing));
  assert.ok(html.includes('<a href="#vers/Openbaring_19:10">Op 19:10</a>'));
  const updated = applyIssues(source.replace('<li>Vraag</li>',old),[{path,old,replacement:html,number:41}]);
  assert.deepEqual(inspect(updated,path).references,[
    'Psalm 1:1-2','1 Korinthe 14:3','Openbaring 19:10','1 Korinthe 14:24-25','1 Korinthe 14:29','1 Thessalonicenzen 5:20-21'
  ]);
  assert.equal(validMarkup(old,html.replace('1_Korinthe_14:3"', '2_Korinthe_14:3"')),false);
});

test('Afkortingen herkennen boeknummers, punten en reeksen zonder gewone tekst te koppelen', () => {
  const text = 'Op 1 januari. Let op 3:16. Kor 14:3. 3 Kor 1:1. 2 Kor. 1:3-4,6; 2 Thes 2:1-2; Joh 3:16.';
  assert.deepEqual(text.match(citationPattern),['2 Kor. 1:3-4,6','2 Thes 2:1-2','Joh 3:16']);
  assert.equal(verseHref('2 Kor. 1:3-4,6'),'#vers/2_Korinthe_1:3-4,6');
  assert.equal(verseHref('2 Thes 2:1-2'),'#vers/2_Thessalonicenzen_2:1-2');
  assert.equal(verseHref('Joh 3:16'),'#vers/Johannes_3:16');
});

test('De HTML-pen bewaart opmaak en extra alinea’s en lijstitems in één ReviewIssue', () => {
  const extra = '<p><strong>Lees <em>rustig</em></strong><br>'+link+'</p>';
  const change = parseIssue(issue({html:true,replacement:original+'\n'+extra}));
  assert.equal(applyIssues(source,[change]),source.replace(original,original+'\n'+extra));
  const old = '<li>Vraag</li>';
  const list = '<h1>Studie</h1>\n<ul>'+old+'<li>Slot</li></ul>';
  const proposal = parseIssue(issue({html:true,old,replacement:old+'\n<li><em>Antwoord</em></li>'}));
  assert.equal(applyIssues(list,[proposal]),list.replace(old,proposal.replacement));
  for (const html of ['<p>Fout</p>',old+'<li></li>',old+'<li><strong>Fout</em></li>',
    old+'<li onclick="x">Fout</li>',old+'<li><script>x</script></li>',old+'<li>Fout</li>tekst',
    old+'<li>'+link.replace('Psalm_1','Psalm_2')+'</li>',old+'<li>\n```\n</li>']) {
    assert.equal(validMarkup(old,html,true),false);
    assert.throws(() => applyIssues(list,[{...proposal,replacement:html}]));
  }
});

test('Een leeg voorstel verwijdert precies het gekozen blok en beschermt gewijzigde bronregels', () => {
  for (const old of [original,'<li>Vraag</li>']) {
    for (const html of [true,false]) {
      const change = parseIssue(issue({old,replacement:'',html}));
      assert.equal(applyIssues(source,[change]),source.replace(old,''));
      assert.throws(() => applyIssues(source+old,[change]));
      assert.throws(() => applyIssues(source.replace(old,''),[change]));
    }
  }
  assert.ok(emptyBlock('  ',original));
  assert.ok(emptyBlock('<p><em> </em><br></p>',original));
  assert.ok(emptyBlock('<li></li>','<li>Vraag</li>'));
  assert.equal(emptyBlock('<p></p><p>Lees.</p>',original),false);
  assert.equal(emptyBlock('<p><script></script></p>',original),false);
});

test('Issues weigeren scripts, extra alinea’s in tekstmodus en misleidende of externe koppelingen', () => {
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
