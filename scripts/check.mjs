// Static checks, run by `npm run check` before the tests.
// 1. Every JS file parses (node --check).
// 2. Every relative import points to a file that exists.
// 3. No raw HTML injection in browser code (innerHTML and friends).
// 4. No network calls to other hosts: the browser only talks to its own server, and server, generator
//    and benchmark code open no outgoing connections at all.

import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative, extname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['shared', 'server', 'web', 'gen', 'bench', 'scripts', 'tests'];
const problems = [];

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (['.js', '.mjs'].includes(extname(name))) out.push(full);
  }
  return out;
}

const files = DIRS.filter((d) => existsSync(join(root, d))).flatMap((d) => walk(join(root, d)));

for (const file of files) {
  const rel = relative(root, file).replaceAll('\\', '/');
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    problems.push(`${rel}: does not parse\n${err.stderr}`);
    continue;
  }
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1] ?? m[2];
    if (spec.startsWith('node:')) continue;
    let target;
    if (spec.startsWith('/shared/')) target = join(root, spec);
    else if (spec.startsWith('.')) target = resolve(dirname(file), spec);
    else {
      problems.push(`${rel}: imports a package (${spec}); the project has no dependencies`);
      continue;
    }
    if (!existsSync(target)) problems.push(`${rel}: import not found: ${spec}`);
  }
  if (/^(server|gen|bench|shared)\//.test(rel)) {
    if (
      /\b(http|https|net|tls|dgram)\.(request|get|connect|createConnection|createSocket)\s*\(/.test(text) ||
      /\bfetch\s*\(/.test(text) ||
      /from\s+['"]node:(https|net|tls|dgram|dns)['"]/.test(text)
    ) {
      problems.push(`${rel}: outgoing network call; this code must not open connections`);
    }
  }
  if (rel.startsWith('web/') || rel.startsWith('shared/')) {
    if (/\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML|document\.write\s*\(/.test(text)) problems.push(`${rel}: raw HTML injection; build elements with h()`);
    if (/\b(XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/.test(text)) problems.push(`${rel}: unexpected network API`);
    if (/fetch\(\s*['"`]https?:/.test(text) || /['"`]https?:\/\/(?!127\.0\.0\.1|localhost)/.test(text)) problems.push(`${rel}: absolute URL; the app must only call its own server`);
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problem(s).`);
  process.exit(1);
}
console.log(`check: ${files.length} files OK`);
