/** Admin actions recorded in the audit log (#297). Shared by the server and the Activity section. */
export const ADMIN_ACTIONS = [
	'user.create',
	'user.delete',
	'user.password_reset',
	'user.role',
	'domain.connect',
	'domain.disconnect',
	'domain.relink',
	'domain.catchall'
] as const;

export type AdminAction = (typeof ADMIN_ACTIONS)[number];

export function isAdminAction(value: string | null | undefined): value is AdminAction {
	return (ADMIN_ACTIONS as readonly string[]).includes(value ?? '');
}

/** Short facts about the change. Never a password or token. */
export type AuditDetail = Record<string, string | boolean | null>;

export type AuditEntry = {
	id: string;
	actorId: string;
	actorEmail: string;
	action: AdminAction;
	targetId: string | null;
	targetLabel: string | null;
	detail: AuditDetail | null;
	createdAt: string;
};

export const AUDIT_PAGE_SIZE = 50;

/** How long entries are kept. Trimmed as new ones are written, so an idle install does no work. */
export const AUDIT_RETENTION_DAYS = 180;
