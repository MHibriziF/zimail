import { json, type RequestHandler } from '@sveltejs/kit';
import { getAuthService, PASSWORD_RESET_TTL_MINUTES } from '$lib/server/auth';
import { getEmailProvider } from '$lib/server/context';
import { notifySecurityEvent, sendPasswordResetLink } from '$lib/server/outbound/security-notice';

type ResetBody = { method?: unknown; password?: unknown };

/**
 * An admin resets another user's password (#298), either with a temporary
 * password the user must replace at next sign-in, or by mailing a reset link to
 * their verified recovery address.
 */
export const POST: RequestHandler = async ({ params, request, url, locals, platform }) => {
	if (!locals.user?.is_admin) {
		return json({ error: 'Forbidden' }, { status: 403 });
	}
	const db = platform?.env.DB;
	if (!db) return json({ error: 'Database unavailable' }, { status: 503 });

	let body: ResetBody;
	try {
		body = (await request.json()) as ResetBody;
	} catch {
		return json({ error: 'Invalid request' }, { status: 400 });
	}

	const auth = getAuthService(platform);
	const provider = getEmailProvider(platform);

	if (body.method === 'temporary') {
		if (typeof body.password !== 'string' || !body.password) {
			return json({ error: 'Password is required' }, { status: 400 });
		}
		try {
			const user = await auth.resetUserPassword(locals.user, params.id!, body.password);
			await notifySecurityEvent(db, provider, user, 'admin-reset');
			return json({ ok: true });
		} catch (error) {
			return json({ error: error instanceof Error ? error.message : 'Could not reset the password' }, { status: 400 });
		}
	}

	if (body.method === 'link') {
		let reset;
		try {
			reset = await auth.startAdminResetLink(locals.user, params.id!);
		} catch (error) {
			return json({ error: error instanceof Error ? error.message : 'Could not send a reset link' }, { status: 400 });
		}

		const link = `${url.origin}/reset?token=${encodeURIComponent(reset.token)}`;
		try {
			await sendPasswordResetLink(db, provider, reset.user, reset.recoveryEmail, link, PASSWORD_RESET_TTL_MINUTES, 'admin');
		} catch {
			return json({ error: 'The reset link could not be sent' }, { status: 502 });
		}
		return json({ ok: true, sentTo: reset.recoveryEmail });
	}

	return json({ error: 'method must be "temporary" or "link"' }, { status: 400 });
};
