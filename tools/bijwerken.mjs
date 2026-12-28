import { cp, mkdir, readdir, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { publish } from './catalogus.mjs';

// Reuse Angular's output, including its original file names. Keep the existing
// release intact until validation of the new directory has succeeded.
const base = 'dist/browser';
const output = 'dist/publicatie';
await publish('public');
await mkdir(output,{recursive:true});
for (const file of await readdir(base)) {
  if (/^(index\.html|app\.webmanifest|[\w-]+\.(js|css))$/.test(file) && file !== 'sw.js') {
    await copyFile(join(base,file),join(output,file));
  }
}
await cp(join(base,'media'),join(output,'media'),{recursive:true});
for (const name of ['beelden','inhoud','introductie.html','over.html','stijlen.html','externe-hulpmiddelen.html']) {
  await cp(join('public',name),join(output,name),{recursive:true});
}
await publish(output);
console.log('Publicatiemap: dist/publicatie');
