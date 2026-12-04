import type { D1Database } from '@cloudflare/workers-types';
import { ADMIN_ACTIONS, isAdminAction, type AdminAction, type AuditDetail, type AuditEntry } from '$lib/admin-audit';

export type NewAuditEntry = {
	id: string;
	actorId: string;
	actorEmail: string;
	action: AdminAction;
	targetId: string | null;
	targetLabel: string | null;
	detail: AuditDetail | null;
};

type AuditRow = {
	id: string;
	actor_id: string;
	actor_email: string;
	action: string;
	target_id: string | null;
	target_label: string | null;
	detail: string | null;
	created_at: string;
};

export type AuditRepository = {
	/** Inserts the entry and drops rows older than `retentionDays`, in one batch. */
	insertAndTrim(entry: NewAuditEntry, retentionDays: number): Promise<void>;
	/** Newest first (rowid breaks ties within a second). Asks for one row more than `limit`, so the caller knows whether another page exists. */
	list(options: { action: AdminAction | null; limit: number; offset: number }): Promise<AuditEntry[]>;
};

function parseDetail(raw: string | null): AuditDetail | null {
	if (!raw) return null;
	try {
		return JSON.parse(raw) as AuditDetail;
	} catch {
		return null;
	}
}

function mapRow(row: AuditRow): AuditEntry | null {
	if (!isAdminAction(row.action)) return null;
	return {
		id: row.id,
		actorId: row.actor_id,
		actorEmail: row.actor_email,
		action: row.action,
		targetId: row.target_id,
		targetLabel: row.target_label,
		detail: parseDetail(row.detail),
		createdAt: row.created_at
	};
}

export function createD1AuditRepository(db: D1Database): AuditRepository {
	return {
		async insertAndTrim(entry, retentionDays) {
			await db.batch([
				db
					.prepare(
						`INSERT INTO admin_audit (id, actor_id, actor_email, action, target_id, target_label, detail)
						 VALUES (?, ?, ?, ?, ?, ?, ?)`
					)
					.bind(
						entry.id,
						entry.actorId,
						entry.actorEmail,
						entry.action,
						entry.targetId,
						entry.targetLabel,
						entry.detail ? JSON.stringify(entry.detail) : null
					),
				db
					.prepare(`DELETE FROM admin_audit WHERE created_at < datetime('now', ?)`)
					.bind(`-${retentionDays} days`)
			]);
		},

		async list({ action, limit, offset }) {
			const actions: readonly string[] = action ? [action] : ADMIN_ACTIONS;
			const filter = `WHERE action IN (${actions.map(() => '?').join(', ')})`;
			const args: unknown[] = [...actions, limit + 1, offset];
			const { results } = await db
				.prepare(`SELECT * FROM admin_audit ${filter} ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`)
				.bind(...args)
				.all<AuditRow>();
			return results.map(mapRow).filter((entry): entry is AuditEntry => entry !== null);
		}
	};
}
