import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function launch(name, args) {
  const child = spawn(npmCmd, args, { stdio: 'inherit', shell: isWin });
  child.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`[${name}] encerrou com código ${code}`);
    }
  });
  return child;
}

console.log('Iniciando Psicolaria API (porta 3333) + Web (porta 3000)...');
const api = launch('API', ['run', 'dev:api']);
const web = launch('WEB', ['run', 'dev:web']);

function shutdown() {
  api.kill();
  web.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
