import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const gatewayRoot = join(process.cwd(), 'services', 'ai-gateway');
const configuredPython = process.env.AI_GATEWAY_PYTHON;
const venvPython = process.platform === 'win32'
  ? join(gatewayRoot, '.venv', 'Scripts', 'python.exe')
  : join(gatewayRoot, '.venv', 'bin', 'python');
const python = configuredPython || (existsSync(venvPython) ? venvPython : undefined);

if (!python) {
  console.error('AI Gateway virtual environment is missing. Run the setup steps in services/ai-gateway/README.md first.');
  process.exit(1);
}

const result = spawnSync(python, ['-m', 'pytest', '-q', '-c', 'pyproject.toml', 'tests'], {
  cwd: gatewayRoot,
  stdio: 'inherit',
});

process.exit(result.status ?? 1);

