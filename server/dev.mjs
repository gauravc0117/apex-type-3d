import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const wsProc = spawn('node', ['server/index.mjs'], {
  stdio: 'inherit',
  shell: isWin,
});

const viteProc = spawn(npmCmd, ['run', 'dev', '--', '--port', '5173', '--strictPort'], {
  stdio: 'inherit',
  shell: isWin,
});

function shutdown() {
  try {
    wsProc.kill();
  } catch {
    // ignore
  }
  try {
    viteProc.kill();
  } catch {
    // ignore
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
wsProc.on('exit', (code) => {
  if (code && code !== 0) shutdown();
});
viteProc.on('exit', (code) => {
  if (code && code !== 0) shutdown();
});
