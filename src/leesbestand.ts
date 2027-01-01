const backupFormat = 'berea-leesgegevens-v1';
const backupLimit = 2 * 1024 * 1024;
const keys = /^(thema|rubriek|grootte|onderwerpen|laatste-studie|(?:verder|series)\/[a-z0-9-]+|(?:gelezen|positie):inhoud\/(?:[a-z0-9-]+\/){0,2}[a-z0-9-]+\.html)$/;

export function validReadingValue(key:string, value:unknown):value is string {
  if (!keys.test(key) || typeof value !== 'string') return false;
  if (key === 'thema') return value === 'dag' || value === 'nacht';
  if (key === 'rubriek') return /^[a-z0-9-]+$/.test(value);
  if (key === 'grootte') return /^(1[6-9]|2\d|30)$/.test(value);
  if (key.startsWith('positie:')) return /^\d{1,8}$/.test(value);
  if (key.startsWith('gelezen:')) return value === 'ja';
  return /^inhoud\/(?:[a-z0-9-]+\/){0,2}[a-z0-9-]+\.html$/.test(value);
}

export function readingBackup(values:ReadonlyMap<string,string>) {
  const personal = [...values].filter(([key,value])=>validReadingValue(key,value));
  const data = {thema:'dag',grootte:'19',...Object.fromEntries(personal)};
  const file = new Blob([JSON.stringify({format:backupFormat,data})],{type:'application/json'});
  if (file.size > backupLimit) throw Error('De leesgegevens zijn te groot om te exporteren.');
  return file;
}

export async function readBackup(file:Blob) {
  if (file.size > backupLimit) throw Error('Kies een bestand van maximaal 2 MB.');
  const invalid = Error('Ongeldig bestand. Kies een JSON-bestand uit Mijn leesgegevens.');
  let backup:unknown;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    throw invalid;
  }
  if (!backup || typeof backup !== 'object' || Object.keys(backup).length !== 2
    || !('format' in backup) || !('data' in backup)
    || backup.format !== backupFormat || !backup.data || typeof backup.data !== 'object'
    || Array.isArray(backup.data)) throw invalid;
  const entries = Object.entries(backup.data);
  const values = new Map<string,string>();
  for (const [key,value] of entries) {
    if (!validReadingValue(key,value)) throw invalid;
    values.set(key,value);
  }
  if (!values.size) throw invalid;
  return values;
}
