const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let dbInstance = null;

function resolveDbPath() {
  const envPath = process.env.SQLITE_PATH || '../data/ems.db';
  if (envPath === ':memory:') return ':memory:';
  return path.isAbsolute(envPath)
    ? envPath
    : path.resolve(__dirname, '..', envPath);
}

/**
 * Wraps Node 24's built-in node:sqlite DatabaseSync with a clean,
 * better-sqlite3-compatible API (.prepare().get/all/run, .exec, .transaction).
 */
function createDbWrapper(rawDb) {
  rawDb.exec('PRAGMA foreign_keys = ON;');
  rawDb.exec('PRAGMA busy_timeout = 5000;');
  rawDb.exec('PRAGMA journal_mode = WAL;');

  function wrapStatement(stmt) {
    return {
      get(...params) {
        const res = stmt.get(...params);
        return res ? { ...res } : undefined;
      },
      all(...params) {
        return stmt.all(...params).map((r) => ({ ...r }));
      },
      run(...params) {
        const res = stmt.run(...params);
        return {
          changes: Number(res.changes || 0),
          lastInsertRowid: res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : 0,
        };
      },
    };
  }

  return {
    raw: rawDb,
    prepare(sql) {
      return wrapStatement(rawDb.prepare(sql));
    },
    exec(sql) {
      return rawDb.exec(sql);
    },
    transaction(fn) {
      return (...args) => {
        rawDb.exec('BEGIN IMMEDIATE;');
        try {
          const result = fn(...args);
          rawDb.exec('COMMIT;');
          return result;
        } catch (err) {
          try {
            rawDb.exec('ROLLBACK;');
          } catch (_) {
            // ignore rollback error
          }
          throw err;
        }
      };
    },
    close() {
      rawDb.close();
    },
  };
}

function getDb() {
  if (dbInstance) return dbInstance;
  const dbPath = resolveDbPath();
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const rawDb = new DatabaseSync(dbPath);
  dbInstance = createDbWrapper(rawDb);
  initSchema(dbInstance);
  return dbInstance;
}

function initSchema(db) {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  db.exec(schemaSql);
}

function resetDbConnection() {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch (_) {}
    dbInstance = null;
  }
}

module.exports = { getDb, initSchema, resetDbConnection, resolveDbPath };
