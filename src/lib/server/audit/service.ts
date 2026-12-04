import type { User } from '$lib/types';
import { AUDIT_PAGE_SIZE, AUDIT_RETENTION_DAYS, type AdminAction, type AuditDetail, type AuditEntry } from '$lib/admin-audit';
import type { AuditRepository } from './repository';

export type AuditTarget = { id: string; label: string | null };

export type AuditPage = { entries: AuditEntry[]; page: number; hasMore: boolean };

export type AuditService = {
	/**
	 * Records an admin action after it has happened. Never throws: the action
	 * already succeeded, and a failed log write must not report it as failed.
	 */
	record(actor: User, action: AdminAction, target: AuditTarget | null, detail?: AuditDetail): Promise<void>;
	list(options: { action: AdminAction | null; page: number }): Promise<AuditPage>;
};

export function createAuditService(
	repo: AuditRepository,
	{ newId = () => crypto.randomUUID() }: { newId?: () => string } = {}
): AuditService {
	return {
		async record(actor, action, target, detail) {
			try {
				await repo.insertAndTrim(
					{
						id: newId(),
						actorId: actor.id,
						actorEmail: actor.email,
						action,
						targetId: target?.id ?? null,
						targetLabel: target?.label ?? null,
						detail: detail ?? null
					},
					AUDIT_RETENTION_DAYS
				);
			} catch (error) {
				console.error('Failed to record admin action', action, error);
			}
		},

		async list({ action, page }) {
			const current = Math.max(1, Math.floor(page) || 1);
			const rows = await repo.list({
				action,
				limit: AUDIT_PAGE_SIZE,
				offset: (current - 1) * AUDIT_PAGE_SIZE
			});
			return {
				entries: rows.slice(0, AUDIT_PAGE_SIZE),
				page: current,
				hasMore: rows.length > AUDIT_PAGE_SIZE
			};
		}
	};
}
