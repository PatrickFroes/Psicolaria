import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiDir = __dirname;

function runStep(cmd, args, label) {
  console.log(`[boot] ${label}...`);
  const res = spawnSync(cmd, args, {
    cwd: apiDir,
    stdio: 'inherit',
    env: process.env,
  });
  if (res.status !== 0) {
    throw new Error(`Falha em "${label}" (exit ${res.status ?? 'unknown'})`);
  }
}

async function maybeSeedDemo() {
  if (process.env.SEED_DEMO_ON_BOOT !== 'true') {
    return;
  }
  const prisma = new PrismaClient();
  try {
    const userCount = await prisma.user.count();
    if (userCount === 0) {
      console.log('[boot] Banco vazio com SEED_DEMO_ON_BOOT=true — populando contas de demonstração...');
      runStep('npx', ['tsx', 'prisma/seed.ts'], 'Seed inicial de demonstração');
    } else {
      console.log(`[boot] Banco já possui ${userCount} usuário(s) — pulando seed.`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  if (process.env.SKIP_DB_PUSH !== 'true') {
    runStep('npx', ['prisma', 'db', 'push', '--skip-generate'], 'Sincronizando schema Prisma');
  }

  await maybeSeedDemo();

  const candidates = [
    path.join(apiDir, 'dist', 'src', 'main.js'),
    path.join(apiDir, 'dist', 'main.js'),
  ];
  const entry = candidates.find((p) => fs.existsSync(p));
  if (!entry) {
    throw new Error(`Build da API não encontrado em: ${candidates.join(', ')}`);
  }

  console.log(`[boot] Iniciando Psicolaria API (${path.relative(apiDir, entry)})...`);
  const child = spawn('node', [entry], {
    cwd: apiDir,
    stdio: 'inherit',
    env: process.env,
  });

  const forwardSignal = (sig) => {
    if (!child.killed) child.kill(sig);
  };
  process.on('SIGTERM', () => forwardSignal('SIGTERM'));
  process.on('SIGINT', () => forwardSignal('SIGINT'));

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error('[boot] Erro fatal ao iniciar API:', err);
  process.exit(1);
});
