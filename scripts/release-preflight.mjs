import { execFileSync } from 'node:child_process';

const strict = process.argv.includes('--strict');
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const commands = [
  ['public release scan', ['run', 'public:check']],
  ['media provenance consistency', ['run', 'media:provenance:check']],
  ['Pages build', ['run', 'build:pages']],
  ['Pages artifact smoke check', ['run', 'pages:check']],
];

const failures = [];
for (const [label, args] of commands) {
  try {
    execFileSync(npmCommand, args, { cwd: process.cwd(), stdio: 'inherit', shell: process.platform === 'win32' });
  } catch {
    failures.push(label);
  }
}

try {
  const remotes = execFileSync('git', ['remote'], { cwd: process.cwd(), encoding: 'utf8' }).trim();
  if (!remotes) failures.push('Git remote configured');
} catch {
  failures.push('Git remote configured');
}

if (strict) {
  try {
    execFileSync(npmCommand, ['run', 'media:provenance:strict'], { cwd: process.cwd(), stdio: 'inherit', shell: process.platform === 'win32' });
  } catch {
    failures.push('strict media provenance approval');
  }
}

if (failures.length) {
  console.error(JSON.stringify({ status: 'blocked', strict, failures }, null, 2));
  process.exit(2);
}

console.log(JSON.stringify({ status: 'ready-for-remote-review', strict, checks: commands.map(([label]) => label), note: 'Remote push is intentionally not performed by this command.' }, null, 2));
