// Lưu lịch mint vào file JSON (data/mints.json) để bot khởi động lại không bị mất.
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'mints.json');

function load() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return { nextId: 1, mints: [] };
  }
}

let db = load();

function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE); // ghi kiểu atomic, tránh hỏng file khi tắt đột ngột
}

module.exports = {
  all: () => db.mints,
  get: (id) => db.mints.find((m) => m.id === id),
  add(mint) {
    const m = { id: db.nextId++, sent: [], ...mint };
    db.mints.push(m);
    save();
    return m;
  },
  update(id, patch) {
    const m = db.mints.find((x) => x.id === id);
    if (!m) return null;
    Object.assign(m, patch);
    save();
    return m;
  },
  remove(id) {
    const before = db.mints.length;
    db.mints = db.mints.filter((m) => m.id !== id);
    save();
    return db.mints.length < before;
  },
  save,
};
