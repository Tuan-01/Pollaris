import { env } from './config/env';
import { createApp } from './app';
import { prisma } from './lib/prisma';

const server = createApp().listen(env.PORT, () => {
  console.log(`Pollaris API listening on http://localhost:${env.PORT}`);
});

let shuttingDown = false;

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down`);

  const forceTimer = setTimeout(() => {
    void prisma.$disconnect().finally(() => process.exit(0));
  }, 5000);
  forceTimer.unref();

  server.close(async () => {
    clearTimeout(forceTimer);
    await prisma.$disconnect();
    process.exit(0);
  });
  server.closeAllConnections?.();
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('message', (msg) => {
  if (msg === 'shutdown') {
    void shutdown('IPC:shutdown');
  }
});

if (process.env.GRACEFUL_STDIN_SHUTDOWN === '1') {
  process.stdin.resume();
  process.stdin.on('end', () => void shutdown('STDIN_EOF'));
}
