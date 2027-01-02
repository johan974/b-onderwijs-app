import { cp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publish } from './catalogus.mjs';

export async function copyWithLauncher(source, destination, name) {
  await cp(source,destination,{recursive:true,errorOnExist:true,force:false});
  const path = join(destination,'app.webmanifest');
  const manifest = JSON.parse(await readFile(path,'utf8'));
  const index = join(destination,'index.html');
  const html = await readFile(index,'utf8');
  const title = /(<meta name="apple-mobile-web-app-title" content=")[^"]+"/;
  if (!title.test(html)) throw Error('Ontbrekende naam voor het beginscherm in '+index);
  await writeFile(index,html.replace(title,`$1${name}"`));
  manifest.name = name;
  manifest.short_name = name;
  await writeFile(path,JSON.stringify(manifest,null,2)+'\n');
  // Both launcher files are verified by the offline worker.
  await publish(destination);
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await copyWithLauncher('dist/browser','dist/redactie','Berea redactie');
}
