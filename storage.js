// File-based storage for study data. One store per file name:
// "subjects" (courses, chapters, questions, progress) and "events" (calendar).
//
// <dir>/<name>.json          current data
// <dir>/<name>.json.bak      the version before the last save
// <dir>/backups/<name>-YYYY-MM-DD.json   one snapshot per day, last 14 kept
//
// Writes go to a temp file first and are then renamed into place, so a crash
// mid-write can never leave a half-written subjects.json behind.

const fs = require('fs');
const path = require('path');

const KEEP_DAILY = 14;

function createStore(dir, name = 'subjects') {
  const file = path.join(dir, `${name}.json`);
  const bak = file + '.bak';
  const tmp = file + '.tmp';
  const backups = path.join(dir, 'backups');
  fs.mkdirSync(backups, { recursive: true });

  function readValid(f) {
    try {
      const text = fs.readFileSync(f, 'utf8');
      JSON.parse(text);
      return text;
    } catch {
      return null;
    }
  }

  // Returns the saved JSON text, or null when nothing has been saved yet.
  function load() {
    return readValid(file) ?? readValid(bak);
  }

  function save(json) {
    JSON.parse(json); // refuse to write anything that isn't valid JSON

    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeSync(fd, json);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }

    if (fs.existsSync(file)) {
      dailySnapshot();
      fs.copyFileSync(file, bak);
    }
    fs.renameSync(tmp, file);
  }

  // The first save of each day keeps a copy of how things looked before it.
  function dailySnapshot() {
    const day = new Date().toISOString().slice(0, 10);
    const snap = path.join(backups, `${name}-${day}.json`);
    if (fs.existsSync(snap)) return;
    fs.copyFileSync(file, snap);
    const pattern = new RegExp(`^${name}-\\d{4}-\\d{2}-\\d{2}\\.json$`);
    const old = fs.readdirSync(backups).filter((f) => pattern.test(f)).sort();
    old.slice(0, Math.max(0, old.length - KEEP_DAILY)).forEach((f) => fs.unlinkSync(path.join(backups, f)));
  }

  return { load, save, file, dir };
}

module.exports = { createStore };
