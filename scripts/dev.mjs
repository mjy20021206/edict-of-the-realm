import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const viteCli = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const userInfoFallback = fileURLToPath(new URL('./node-userinfo-fallback.cjs', import.meta.url));

const children = [
  spawn(process.execPath, ['--require', userInfoFallback, '--env-file-if-exists=.env.local', '--import', 'tsx', 'server/api/index.ts'], { stdio: 'inherit' }),
  spawn(process.execPath, [viteCli, '--host', '127.0.0.1'], { stdio: 'inherit' }),
];

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}

for (const child of children) {
  child.on('exit', (code) => {
    if (!stopping && code && code !== 0) stop(code);
  });
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
