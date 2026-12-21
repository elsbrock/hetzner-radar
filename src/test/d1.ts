/* global DB */
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

/**
 * SQLite with the real migrations, behind the D1 methods the app uses. A batch
 * is one transaction, as in D1.
 */
const MIGRATIONS = new URL('../../migrations/', import.meta.url);

class Statement {
	constructor(
		private readonly db: DatabaseSync,
		private readonly sql: string,
		private readonly values: SQLInputValue[] = []
	) {}
	bind(...values: unknown[]) {
		const plain = values.map((v) => (typeof v === 'boolean' ? Number(v) : v)) as SQLInputValue[];
		return new Statement(this.db, this.sql, plain);
	}
	async all() {
		return { results: this.db.prepare(this.sql).all(...this.values), success: true, meta: {} };
	}
	async first() {
		return this.db.prepare(this.sql).get(...this.values) ?? null;
	}
	async run() {
		this.db.prepare(this.sql).run(...this.values);
		return { success: true, meta: {} };
	}
}

export function migrated(): DatabaseSync {
	const db = new DatabaseSync(':memory:');
	for (const file of readdirSync(MIGRATIONS).sort()) {
		db.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8'));
	}
	// As in D1, which always enforces them.
	db.exec('PRAGMA foreign_keys = ON');
	return db;
}

export function d1(db: DatabaseSync): DB {
	return {
		prepare: (sql: string) => new Statement(db, sql),
		batch: async (statements: Statement[]) => {
			db.exec('BEGIN');
			try {
				const results = await Promise.all(statements.map((s) => s.all()));
				db.exec('COMMIT');
				return results;
			} catch (error) {
				db.exec('ROLLBACK');
				throw error;
			}
		}
	} as unknown as DB;
}
