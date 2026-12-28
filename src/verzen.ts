export function linesFor(ref: string, bible: Record<string,string>) {
  const [chapter, range] = ref.split(':');
  const numbers = new Set<number>();
  if (range) {
    for (const part of range.split(',')) {
      const [from, to = from] = part.split('-').map(Number);
      if (!Number.isInteger(from) || from < 1 || !Number.isInteger(to) || to < from || to > 200) return [];
      for (let i = from; i <= to; i++) numbers.add(i);
    }
  } else {
    for (const key of Object.keys(bible)) {
      if (key.startsWith(chapter + ':')) numbers.add(Number(key.split(':')[1]));
    }
  }
  return [...numbers].sort((a,b) => a-b).map(n => ({ n, text: bible[chapter + ':' + n] }));
}
