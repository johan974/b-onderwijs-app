import type { Catalog, Study } from './inhoud';

export function studyRoute(study:Study) {
  return study.path.replace(/^inhoud\//,'').slice(0,-'.html'.length);
}

// Keep the original reading keys independent of the new folders.
export function readingKey(study:Study) {
  const [theme, subject, file] = studyRoute(study).split('/');
  if (theme === 'onderwerpen') return 'inhoud/'+file+'.html';
  if (theme === 'boeken') return 'inhoud/'+subject+'/'+file+'.html';
  return study.path;
}

function savedStudy(catalog:Catalog, saved:string) {
  if (!saved) return;
  for (const theme of catalog.themes) {
    for (const subject of theme.subjects) {
      const part = subject.parts.find(p => readingKey(p) === saved);
      if (part) return part;
    }
  }
  return undefined;
}

export function startRoute(catalog:Catalog, saved:string) {
  const part = savedStudy(catalog,saved);
  return part ? studyRoute(part) : 'introductie';
}

export function resolveRoute(catalog:Catalog, route:string) {
  if (route === 'series' || route.startsWith('series/')) return route.replace(/^series/,'boeken');
  const [theme, id, ...rest] = route.split('/');
  if (theme === 'onderwerpen' && id && !rest.length) {
    const subjects = catalog.themes.find(t => t.id === theme)?.subjects ?? [];
    if (!subjects.some(s => s.id === id)) {
      const part = savedStudy(catalog,'inhoud/'+id+'.html');
      if (part) return studyRoute(part);
    }
  }
  return route;
}
