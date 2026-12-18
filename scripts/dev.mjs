import { spawn } from 'node:child_process';
import process from 'node:process';

const children = [];

function startProcess(name, command, args) {
  const child = spawn(command, args, {
    stdio: 'inherit',
    env: process.env,
  });
  children.push(child);
  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  return child;
}

startProcess('api', process.execPath, ['--watch', 'server/index.mjs']);
startProcess('vite', process.execPath, ['node_modules/vite/bin/vite.js']);

function shutdown() {
  for (const child of children) {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
