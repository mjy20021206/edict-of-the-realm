import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const forbiddenName = /(^|\/)(\.env(?:\..+)?|.*\.(?:pem|key|p12|pfx))$/iu;
const suspiciousValue = /(?:sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|AKIA[0-9A-Z]{16})/gu;
const files = execFileSync('git', ['-c', 'core.quotepath=false', 'ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split(/\r?\n/u).map((file) => file.trim()).filter(Boolean);
const problems = [];
for (const file of files) {
  if (forbiddenName.test(file) && file !== '.env.example') { problems.push(`forbidden sensitive filename: ${file}`); continue; }
  const absolute = resolve(root, file);
  if (!existsSync(absolute)) { problems.push(`tracked file is missing from the worktree: ${file}`); continue; }
  if (statSync(absolute).size > 20 * 1024 * 1024) problems.push(`tracked file exceeds 20 MiB review limit: ${file}`);
  if (/\.(?:png|jpe?g|webp|gif|mp3|wav|woff2?|zip|pdf)$/iu.test(file)) continue;
  if (suspiciousValue.test(readFileSync(absolute, 'utf8'))) problems.push(`possible credential pattern in: ${file}`);
  suspiciousValue.lastIndex = 0;
}
if (problems.length) { console.error('Public release check failed:\n' + problems.map((problem) => `- ${problem}`).join('\n')); process.exit(1); }
console.log(`public release check passed (${files.length} tracked files scanned)`);
