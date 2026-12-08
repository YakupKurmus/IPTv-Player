import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { createProxyServer, startProxyServer } = require('./proxy.cjs');

export { createProxyServer, startProxyServer };

const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const serveDist = process.env.SERVE_DIST === '1';
  startProxyServer(Number(process.env.PORT) || 4789, { serveDist });
}
