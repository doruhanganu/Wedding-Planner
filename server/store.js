// Journal store, version 1.
//
// All data lives in memory as one Map per collection. Every change is appended to a journal file
// as one JSON line per transaction:
//
//   {"seq":12,"at":"2026-...","ops":[{"op":"put","coll":"leads","id":"lead_x","doc":{...}}, ...]}
//
// Opening the store replays the journal. A transaction is written as one line, so it is applied
// completely or not at all. If the process stops in the middle of writing a line, the last line
// is incomplete: it is cut off on the next open (that transaction was never acknowledged).
// A damaged line anywhere else is a real corruption and opening fails with the line number.
//
// compact() rewrites the journal as one line per document (a snapshot) and swaps it in with a
// rename, so a crash during compaction leaves the old journal intact.
//
// Version 1 is deliberately simple: the whole journal is read into one string on open, and there
// are no indexes. The sync work in ROADMAP.md (phase 5) builds on this format.

import fs from 'node:fs';
import path from 'node:path';

export const COLLECTIONS = ['users', 'weddings', 'members', 'slots', 'households', 'guests', 'seatings', 'billingEvents'];

export class StoreError extends Error {}

export function openStore(file, { sync = true, clock = () => new Date() } = {}) {
  const tables = new Map(COLLECTIONS.map((c) => [c, new Map()]));
  let seq = 0;
  let truncatedBytes = 0;

  if (file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file)) {
      const result = replay(fs.readFileSync(file), tables);
      seq = result.seq;
      if (result.validBytes < result.totalBytes) {
        truncatedBytes = result.totalBytes - result.validBytes;
        fs.truncateSync(file, result.validBytes);
      }
    }
  }
  let fd = file ? fs.openSync(file, 'a') : null;

  function table(coll) {
    const t = tables.get(coll);
    if (!t) throw new StoreError(`Unknown collection: ${coll}`);
    return t;
  }

  const store = {
    get seq() {
      return seq;
    },
    /** Bytes cut from an incomplete last line when the store was opened (0 normally). */
    truncatedBytes,
    get(coll, id) {
      return table(coll).get(id) ?? null;
    },
    all(coll) {
      return [...table(coll).values()];
    },
    count(coll) {
      return table(coll).size;
    },
    find(coll, predicate) {
      const out = [];
      for (const doc of table(coll).values()) if (predicate(doc)) out.push(doc);
      return out;
    },
    /**
     * Runs fn(tx) and commits its writes as one journal line. tx.put / tx.del are buffered;
     * tx.get sees the buffered writes. If fn throws, nothing is written.
     */
    transaction(fn) {
      const pending = new Map(); // `${coll}\u0000${id}` -> op
      const tx = {
        get(coll, id) {
          const op = pending.get(`${coll}\u0000${id}`);
          if (op) return op.op === 'put' ? op.doc : null;
          return store.get(coll, id);
        },
        put(coll, doc) {
          table(coll);
          if (!doc || typeof doc.id !== 'string' || !doc.id) throw new StoreError('A document needs a string id.');
          const copy = structuredClone(doc);
          pending.set(`${coll}\u0000${doc.id}`, { op: 'put', coll, id: doc.id, doc: copy });
          return copy;
        },
        del(coll, id) {
          table(coll);
          pending.set(`${coll}\u0000${id}`, { op: 'del', coll, id });
        },
      };
      const result = fn(tx);
      if (pending.size === 0) return result;
      const ops = [...pending.values()];
      const entry = { seq: seq + 1, at: clock().toISOString(), ops };
      if (fd !== null) {
        fs.writeSync(fd, JSON.stringify(entry) + '\n');
        if (sync) fs.fsyncSync(fd);
      }
      applyOps(tables, ops);
      seq += 1;
      return result;
    },
    put(coll, doc) {
      return store.transaction((tx) => tx.put(coll, doc));
    },
    del(coll, id) {
      return store.transaction((tx) => tx.del(coll, id));
    },
    /** Rewrites the journal as a snapshot of the current documents. */
    compact() {
      if (!file) return;
      const tmp = `${file}.compact`;
      const lines = [];
      let n = 0;
      for (const [coll, t] of tables) {
        for (const doc of t.values()) {
          n += 1;
          lines.push(JSON.stringify({ seq: n, at: clock().toISOString(), ops: [{ op: 'put', coll, id: doc.id, doc }] }));
        }
      }
      fs.writeFileSync(tmp, lines.length ? lines.join('\n') + '\n' : '');
      const tmpFd = fs.openSync(tmp, 'r+');
      fs.fsyncSync(tmpFd);
      fs.closeSync(tmpFd);
      fs.closeSync(fd);
      fs.renameSync(tmp, file);
      fd = fs.openSync(file, 'a');
      seq = n;
    },
    close() {
      if (fd !== null) fs.closeSync(fd);
      fd = null;
    },
  };
  return store;
}

function applyOps(tables, ops) {
  for (const op of ops) {
    const t = tables.get(op.coll);
    if (op.op === 'put') t.set(op.id, op.doc);
    else t.delete(op.id);
  }
}

/** Replays a journal buffer into `tables`. Exported for tests. */
export function replay(buf, tables) {
  const text = buf.toString('utf8');
  let pos = 0;
  let seq = 0;
  let line = 0;
  let validBytes = 0;
  while (pos < text.length) {
    const nl = text.indexOf('\n', pos);
    line += 1;
    const isLast = nl === -1;
    const raw = isLast ? text.slice(pos) : text.slice(pos, nl);
    let entry = null;
    try {
      entry = JSON.parse(raw);
    } catch {
      entry = null;
    }
    const valid = entry && Array.isArray(entry.ops) && entry.ops.every((op) => tables.has(op.coll));
    if (!valid || isLast) {
      // An incomplete last line (no newline, or not valid JSON) is a write that never finished.
      if (isLast || (nl === text.length - 1 && !valid)) break;
      throw new StoreError(`Journal is damaged at line ${line}.`);
    }
    applyOps(tables, entry.ops);
    seq = entry.seq;
    pos = nl + 1;
    validBytes += Buffer.byteLength(raw, 'utf8') + 1;
  }
  return { seq, validBytes, totalBytes: buf.length };
}
