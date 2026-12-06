import { mkdir, copyFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
for (const file of ['index.html', 'app.js', 'styles.css']) {
  await copyFile(resolve(root, file), resolve(dist, file));
}
console.log('Built static application into dist/. API functions remain in /api for Vercel.');
