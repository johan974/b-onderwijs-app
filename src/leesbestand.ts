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

export function readingBackup(values:ReadonlyMap<string,string>, now = new Date()) {
  const personal = [...values].filter(([key,value])=>validReadingValue(key,value));
  const data = {thema:'dag',grootte:'19',...Object.fromEntries(personal)};
  const pad = (value:number) => String(value).padStart(2,'0');
  const date = now.getFullYear()+pad(now.getMonth()+1)+pad(now.getDate());
  const time = pad(now.getHours())+pad(now.getMinutes())+pad(now.getSeconds());
  const file = new File([JSON.stringify({format:backupFormat,data})],
    `berea-student-${date}-${time}.json`,{type:'application/json'});
  if (file.size > backupLimit) throw Error('De leesgegevens zijn te groot om te exporteren.');
  return file;
}

// Some mobile browsers accept JSON in canShare but block .json when opening the share menu.
export function shareBackup(file:File, browser:Pick<Navigator,'canShare' | 'share'>) {
  if (!browser.share || !browser.canShare) return;
  const textFile = new File([file],file.name.replace(/\.json$/,'.txt'),{type:'text/plain'});
  for (const candidate of [textFile,file]) {
    const data = {files:[candidate]};
    if (browser.canShare(data)) return browser.share(data);
  }
}

export async function readBackup(file:Blob) {
  if (file.size > backupLimit) throw Error('Kies een bestand van maximaal 2 MB.');
  const invalid = Error('Ongeldig bestand. Kies een .json- of .txt-bestand uit Mijn leesgegevens.');
  let backup:unknown;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    throw invalid;
  }
  if (!backup || typeof backup !== 'object'
    || !('format' in backup) || !('data' in backup)
    || typeof backup.format !== 'string'
    || ![backupFormat,'berea-leesgegevens-v0','berea-leesgegevens'].includes(backup.format)
    || !backup.data || typeof backup.data !== 'object'
    || Array.isArray(backup.data)) throw invalid;
  const entries = Object.entries(backup.data);
  const values = new Map<string,string>();
  for (const [key,raw] of entries) {
    const value = typeof raw === 'number' && (key === 'grootte' || key.startsWith('positie:'))
      ? String(raw) : raw;
    if (validReadingValue(key,value)) values.set(key,value);
  }
  if (!values.size) throw Error('Geen bruikbare leesgegevens gevonden in dit bestand.');
  return {values,skipped:entries.length-values.size};
}
