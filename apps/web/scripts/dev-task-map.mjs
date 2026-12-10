import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const service = new URL('../../../services/task-map-api/src/server.mjs', import.meta.url);
const existingEnv = new URL('../../../apps/server/.env', import.meta.url);
let existing = {};
try { existing = parseEnv(readFileSync(existingEnv, 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const backend = spawn(process.execPath, [fileURLToPath(service)], {
  stdio: 'inherit', env: {
    ...process.env,
    TASK_MAP_API_KEY: process.env.TASK_MAP_API_KEY || existing.DAILY_INSIGHT_API_KEY || '',
    TASK_MAP_BASE_URL: process.env.TASK_MAP_BASE_URL || existing.DAILY_INSIGHT_BASE_URL || '',
    TASK_MAP_MODEL: process.env.TASK_MAP_MODEL || existing.DAILY_INSIGHT_MODEL || '',
    TASK_MAP_PORT: '4181',
  },
});
const frontend = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url)), 'dev', '--hostname', '127.0.0.1', '-p', '4179'], {
  cwd: fileURLToPath(root), stdio: 'inherit', env: { ...process.env, NEXT_PUBLIC_APP_MODE: 'local', TASK_MAP_BACKEND_URL: 'http://127.0.0.1:4181' },
});
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  backend.kill('SIGTERM'); frontend.kill('SIGTERM');
  process.exitCode = code;
}
backend.on('exit', (code) => stop(code || 0));
frontend.on('exit', (code) => stop(code || 0));
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
