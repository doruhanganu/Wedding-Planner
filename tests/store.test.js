import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openStore, StoreError } from '../server/store.js';

const dirs = [];
function tmpFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-store-'));
  dirs.push(dir);
  return path.join(dir, 'journal.jsonl');
}
after(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
});

test('writes survive a reopen', () => {
  const file = tmpFile();
  const s = openStore(file, { sync: false });
  s.put('users', { id: 'u1', name: 'A' });
  s.transaction((tx) => {
    tx.put('users', { id: 'u2', name: 'B' });
    tx.put('users', { id: 'u1', name: 'A2' });
  });
  s.del('users', 'u2');
  s.close();
  const again = openStore(file);
  assert.deepEqual(again.all('users'), [{ id: 'u1', name: 'A2' }]);
  assert.equal(again.seq, 3);
  again.close();
});

test('a failed transaction writes nothing', () => {
  const file = tmpFile();
  const s = openStore(file, { sync: false });
  assert.throws(() =>
    s.transaction((tx) => {
      tx.put('users', { id: 'u1' });
      throw new Error('boom');
    }),
  );
  assert.equal(s.count('users'), 0);
  assert.equal(fs.readFileSync(file, 'utf8'), '');
  s.close();
});

test('tx.get sees writes made earlier in the same transaction', () => {
  const s = openStore(null);
  s.transaction((tx) => {
    tx.put('users', { id: 'u1', n: 1 });
    assert.equal(tx.get('users', 'u1').n, 1);
    tx.del('users', 'u1');
    assert.equal(tx.get('users', 'u1'), null);
  });
});

test('documents returned by put are copies', () => {
  const s = openStore(null);
  const doc = { id: 'u1', tags: ['a'] };
  s.put('users', doc);
  doc.tags.push('b');
  assert.deepEqual(s.get('users', 'u1').tags, ['a']);
});

test('an incomplete last line is cut off on open', () => {
  const file = tmpFile();
  const s = openStore(file, { sync: false });
  s.put('users', { id: 'u1' });
  s.close();
  const good = fs.statSync(file).size;
  fs.appendFileSync(file, '{"seq":2,"at":"x","ops":[{"op":"put","coll":"users","id":"u2","doc":{"id":"u2"');
  const again = openStore(file);
  assert.equal(again.count('users'), 1);
  assert.ok(again.truncatedBytes > 0);
  assert.equal(fs.statSync(file).size, good);
  again.put('users', { id: 'u3' });
  again.close();
  assert.equal(openStore(file).count('users'), 2);
});

test('damage in the middle of the journal is an error, not silent data loss', () => {
  const file = tmpFile();
  const s = openStore(file, { sync: false });
  s.put('users', { id: 'u1' });
  s.put('users', { id: 'u2' });
  s.close();
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines[0] = lines[0].slice(0, 10);
  fs.writeFileSync(file, lines.join('\n'));
  assert.throws(() => openStore(file), (err) => err instanceof StoreError && /line 1/.test(err.message));
});

test('compact keeps the data and shrinks the journal', () => {
  const file = tmpFile();
  const s = openStore(file, { sync: false });
  for (let i = 0; i < 50; i++) s.put('users', { id: 'u1', n: i });
  const before = fs.statSync(file).size;
  s.compact();
  assert.ok(fs.statSync(file).size < before / 10);
  s.put('users', { id: 'u2', n: 0 });
  s.close();
  const again = openStore(file);
  assert.equal(again.get('users', 'u1').n, 49);
  assert.equal(again.count('users'), 2);
});

test('unknown collections are rejected', () => {
  const s = openStore(null);
  assert.throws(() => s.put('nope', { id: 'x' }), StoreError);
  assert.throws(() => s.put('users', { name: 'no id' }), StoreError);
});
