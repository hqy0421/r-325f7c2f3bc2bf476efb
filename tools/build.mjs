
import { readdir, mkdir, copyFile, rm } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const dest = resolve(root, 'dist');
if (dest !== root + sep + 'dist') {
  throw new Error('Dist must be inside the project.');
}
await rm(dest, { recursive: true, force: true });
const groups = ['gallery', 'transition', 'capture', 'analysis', 'review', 'publish', 'art', 'local'];
const roots = ['index.html', 'theme.css', 'desk.js', 'favicon.png', 'package.json'];
async function item(relative) {
  const input = join(root, relative);
  if (/\.(?:js|mjs)$/.test(relative)) {
    const check = spawnSync(process.execPath, ['--check', input], { encoding: 'utf8' });
    if (check.status !== 0) {
      throw new Error(input + '\n' + check.stderr);
    }
  }
  await copyFile(input, join(dest, relative));
}
await mkdir(dest, { recursive: true });
await Promise.all(roots.map(item));
let copied = roots.length;
for (const group of groups) {
  await mkdir(join(dest, group));
  const paths = await readdir(join(root, group));
  await Promise.all(paths.map(name => item(group + '/' + name)));
  copied += paths.length;
}
console.log('Built ' + copied + ' workbench assets in dist.');
