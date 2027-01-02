import { cp, mkdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyWithLauncher } from './launcher.mjs';

// Pages deploys the entire repository site at once. Only master supplies its root.
export async function assemble(live, preview, output) {
  for (const app of new Set([live,preview])) {
    for (const file of ['index.html','app.webmanifest','sw.js']) {
      if (!(await readFile(join(app,file))).length) throw Error('Leeg bestand: '+join(app,file));
    }
  }
  await mkdir(output);
  await cp(live,output,{recursive:true});
  await copyWithLauncher(preview,join(output,'test'),'Berea TEST');
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.env.OUTPUT_DIR === 'dist2') {
    await assemble('stable/dist/browser','dist2/browser','site');
  } else if (process.env.OUTPUT_DIR === 'dist') {
    await assemble('dist/browser','dist/browser','site');
  } else {
    throw Error('Onbekende uitvoermap voor Pages');
  }
}
