export const CURRENT_VERSION = 1;

type Doc = Record<string, unknown>;

/**
 * MIGRATIONS[n] upgrades a document from version n to n+1.
 * When the format changes: bump CURRENT_VERSION, add MIGRATIONS[old] here, add a test.
 */
export const MIGRATIONS: Record<number, (doc: Doc) => Doc> = {};

export function migrate(doc: Doc, migrations = MIGRATIONS, target = CURRENT_VERSION): Doc {
  let cur = doc;
  for (let v = cur.version as number; v < target; v++) {
    const step = migrations[v];
    if (!step) throw new Error(`No migration from v${v} to v${v + 1}.`);
    cur = { ...step(cur), version: v + 1 };
  }
  return cur;
}
