// A tiny, dependency-free data store backed by a JSON file on disk.
//
// Why not a real SQLite/Postgres driver? Native database drivers need a
// compiler toolchain (Visual Studio Build Tools on Windows, Xcode Command
// Line Tools on Mac) to install, which most student laptops don't have set
// up. This store gives the same persistence behaviour — data survives
// server restarts — with zero native dependencies, so `npm install` always
// just works.

const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, 'mindhaven.json');

const EMPTY_DB = {
  users: [],
  moods: [],
  journal_entries: [],
  breathing_sessions: [],
  chat_messages: [],
  selfcare_logs: [],
  sessions: [],
  _nextId: {
    users: 1,
    moods: 1,
    journal_entries: 1,
    breathing_sessions: 1,
    chat_messages: 1,
    selfcare_logs: 1,
    sessions: 1,
  },
};

function load() {
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(EMPTY_DB, null, 2));
    return structuredClone(EMPTY_DB);
  }
  try {
    const data = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
    // Migrate older db files (created before a table existed) so upgrades
    // never crash on a missing key.
    for (const table of Object.keys(EMPTY_DB)) {
      if (table === '_nextId') continue;
      if (!Array.isArray(data[table])) data[table] = [];
    }
    data._nextId = { ...EMPTY_DB._nextId, ...(data._nextId || {}) };
    return data;
  } catch (err) {
    // Corrupt or empty file — start fresh rather than crash the server.
    return structuredClone(EMPTY_DB);
  }
}

/** Return rows in `table` matching a predicate over their fields, most recent first. */
function findWhere(table, predicate, { limit } = {}) {
  const data = load();
  const rows = [...data[table]].filter(predicate).sort((a, b) => b.id - a.id);
  return typeof limit === 'number' ? rows.slice(0, limit) : rows;
}

// Write to a temp file and rename, so a crash mid-write can never leave a
// half-written (corrupt) database behind.
function save(data) {
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function nowISO() {
  return new Date().toISOString();
}

/** Insert a row into `table`, auto-assigning id + created_at. Returns the row. */
function insert(table, fields) {
  const data = load();
  const id = data._nextId[table]++;
  const row = { id, ...fields, created_at: nowISO() };
  data[table].push(row);
  save(data);
  return row;
}

/** Return all rows in `table`, most recent first. */
function findAll(table, { limit } = {}) {
  const data = load();
  const rows = [...data[table]].sort((a, b) => b.id - a.id);
  return typeof limit === 'number' ? rows.slice(0, limit) : rows;
}

/** Remove every row in `table` matching a predicate. Returns how many were removed. */
function removeWhere(table, predicate) {
  const data = load();
  const before = data[table].length;
  data[table] = data[table].filter((row) => !predicate(row));
  if (data[table].length !== before) save(data);
  return before - data[table].length;
}

/** Remove a row by id from `table`. */
function remove(table, id) {
  const data = load();
  data[table] = data[table].filter((row) => String(row.id) !== String(id));
  save(data);
}

/** Simple aggregate helper: count + sum a numeric field across a table. */
function stats(table, sumField) {
  const data = load();
  const rows = data[table];
  const count = rows.length;
  const sum = rows.reduce((acc, r) => acc + (Number(r[sumField]) || 0), 0);
  return { count, sum };
}

/** Count + sum a numeric field over rows matching a predicate (e.g. one user's rows). */
function statsWhere(table, predicate, sumField) {
  const rows = load()[table].filter(predicate);
  const sum = rows.reduce((acc, r) => acc + (Number(r[sumField]) || 0), 0);
  return { count: rows.length, sum };
}

/** Upsert a single row matching `predicate` in `table`. */
function upsertWhere(table, predicate, fields) {
  const data = load();
  const idx = data[table].findIndex(predicate);
  if (idx !== -1) {
    data[table][idx] = { ...data[table][idx], ...fields, updated_at: nowISO() };
    save(data);
    return data[table][idx];
  }
  const id = data._nextId[table]++;
  const row = { id, ...fields, created_at: nowISO(), updated_at: nowISO() };
  data[table].push(row);
  save(data);
  return row;
}

module.exports = { insert, findAll, findWhere, remove, removeWhere, stats, statsWhere, upsertWhere };
