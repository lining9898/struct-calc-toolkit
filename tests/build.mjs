import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Script } from 'node:vm';

const target = process.argv[2] || mkdtempSync(join(tmpdir(), 'struct-build-'));
if (existsSync(target) && readdirSync(target).length) throw Error('Build directory must be empty');
mkdirSync(target, { recursive: true });
const html = readFileSync('index.html', 'utf8');
const files = [...html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="(src\/[^"?]+)/g)].map(m => m[1]);
if (!files.length) throw Error('No local assets found');
for (const path of files) {
  const code = readFileSync(path, 'utf8');
  if (path.endsWith('.js')) new Script(code, { filename: path });
}
for (const path of ['index.html', 'src']) cpSync(path, join(target, path), { recursive: true });
console.log('Validated', files.length, 'assets. Static build:', target);
