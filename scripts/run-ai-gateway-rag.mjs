import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const gatewayRoot = join(process.cwd(), 'services', 'ai-gateway');
const venvPython = process.platform === 'win32'
  ? join(gatewayRoot, '.venv', 'Scripts', 'python.exe')
  : join(gatewayRoot, '.venv', 'bin', 'python');
const python = process.env.AI_GATEWAY_PYTHON || venvPython;

if (!existsSync(python) && !process.env.AI_GATEWAY_PYTHON) {
  console.error('AI Gateway virtual environment is missing. Run the setup steps in services/ai-gateway/README.md first.');
  process.exit(1);
}

const result = spawnSync(python, ['-m', 'app.rag_admin', ...process.argv.slice(2)], {
  cwd: gatewayRoot,
  stdio: 'inherit',
});

if (result.error) {
  console.error(`Could not start AI Gateway Python: ${result.error.message}`);
}
process.exit(result.status ?? 1);

