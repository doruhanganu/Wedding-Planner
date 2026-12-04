// Starts Wedding Planner locally.
// Usage: node server/main.mjs [--port 8080] [--data data/wedding-planner.jsonl] [--reset]
// The data file must be under data/ or the scratch folder (/tmp/wp on Linux).
// On first start (empty journal) the demo data is created.

import fs from 'node:fs';
import { openStore } from './store.js';
import { generateDemo, seedStore } from './seed.js';
import { createApp } from './app.js';
import { writablePath } from './paths.js';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const port = Number(arg('--port', process.env.PORT ?? 8080));
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('--port must be 1-65535');
  process.exit(2);
}
let dataFile;
try {
  dataFile = writablePath(arg('--data', 'data/wedding-planner.jsonl'));
} catch (err) {
  console.error(err.message);
  process.exit(2);
}

if (process.argv.includes('--reset') && fs.existsSync(dataFile)) fs.rmSync(dataFile);

const store = openStore(dataFile);
if (store.truncatedBytes) console.warn(`Removed an incomplete last write (${store.truncatedBytes} bytes) from the journal.`);
if (store.count('users') === 0) {
  seedStore(store, generateDemo());
  console.log(`Created demo data: ${store.count('weddings')} weddings, ${store.count('guests')} guests, ${store.count('users')} accounts.`);
}

const app = createApp({ store, port });
const server = app.server();
server.listen(port, '127.0.0.1', () => {
  console.log(`Wedding Planner running at http://127.0.0.1:${port}/`);
});

function shutdown() {
  server.close(() => {
    store.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
