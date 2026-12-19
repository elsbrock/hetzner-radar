import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

/**
 * SQLite with the real migrations, through the few D1 methods the alerts use.
 * A batch is one transaction, as in D1.
 */
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '../../../migrations');

class Statement {
	constructor(
		private readonly db: DatabaseSync,
		private readonly sql: string,
		private readonly values: SQLInputValue[] = [],
	) {}
	bind(...values: SQLInputValue[]) {
		return new Statement(this.db, this.sql, values);
	}
	all() {
		return { results: this.db.prepare(this.sql).all(...this.values) };
	}
	run() {
		return this.all();
	}
}

export function migrated(): DatabaseSync {
	const db = new DatabaseSync(':memory:');
	for (const file of readdirSync(MIGRATIONS).sort()) db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
	return db;
}

export function d1(db: DatabaseSync): D1Database {
	return {
		prepare: (sql: string) => new Statement(db, sql),
		batch: async (statements: Statement[]) => {
			db.exec('BEGIN');
			try {
				const results = statements.map((s) => s.all());
				db.exec('COMMIT');
				return results;
			} catch (error) {
				db.exec('ROLLBACK');
				throw error;
			}
		},
	} as unknown as D1Database;
}
