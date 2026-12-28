import type { Catalog, Study } from './inhoud';

export function studyRoute(group:string, study:Study) {
  return group + '/' + study.path.split('/').pop()!.slice(0,-5);
}

export function startRoute(catalog:Catalog, saved:string) {
  const topic = catalog.topics.find(s => s.path === saved);
  if (topic) return studyRoute('onderwerpen',topic);
  for (const series of catalog.series) {
    const part = series.parts.find(s => s.path === saved);
    if (part) return studyRoute('series/'+series.id,part);
  }
  return 'introductie';
}
