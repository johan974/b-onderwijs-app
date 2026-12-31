export function linesFor(ref: string, bible: Record<string,string>) {
  // A dash between verse numbers alone (e.g. 3:16-18) stays within one chapter.
  const span = /^(.+) (\d{1,3})(?::(\d{1,3}))?-(\d{1,3})(?::(\d{1,3}))?$/.exec(ref);
  if (span && (!span[3] || span[5])) {
    const [, book, first, start, last, end] = span;
    const firstChapter = Number(first);
    const lastChapter = Number(last);
    if (Boolean(start) !== Boolean(end) || firstChapter < 1 || lastChapter <= firstChapter || lastChapter > 150) return [];
    const passage = [];
    for (let chapter = firstChapter; chapter <= lastChapter; chapter++) {
      const name = book + ' ' + chapter;
      const from = chapter === firstChapter && start ? Number(start) : 1;
      const to = chapter === lastChapter && end ? Number(end) : chapterEnd(name, bible);
      if (from < 1 || to < from || to > 200) return [];
      for (let verse = from; verse <= to; verse++) {
        const n = chapter + ':' + verse;
        const text = bible[book + ' ' + n];
        if (start || verse === 1 || text) passage.push({ n, text });
      }
    }
    return passage;
  }

  const [chapter, range] = ref.split(':');
  const numbers = new Set<number>();
  if (range) {
    for (const part of range.split(',')) {
      const [from, to = from] = part.split('-').map(Number);
      if (!Number.isInteger(from) || from < 1 || !Number.isInteger(to) || to < from || to > 200) return [];
      for (let i = from; i <= to; i++) numbers.add(i);
    }
  } else {
    const last = chapterEnd(chapter, bible);
    // Chapter links require verse 1 and can also show other locally available verses.
    for (let i = 1; i <= last; i++) {
      if (i === 1 || bible[chapter + ':' + i]) numbers.add(i);
    }
  }
  return [...numbers].sort((a,b) => a-b).map(n => ({ n, text: bible[chapter + ':' + n] }));
}

function chapterEnd(chapter: string, bible: Record<string,string>) {
  let last = 0;
  for (const key of Object.keys(bible)) {
    if (key.startsWith(chapter + ':')) last = Math.max(last, Number(key.split(':')[1]));
  }
  return last;
}
