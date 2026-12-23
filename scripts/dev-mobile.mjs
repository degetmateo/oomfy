import os from 'os';
import { spawn, spawnSync } from 'child_process';

const API_PORT = Number(process.env.API_PORT || process.env.PORT) || 4000;
const WEB_PORT = Number(process.env.WEB_PORT) || 5173;
const IS_WIN = process.platform === 'win32';
const PNPM = IS_WIN ? 'pnpm.cmd' : 'pnpm';
const VIRTUAL_IFACE_RE = /(vethernet|wsl|docker|vmware|virtualbox|hyper-v|loopback|vbox|utun|tun|tap)/i;

function getLanIps() {
  const ifaces = os.networkInterfaces();
  const physical = [];
  const fallback = [];
  for (const [name, list] of Object.entries(ifaces)) {
    for (const info of list || []) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (VIRTUAL_IFACE_RE.test(name)) fallback.push({ name, address: info.address });
      else physical.push({ name, address: info.address });
    }
  }
  return physical.length > 0 ? physical : fallback;
}

function killTree(child) {
  if (!child || child.killed || !child.pid) return;
  if (IS_WIN) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try { child.kill('SIGTERM'); } catch { }
  }
}

console.log('🔨 Compilando @oomfy/shared...');
const sharedBuild = spawnSync(PNPM, ['--filter', '@oomfy/shared', 'build'], { stdio: 'inherit', shell: IS_WIN });
if (sharedBuild.status !== 0) process.exit(sharedBuild.status ?? 1);

const lanIps = getLanIps();
const primaryIp = lanIps[0]?.address || '127.0.0.1';
const allowedOrigins = Array.from(new Set([
  `http://localhost:${WEB_PORT}`,
  `http://127.0.0.1:${WEB_PORT}`,
  ...lanIps.flatMap(({ address }) => [`http://${address}:${WEB_PORT}`, `http://${address}:${API_PORT}`]),
])).join(',');

const apiEnv = {
  ...process.env,
  NODE_ENV: 'development',
  ENV: 'development',
  PRODUCTION: 'FALSE',
  PORT: String(API_PORT),
  FRONTEND_URL: `http://${primaryIp}:${WEB_PORT}`,
  ALLOWED_ORIGINS: allowedOrigins,
};

const apiChild = spawn(PNPM, ['--filter', '@oomfy/api', 'dev'], { stdio: 'inherit', env: apiEnv, shell: IS_WIN });
const webChild = spawn(
  PNPM,
  ['--filter', '@oomfy/web', 'exec', 'vite', '--host', '0.0.0.0', '--port', String(WEB_PORT)],
  { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'development' }, shell: IS_WIN }
);

console.log('\n==============================================================');
console.log('📱 Oomfy Dev Mobile & Local listo');
console.log(`   PC (local):     http://localhost:${WEB_PORT}`);
if (lanIps.length > 0) {
  for (const { name, address } of lanIps) {
    console.log(`   Celular (${name}): http://${address}:${WEB_PORT}`);
  }
} else {
  console.log('   No se detectó IP LAN; verifica tu conexión Wi-Fi/Ethernet.');
}
console.log(`   API Health:     http://${primaryIp}:${API_PORT}/health`);
if (IS_WIN) {
  console.log('\n💡 Si tu celular no conecta desde la misma red Wi-Fi, abre PowerShell como Admin:');
  console.log(`   New-NetFirewallRule -DisplayName "Oomfy Dev LAN" -Direction Inbound -Protocol TCP -LocalPort ${WEB_PORT},${API_PORT} -Action Allow`);
}
console.log('==============================================================\n');

let shuttingDown = false;
const shutdown = (code = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  killTree(webChild);
  killTree(apiChild);
  process.exit(code);
};

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
apiChild.on('exit', (code) => { if (!shuttingDown) shutdown(code ?? 1); });
webChild.on('exit', (code) => { if (!shuttingDown) shutdown(code ?? 1); });
