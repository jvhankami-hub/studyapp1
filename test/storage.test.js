// Run with: node test/storage.test.js
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStore } = require('../storage');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ', name); }
  catch (e) { console.error('  FAIL', name, '\n      ', e.message); process.exitCode = 1; }
}
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'study-store-'));

test('nothing saved yet → null', () => {
  assert.equal(createStore(tmpDir()).load(), null);
});

test('save then load in a fresh store (simulates restart)', () => {
  const dir = tmpDir();
  const data = JSON.stringify([{ id: 1, name: 'Biology', blocks: [{ questions: new Array(500).fill({ q: 'β?' }) }] }]);
  createStore(dir).save(data);
  assert.equal(createStore(dir).load(), data);
});

test('keeps previous version as .bak and a daily snapshot', () => {
  const dir = tmpDir();
  const s = createStore(dir);
  s.save('[1]');
  s.save('[2]');
  assert.equal(fs.readFileSync(s.file + '.bak', 'utf8'), '[1]');
  const snaps = fs.readdirSync(path.join(dir, 'backups'));
  assert.equal(snaps.length, 1);
  assert.equal(fs.readFileSync(path.join(dir, 'backups', snaps[0]), 'utf8'), '[1]');
});

test('corrupted main file → falls back to .bak', () => {
  const dir = tmpDir();
  const s = createStore(dir);
  s.save('[1]');
  s.save('[2]');
  fs.writeFileSync(s.file, '{ broken');
  assert.equal(createStore(dir).load(), '[1]');
});

test('refuses to write invalid JSON (existing data untouched)', () => {
  const dir = tmpDir();
  const s = createStore(dir);
  s.save('[1]');
  assert.throws(() => s.save('not json'));
  assert.equal(s.load(), '[1]');
});

test('only the newest 14 daily snapshots are kept', () => {
  const dir = tmpDir();
  const s = createStore(dir);
  for (let d = 1; d <= 20; d++) fs.writeFileSync(path.join(dir, 'backups', `subjects-2026-01-${String(d).padStart(2, '0')}.json`), '[]');
  s.save('[1]');
  s.save('[2]');
  const snaps = fs.readdirSync(path.join(dir, 'backups'));
  assert.equal(snaps.length, 14);
  assert.ok(!snaps.includes('subjects-2026-01-01.json'));
});

test('named stores (events) use their own file and backups, separate from subjects', () => {
  const dir = tmpDir();
  const subjects = createStore(dir);
  const events = createStore(dir, 'events');
  subjects.save('["s1"]');
  events.save('["e1"]');
  events.save('["e2"]');
  assert.equal(subjects.load(), '["s1"]');
  assert.equal(events.load(), '["e2"]');
  assert.ok(fs.existsSync(path.join(dir, 'events.json.bak')));
  assert.ok(fs.readdirSync(path.join(dir, 'backups')).some((f) => /^events-\d{4}-\d{2}-\d{2}\.json$/.test(f)));
  // Pruning events snapshots never touches subjects snapshots.
  for (let d = 1; d <= 20; d++) fs.writeFileSync(path.join(dir, 'backups', `subjects-2026-01-${String(d).padStart(2, '0')}.json`), '[]');
  for (let d = 1; d <= 20; d++) fs.writeFileSync(path.join(dir, 'backups', `events-2025-01-${String(d).padStart(2, '0')}.json`), '[]');
  fs.rmSync(path.join(dir, 'backups', `events-${new Date().toISOString().slice(0, 10)}.json`));
  events.save('["e3"]');
  const snaps = fs.readdirSync(path.join(dir, 'backups'));
  assert.equal(snaps.filter((f) => f.startsWith('subjects-')).length, 20);
  assert.equal(snaps.filter((f) => f.startsWith('events-')).length, 14);
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
