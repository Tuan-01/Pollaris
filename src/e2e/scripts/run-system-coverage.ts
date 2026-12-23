import fs from 'fs';
import path from 'path';
import { spawn, spawnSync, type ChildProcess } from 'child_process';

const E2E_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(E2E_DIR, '..', '..');
const SERVER_DIR = path.join(REPO_ROOT, 'src', 'server');
const CLIENT_DIR = path.join(REPO_ROOT, 'src', 'client');
const V8_COVERAGE_DIR = path.join(REPO_ROOT, '.v8-coverage-system');
const SYSTEM_REPORTS_DIR = path.join(REPO_ROOT, 'coverage', 'system-server');

function parseEnvFile(filePath: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(filePath)) return out;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    out[key] = val;
  }
  return out;
}

function killTree(pid: number | undefined): void {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'ignore' });
  } else {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // ignore if already exited
    }
  }
}

async function stopBackendGracefully(proc: ChildProcess): Promise<void> {
  if (proc.exitCode !== null) return;

  const exited = new Promise<void>((resolve) => {
    proc.once('exit', () => resolve());
  });

  try {
    if (proc.connected) {
      proc.send('shutdown');
    }
  } catch {
    // fallback to stdin/SIGTERM below
  }

  try {
    proc.stdin?.end();
  } catch {
    // ignore
  }

  if (process.platform !== 'win32') {
    try {
      proc.kill('SIGTERM');
    } catch {
      // ignore
    }
  }

  const timeout = new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 8000));
  const outcome = await Promise.race([exited.then(() => 'exited' as const), timeout]);
  if (outcome === 'timeout') {
    console.warn('[system-coverage] Backend did not exit within 8s, forcing termination.');
    killTree(proc.pid);
  }
}

async function waitForUrl(url: string, timeoutMs = 45_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // keep polling
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function runStepOrThrow(cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): void {
  const res = spawnSync(cmd, args, { cwd, env, stdio: 'inherit' });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(' ')}`);
  }
}

async function main(): Promise<void> {
  const testEnv = parseEnvFile(path.join(SERVER_DIR, '.env.test'));
  const databaseUrl = process.env.DATABASE_URL || testEnv.DATABASE_URL;
  const jwtSecret =
    process.env.JWT_SECRET ||
    testEnv.JWT_SECRET ||
    'pollaris-system-coverage-secret-key-at-least-32-chars';

  if (!databaseUrl) {
    throw new Error(
      'Missing DATABASE_URL. Configure src/server/.env.test (default localhost:5433/pollaris_test) or set DATABASE_URL.',
    );
  }
  const dbPath = new URL(databaseUrl).pathname;
  if (!/test/i.test(dbPath)) {
    throw new Error(
      `Refusing to run system coverage: DATABASE_URL must target a *test* database (got "${dbPath}")`,
    );
  }

  const serverEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ...testEnv,
    NODE_ENV: 'test',
    PORT: '4000',
    DATABASE_URL: databaseUrl,
    JWT_SECRET: jwtSecret,
    CORS_ORIGIN: 'http://localhost:3000',
    GEMINI_API_KEY: '',
    GRACEFUL_STDIN_SHUTDOWN: '1',
  };

  console.log('1/6 Building backend with sourcemaps...');
  const tscBin = path.join(SERVER_DIR, 'node_modules', 'typescript', 'bin', 'tsc');
  runStepOrThrow(process.execPath, [tscBin, '-p', 'tsconfig.build.json'], SERVER_DIR, serverEnv);

  if (!fs.existsSync(path.join(CLIENT_DIR, '.next', 'BUILD_ID')) || process.env.REBUILD_CLIENT === '1') {
    console.log('    Building frontend production bundle...');
    const nextBin = path.join(CLIENT_DIR, 'node_modules', 'next', 'dist', 'bin', 'next');
    runStepOrThrow(process.execPath, [nextBin, 'build'], CLIENT_DIR, {
      ...process.env,
      NEXT_PUBLIC_API_URL: 'http://localhost:4000',
    });
  }

  console.log('2/6 Resetting, migrating & seeding isolated test database...');
  const prismaBin = path.join(SERVER_DIR, 'node_modules', 'prisma', 'build', 'index.js');
  runStepOrThrow(
    process.execPath,
    [prismaBin, 'migrate', 'reset', '--force', '--skip-seed'],
    SERVER_DIR,
    serverEnv,
  );
  const serverTsxBin = path.join(SERVER_DIR, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  runStepOrThrow(process.execPath, [serverTsxBin, 'prisma/seed.ts'], SERVER_DIR, serverEnv);

  console.log('3/6 Starting instrumented backend (NODE_V8_COVERAGE) & frontend...');
  fs.rmSync(V8_COVERAGE_DIR, { recursive: true, force: true });
  fs.mkdirSync(V8_COVERAGE_DIR, { recursive: true });

  const serverProc = spawn(process.execPath, ['dist/index.js'], {
    cwd: SERVER_DIR,
    env: {
      ...serverEnv,
      NODE_V8_COVERAGE: V8_COVERAGE_DIR,
    },
    stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
  });
  serverProc.stderr?.on('data', (d) => process.stderr.write(`[server] ${d}`));

  const nextBin = path.join(CLIENT_DIR, 'node_modules', 'next', 'dist', 'bin', 'next');
  const clientProc = spawn(process.execPath, [nextBin, 'start', '-p', '3000'], {
    cwd: CLIENT_DIR,
    env: { ...process.env, NEXT_PUBLIC_API_URL: 'http://localhost:4000' },
    stdio: 'pipe',
  });
  clientProc.stderr?.on('data', (d) => process.stderr.write(`[client] ${d}`));

  let e2ePassed = false;
  let functionalCovPassed = false;

  try {
    await waitForUrl('http://localhost:4000/api/health');
    await waitForUrl('http://localhost:3000/');

    console.log('4/6 Running Playwright System/UI tests...');
    const pwBin = path.join(E2E_DIR, 'node_modules', '@playwright', 'test', 'cli.js');
    const e2eRes = spawnSync(process.execPath, [pwBin, 'test'], {
      cwd: E2E_DIR,
      env: {
        ...process.env,
        E2E_BASE_URL: 'http://localhost:3000',
        E2E_API_URL: 'http://localhost:4000',
      },
      stdio: 'inherit',
    });
    e2ePassed = e2eRes.status === 0;

    console.log('5/6 Calculating Functional Coverage...');
    const e2eTsxBin = path.join(E2E_DIR, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const funcRes = spawnSync(process.execPath, [e2eTsxBin, 'scripts/calc-functional-coverage.ts'], {
      cwd: E2E_DIR,
      env: process.env,
      stdio: 'inherit',
    });
    functionalCovPassed = funcRes.status === 0;
  } finally {
    console.log('    Shutting down instrumented backend & frontend to flush V8 coverage...');
    await stopBackendGracefully(serverProc);
    killTree(clientProc.pid);
  }

  console.log('6/6 Generating System Test Code Coverage report via c8...');
  fs.mkdirSync(SYSTEM_REPORTS_DIR, { recursive: true });
  const c8Bin = path.join(SERVER_DIR, 'node_modules', 'c8', 'bin', 'c8.js');
  const c8Res = spawnSync(
    process.execPath,
    [
      c8Bin,
      'report',
      '--temp-directory',
      V8_COVERAGE_DIR,
      '--src',
      path.join('src', 'server', 'src'),
      '--exclude',
      '**/*.d.ts',
      '--reporter=text',
      '--reporter=html',
      '--reporter=lcov',
      '--reporter=json-summary',
      '--reports-dir',
      path.join('coverage', 'system-server'),
      '--check-coverage',
      '--statements',
      '80',
    ],
    {
      cwd: REPO_ROOT,
      env: process.env,
      stdio: 'inherit',
    },
  );
  const summaryPath = path.join(SYSTEM_REPORTS_DIR, 'coverage-summary.json');
  const hasRealCoverage =
    fs.existsSync(summaryPath) &&
    ((JSON.parse(fs.readFileSync(summaryPath, 'utf8')) as { total?: { statements?: { total?: number } } })
      .total?.statements?.total ?? 0) > 0;
  const systemCovPassed = c8Res.status === 0 && hasRealCoverage;

  console.log('\n====================================================================');
  console.log(' System Testing & Coverage Gate Summary');
  console.log('====================================================================');
  console.log(`Playwright E2E Suite        : ${e2ePassed ? 'PASS' : 'FAIL'}`);
  console.log(`Functional Coverage (>=80%) : ${functionalCovPassed ? 'PASS' : 'FAIL'}`);
  console.log(`System Code Coverage (>=80%): ${systemCovPassed ? 'PASS' : 'FAIL'}`);
  console.log('Coverage Report Dir         : coverage/system-server');
  console.log('====================================================================');

  process.exit(e2ePassed && functionalCovPassed && systemCovPassed ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
