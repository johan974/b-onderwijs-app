import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publish } from './catalogus.mjs';

// Pages deploys the entire repository site at once. Only master supplies its root.
export async function assemble(live, preview, output) {
  for (const app of new Set([live,preview])) {
    for (const file of ['index.html','app.webmanifest','sw.js']) {
      if (!(await readFile(join(app,file))).length) throw Error('Leeg bestand: '+join(app,file));
    }
  }
  await mkdir(output);
  await cp(live,output,{recursive:true});
  const test = join(output,'test');
  await cp(preview,test,{recursive:true,errorOnExist:true,force:false});

  // Keep the name of the installed test app distinct on a phone's home screen.
  const path = join(test,'app.webmanifest');
  const manifest = JSON.parse(await readFile(path,'utf8'));
  manifest.name += ' (test)';
  manifest.short_name = 'Berea TEST';
  await writeFile(path, JSON.stringify(manifest,null,2)+'\n');
  // The service worker verifies each file, including the changed manifest.
  await publish(test);
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.env.GITHUB_EVENT_NAME === 'push') {
    await assemble('stable/dist/browser','dist2/browser','site');
  } else if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
    await assemble('dist/browser','dist/browser','site');
  } else {
    throw Error('Onbekende Pages-gebeurtenis');
  }
}
