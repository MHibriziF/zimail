import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFakeD1 } from '../../__tests__/support/fake-d1';
import { createD1AuditRepository } from '../repository';
import { ADMIN_ACTIONS } from '$lib/admin-audit';

type Query = { sql: string; args: unknown[] };

function setup(rows: Record<string, unknown>[] = []) {
	const queries: Query[] = [];
	const db = createFakeD1((query) => {
		queries.push(query);
		return query.sql.startsWith('SELECT') ? rows : [];
	});
	return { repo: createD1AuditRepository(db), queries };
}

const newEntry = {
	id: 'id-1',
	actorId: 'admin-1',
	actorEmail: 'admin@example.com',
	action: 'user.password_reset' as const,
	targetId: 'user-2',
	targetLabel: 'bob@example.com',
	detail: { method: 'link' }
};

test('insertAndTrim writes the entry and deletes rows past the window, together', async () => {
	const { repo, queries } = setup();
	await repo.insertAndTrim(newEntry, 180);

	assert.equal(queries.length, 2);
	assert.match(queries[0].sql, /^INSERT INTO admin_audit/);
	assert.deepEqual(queries[0].args, [
		'id-1',
		'admin-1',
		'admin@example.com',
		'user.password_reset',
		'user-2',
		'bob@example.com',
		'{"method":"link"}'
	]);
	assert.match(queries[1].sql, /^DELETE FROM admin_audit WHERE created_at < datetime\('now', \?\)/);
	assert.deepEqual(queries[1].args, ['-180 days']);
});

test('list filters by action, pages newest first, and asks for one extra row', async () => {
	const { repo, queries } = setup();
	await repo.list({ action: 'domain.connect', limit: 50, offset: 100 });

	assert.match(queries[0].sql, /WHERE action IN \(\?\) ORDER BY created_at DESC, rowid DESC LIMIT \? OFFSET \?/);
	assert.deepEqual(queries[0].args, ['domain.connect', 51, 100]);

	// Without a filter, only actions this version knows are paged, so an unknown one can't eat a slot.
	await repo.list({ action: null, limit: 50, offset: 0 });
	assert.deepEqual(queries[1].args, [...ADMIN_ACTIONS, 51, 0]);
});

test('list maps rows, and skips actions this version does not know', async () => {
	const { repo } = setup([
		{
			id: 'a',
			actor_id: 'admin-1',
			actor_email: 'admin@example.com',
			action: 'user.delete',
			target_id: 'user-2',
			target_label: 'bob@example.com',
			detail: null,
			created_at: '2026-12-01 10:00:00'
		},
		{
			id: 'b',
			actor_id: 'admin-1',
			actor_email: 'admin@example.com',
			action: 'something.newer',
			target_id: null,
			target_label: null,
			detail: '{not json',
			created_at: '2026-12-01 09:00:00'
		}
	]);

	const entries = await repo.list({ action: null, limit: 50, offset: 0 });
	assert.deepEqual(entries, [
		{
			id: 'a',
			actorId: 'admin-1',
			actorEmail: 'admin@example.com',
			action: 'user.delete',
			targetId: 'user-2',
			targetLabel: 'bob@example.com',
			detail: null,
			createdAt: '2026-12-01 10:00:00'
		}
	]);
});
