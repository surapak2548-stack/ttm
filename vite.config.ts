import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';

function sh(cmd: string): string {
  try {
    return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}

const run = process.env.GITHUB_RUN_NUMBER ?? 'local';
const sha = (process.env.GITHUB_SHA ?? sh('git rev-parse HEAD') ?? '').slice(0, 7) || 'dev';
const channel = process.env.TTM_CHANNEL ?? 'prod';

export default defineConfig({
  base: process.env.TTM_BASE ?? './',
  define: {
    __BUILD__: JSON.stringify(`${run}-${sha}`),
    __CHANNEL__: JSON.stringify(channel),
  },
  build: { target: 'es2022', sourcemap: true },
  server: { host: true },
});
