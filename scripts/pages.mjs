import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';

// Online edits commit records directly. Never replace them during a site build.
mkdirSync('docs/assets', {recursive:true});
for (const entry of readdirSync('docs/assets')) {
  if (/^index-[\w-]+\.(js|css)$/.test(entry)) rmSync('docs/assets/'+entry);
}
for (const entry of readdirSync('dist/client')) {
  if (entry !== 'records.json') cpSync('dist/client/'+entry, 'docs/'+entry, {recursive:true});
}
