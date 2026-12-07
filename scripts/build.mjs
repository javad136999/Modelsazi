import { mkdir, copyFile, cp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
for (const file of ['index.html', 'app.js', 'styles.css']) {
  await copyFile(resolve(root, file), resolve(dist, file));
}
await mkdir(resolve(dist, 'vendor'), { recursive: true });
await cp(resolve(root, 'node_modules/leaflet/dist'), resolve(dist, 'vendor/leaflet'), { recursive: true });
await cp(resolve(root, 'assets'), resolve(dist, 'assets'), { recursive: true });
console.log('Built static application into dist/. API functions remain in /api.');
