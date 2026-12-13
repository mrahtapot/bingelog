// Node's own types, for node:sqlite and process: this file runs in Node.
/// <reference types="node" />
import type { SQLInputValue } from "node:sqlite";

/**
 * expo-sqlite's synchronous API on Node's built-in SQLite, so the database
 * code runs for real under Jest (mapped in package.json). Every database is
 * in memory, so each test file starts empty; db.ts migrates it as in the app.
 */
const { DatabaseSync } = process.getBuiltinModule("node:sqlite");

/** expo-sqlite takes parameters as one array or spread out. */
function bindings(params: unknown[]): SQLInputValue[] {
  const values =
    params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
  return values as SQLInputValue[];
}

export function openDatabaseSync() {
  const raw = new DatabaseSync(":memory:");
  return {
    execSync: (sql: string) => raw.exec(sql),
    runSync: (sql: string, ...params: unknown[]) => {
      const result = raw.prepare(sql).run(...bindings(params));
      return {
        lastInsertRowId: Number(result.lastInsertRowid),
        changes: Number(result.changes),
      };
    },
    getFirstSync: (sql: string, ...params: unknown[]) =>
      raw.prepare(sql).get(...bindings(params)) ?? null,
    getAllSync: (sql: string, ...params: unknown[]) =>
      raw.prepare(sql).all(...bindings(params)),
    withTransactionSync: (task: () => void) => {
      raw.exec("BEGIN");
      try {
        task();
        raw.exec("COMMIT");
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
    closeSync: () => raw.close(),
  };
}

/** Screens' live reload isn't under test; nothing is ever reported. */
export function addDatabaseChangeListener() {
  return { remove: () => {} };
}
