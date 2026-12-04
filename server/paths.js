// Where the app may write files: the project's data/ folder and the scratch folder <tmp>/wp
// (/tmp/wp on Linux). Anything else given on the command line is refused.

import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const DATA_DIR = path.join(ROOT, 'data');
export const SCRATCH_DIR = path.join(os.tmpdir(), 'wp');

export function isInside(dir, file) {
  const rel = path.relative(dir, file);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** Resolves `p` and checks it is inside data/ or the scratch folder. Throws otherwise. */
export function writablePath(p) {
  const file = path.resolve(ROOT, p);
  if (!isInside(DATA_DIR, file) && !isInside(SCRATCH_DIR, file)) {
    throw new Error(`Refusing to write ${file}: only files under ${DATA_DIR} or ${SCRATCH_DIR} are allowed.`);
  }
  return file;
}
