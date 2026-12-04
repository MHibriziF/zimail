import { json, type RequestHandler } from '@sveltejs/kit';
import { getAuthService } from '$lib/server/auth';
import { getAuditService } from '$lib/server/audit';

export const PATCH: RequestHandler = async ({ params, request, locals, platform }) => {
	if (!locals.user?.is_admin) {
		return json({ error: 'Forbidden' }, { status: 403 });
	}

	if (!platform?.env.DB) return json({ error: 'Database unavailable' }, { status: 503 });
	const auth = getAuthService(platform);

	const body = (await request.json()) as { password?: unknown; isAdmin?: unknown };
	const hasPassword = body.password !== undefined;
	const hasRole = body.isAdmin !== undefined;

	if (!hasPassword && !hasRole) {
		return json({ error: 'Nothing to update' }, { status: 400 });
	}

	if (hasRole && typeof body.isAdmin !== 'boolean') {
		return json({ error: 'isAdmin must be a boolean' }, { status: 400 });
	}

	if (hasPassword && (typeof body.password !== 'string' || !body.password)) {
		return json({ error: 'Password is required' }, { status: 400 });
	}

	const audit = getAuditService(platform);
	const target = await auth.getUserById(params.id!);
	const auditTarget = { id: params.id!, label: target?.email ?? null };

	try {
		if (hasRole) {
			await auth.setUserAdmin(locals.user, params.id!, body.isAdmin as boolean);
			await audit.record(locals.user, 'user.role', auditTarget, { isAdmin: body.isAdmin as boolean });
		}

		if (hasPassword) {
			await auth.setUserPassword(params.id!, body.password as string);
			await audit.record(locals.user, 'user.password_reset', auditTarget, { method: 'set' });
		}

		return json({ ok: true });
	} catch (error) {
		return json(
			{ error: error instanceof Error ? error.message : 'Failed to update user' },
			{ status: 400 }
		);
	}
};

export const DELETE: RequestHandler = async ({ params, locals, platform }) => {
	if (!locals.user?.is_admin) {
		return json({ error: 'Forbidden' }, { status: 403 });
	}

	if (!platform?.env.DB) return json({ error: 'Database unavailable' }, { status: 503 });

	try {
		const auth = getAuthService(platform);
		const target = await auth.getUserById(params.id!);
		await auth.deleteUser(platform.env.ATTACHMENTS, locals.user, params.id!);
		await getAuditService(platform).record(locals.user, 'user.delete', {
			id: params.id!,
			label: target?.email ?? null
		});
		return json({ ok: true });
	} catch (error) {
		return json(
			{ error: error instanceof Error ? error.message : 'Failed to delete user' },
			{ status: 400 }
		);
	}
};
