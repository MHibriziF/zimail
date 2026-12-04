import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { User } from '$lib/types';
import { AUDIT_PAGE_SIZE, AUDIT_RETENTION_DAYS, type AuditEntry } from '$lib/admin-audit';
import type { AuditRepository, NewAuditEntry } from '../repository';
import { createAuditService } from '../service';

const admin: User = {
	id: 'admin-1',
	email: 'admin@example.com',
	name: 'Admin',
	is_admin: true,
	must_change_password: false,
	created_at: '2026-01-01'
};

function entry(n: number): AuditEntry {
	return {
		id: `entry-${n}`,
		actorId: admin.id,
		actorEmail: admin.email,
		action: 'user.create',
		targetId: `user-${n}`,
		targetLabel: `user${n}@example.com`,
		detail: null,
		createdAt: '2026-12-01 10:00:00'
	};
}

function fakeRepo(stored: AuditEntry[] = []) {
	const written: Array<{ entry: NewAuditEntry; retentionDays: number }> = [];
	const asked: Array<Parameters<AuditRepository['list']>[0]> = [];
	const repo: AuditRepository = {
		async insertAndTrim(newEntry, retentionDays) {
			written.push({ entry: newEntry, retentionDays });
		},
		async list(options) {
			asked.push(options);
			return stored.slice(options.offset, options.offset + options.limit + 1);
		}
	};
	return { repo, written, asked };
}

describe('record', () => {
	test('stores who did what to which target, and trims past the retention window', async () => {
		const { repo, written } = fakeRepo();
		const service = createAuditService(repo, { newId: () => 'id-1' });

		await service.record(admin, 'user.role', { id: 'user-2', label: 'bob@example.com' }, { isAdmin: true });

		assert.deepEqual(written, [
			{
				entry: {
					id: 'id-1',
					actorId: 'admin-1',
					actorEmail: 'admin@example.com',
					action: 'user.role',
					targetId: 'user-2',
					targetLabel: 'bob@example.com',
					detail: { isAdmin: true }
				},
				retentionDays: AUDIT_RETENTION_DAYS
			}
		]);
	});

	test('a failed write does not turn the finished action into an error', async () => {
		const service = createAuditService({
			async insertAndTrim() {
				throw new Error('D1 is down');
			},
			async list() {
				return [];
			}
		});
		const original = console.error;
		console.error = () => {};
		try {
			await assert.doesNotReject(service.record(admin, 'domain.disconnect', { id: 'd1', label: 'example.com' }));
		} finally {
			console.error = original;
		}
	});
});

describe('list', () => {
	const stored = Array.from({ length: AUDIT_PAGE_SIZE + 5 }, (_, i) => entry(i));

	test('returns one page and says whether an older one exists', async () => {
		const { repo, asked } = fakeRepo(stored);
		const service = createAuditService(repo);

		const first = await service.list({ action: null, page: 1 });
		assert.equal(first.entries.length, AUDIT_PAGE_SIZE);
		assert.equal(first.hasMore, true);
		assert.deepEqual(asked[0], { action: null, limit: AUDIT_PAGE_SIZE, offset: 0 });

		const second = await service.list({ action: 'user.create', page: 2 });
		assert.equal(second.entries.length, 5);
		assert.equal(second.hasMore, false);
		assert.deepEqual(asked[1], { action: 'user.create', limit: AUDIT_PAGE_SIZE, offset: AUDIT_PAGE_SIZE });
	});

	test('a nonsense page number reads the first page', async () => {
		const { repo, asked } = fakeRepo(stored);
		const page = await createAuditService(repo).list({ action: null, page: -3 });
		assert.equal(page.page, 1);
		assert.equal(asked[0].offset, 0);
	});
});
