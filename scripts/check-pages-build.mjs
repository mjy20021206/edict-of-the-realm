import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const projectRoot = process.cwd();
const distRoot = resolve(projectRoot, 'dist');
const indexPath = join(distRoot, 'index.html');
const problems = [];

if (!existsSync(indexPath)) {
  problems.push('missing dist/index.html; run npm run build:pages first');
} else {
  const html = readFileSync(indexPath, 'utf8');
  const references = [...html.matchAll(/(?:src|href)="([^"]+)"/gu)].map((match) => match[1]);
  for (const reference of references) {
    if (/^(?:https?:|data:|#)/iu.test(reference)) continue;
    if (!reference.startsWith('./')) {
      problems.push(`local Pages reference must be relative: ${reference}`);
      continue;
    }
    const target = resolve(distRoot, reference.slice(2));
    const relativeTarget = relative(distRoot, target);
    if (relativeTarget.startsWith('..') || !existsSync(target)) problems.push(`missing local Pages asset: ${reference}`);
  }
  if (!references.some((reference) => reference.startsWith('./assets/'))) problems.push('no relative Vite asset bundle found');
}

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = join(directory, entry.name);
    return entry.isDirectory() ? walk(target) : [target];
  });
}

if (!existsSync(distRoot)) problems.push('missing dist directory');
const files = existsSync(distRoot) ? walk(distRoot) : [];
const bytes = files.reduce((total, file) => total + statSync(file).size, 0);

if (problems.length) {
  console.error(`Pages build check failed:\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  process.exit(1);
}

console.log(JSON.stringify({ status: 'passed', distFiles: files.length, distBytes: bytes, entry: 'dist/index.html', localReferences: 'relative-and-existing' }, null, 2));
