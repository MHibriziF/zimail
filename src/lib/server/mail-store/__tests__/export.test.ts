import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { createSqliteD1 } from '../../__tests__/support/sqlite-d1';
import { mailStoreServiceForDb } from '../index';
import { decodeExportCursor, encodeExportCursor } from '../service';
import type { ExportPage } from '$lib/types';

function setup() {
	const { db, sqlite } = createSqliteD1();
	sqlite.exec(`INSERT INTO users (id, email, name, password_hash) VALUES
		('u1', 'sam@example.test', 'Sam', 'x'), ('u2', 'kai@example.test', 'Kai', 'x')`);
	return { service: mailStoreServiceForDb(db), sqlite };
}

type Fields = { user?: string; thread?: string; created: string; status?: string | null; deleted?: string | null; read?: number };

function addEmail(sqlite: DatabaseSync, id: string, fields: Fields) {
	sqlite
		.prepare(
			`INSERT INTO emails (id, user_id, direction, from_addr, to_addr, subject, body_text, thread_id, status, deleted_at, is_read, created_at)
			 VALUES (?, ?, 'inbound', 'priya@example.com', 'sam@example.test', ?, 'Hello', ?, ?, ?, ?, ?)`
		)
		.run(id, fields.user ?? 'u1', `Subject ${id}`, fields.thread ?? null, fields.status ?? null, fields.deleted ?? null, fields.read ?? 0, fields.created);
}

async function readAll(service: ReturnType<typeof mailStoreServiceForDb>, limit: number) {
	const ids: string[] = [];
	let cursor: string | null = null;
	let pages = 0;
	do {
		const page = (await service.exportPage('u1', cursor, limit)) as ExportPage;
		ids.push(...page.messages.map((message) => message.id));
		cursor = page.next;
		pages += 1;
	} while (cursor);
	return { ids, pages };
}

describe('mail export', () => {
	it('pages through every message newest first, ties included, and only the owner’s', async () => {
		const { service, sqlite } = setup();
		addEmail(sqlite, 'old', { created: '2026-01-01 09:00:00' });
		addEmail(sqlite, 'tie-a', { created: '2026-02-01 09:00:00' });
		addEmail(sqlite, 'tie-b', { created: '2026-02-01 09:00:00' });
		addEmail(sqlite, 'tie-c', { created: '2026-02-01 09:00:00' });
		addEmail(sqlite, 'new', { created: '2026-03-01 09:00:00' });
		addEmail(sqlite, 'theirs', { user: 'u2', created: '2026-02-15 09:00:00' });

		const { ids, pages } = await readAll(service, 2);
		assert.deepEqual(ids, ['new', 'tie-a', 'tie-b', 'tie-c', 'old']);
		assert.equal(pages, 3);
	});

	it('includes drafts and trash, and marks nothing read', async () => {
		const { service, sqlite } = setup();
		addEmail(sqlite, 'draft', { created: '2026-01-01 09:00:00', status: 'draft' });
		addEmail(sqlite, 'binned', { created: '2026-01-02 09:00:00', deleted: '2026-01-03 09:00:00' });
		addEmail(sqlite, 'unread', { created: '2026-01-04 09:00:00' });

		const page = (await service.exportPage('u1', null)) as ExportPage;
		assert.deepEqual(page.messages.map((message) => message.id).sort(), ['binned', 'draft', 'unread']);
		assert.equal(page.next, null);
		assert.equal(page.messages.find((message) => message.id === 'unread')?.is_read, false);
		assert.deepEqual({ ...sqlite.prepare('SELECT SUM(is_read) AS read FROM emails').get() }, { read: 0 });
	});

	it('carries each conversation’s label names and its attachments', async () => {
		const { service, sqlite } = setup();
		addEmail(sqlite, 'first', { thread: 'first', created: '2026-01-01 09:00:00' });
		addEmail(sqlite, 'reply', { thread: 'first', created: '2026-01-02 09:00:00' });
		addEmail(sqlite, 'other', { created: '2026-01-03 09:00:00' });
		sqlite.exec(`INSERT INTO labels (id, user_id, name, color) VALUES ('l1', 'u1', 'Receipts', 'green')`);
		sqlite.exec(`INSERT INTO conversation_labels (user_id, conversation_id, label_id) VALUES ('u1', 'first', 'l1')`);
		sqlite.exec(`INSERT INTO email_attachments (id, email_id, filename, content_type, size_bytes, content_base64)
			VALUES ('a1', 'reply', 'invoice.pdf', 'application/pdf', 3, 'YWJj')`);

		const page = (await service.exportPage('u1', null)) as ExportPage;
		const byId = new Map(page.messages.map((message) => [message.id, message]));
		assert.deepEqual(byId.get('first')?.labels, ['Receipts']);
		assert.deepEqual(byId.get('reply')?.labels, ['Receipts']);
		assert.deepEqual(byId.get('other')?.labels, []);
		assert.deepEqual(byId.get('reply')?.attachments.map((file) => file.filename), ['invoice.pdf']);
		assert.deepEqual(byId.get('first')?.attachments, []);
	});

	it('refuses a cursor it did not write, and caps the page size', async () => {
		const { service, sqlite } = setup();
		for (let index = 0; index < 120; index += 1) addEmail(sqlite, `m${index}`, { created: '2026-01-01 09:00:00' });

		assert.equal(await service.exportPage('u1', 'nonsense'), 'invalid_cursor');
		assert.equal(await service.exportPage('u1', ':2026-01-01'), 'invalid_cursor');
		assert.equal(((await service.exportPage('u1', null, 10_000)) as ExportPage).messages.length, 100);
		assert.equal(((await service.exportPage('u1', null, 0)) as ExportPage).messages.length, 50);
	});

	it('round-trips its cursor, colons in the timestamp included', () => {
		const cursor = { createdAt: '2026-02-01 09:00:00', rowid: 42 };
		assert.deepEqual(decodeExportCursor(encodeExportCursor(cursor)), cursor);
		assert.equal(decodeExportCursor('-1:2026'), null);
		assert.equal(decodeExportCursor('7:'), null);
	});
});
