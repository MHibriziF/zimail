import { json, type RequestHandler } from '@sveltejs/kit';
import type { D1Database } from '@cloudflare/workers-types';
import type { User } from '$lib/types';
import { getAuthService, PASSWORD_RESET_TTL_MINUTES, type AuthService } from '$lib/server/auth';
import { getEmailProvider } from '$lib/server/context';
import type { EmailProvider } from '$lib/server/email-provider';
import { notifySecurityEvent, sendPasswordResetLink } from '$lib/server/outbound/security-notice';

type ResetBody = { method?: unknown; password?: unknown };

type ResetContext = {
	db: D1Database;
	auth: AuthService;
	provider: EmailProvider;
	actor: User;
	targetId: string;
	origin: string;
};

function failure(error: unknown, fallback: string, status = 400) {
	return json({ error: error instanceof Error ? error.message : fallback }, { status });
}

async function resetWithTemporary(ctx: ResetContext, password: unknown) {
	if (typeof password !== 'string' || !password) {
		return json({ error: 'Password is required' }, { status: 400 });
	}
	try {
		const user = await ctx.auth.resetUserPassword(ctx.actor, ctx.targetId, password);
		await notifySecurityEvent(ctx.db, ctx.provider, user, 'admin-reset');
		return json({ ok: true });
	} catch (error) {
		return failure(error, 'Could not reset the password');
	}
}

async function sendResetLink(ctx: ResetContext) {
	let reset;
	try {
		reset = await ctx.auth.startAdminResetLink(ctx.actor, ctx.targetId);
	} catch (error) {
		return failure(error, 'Could not send a reset link');
	}

	const link = `${ctx.origin}/reset?token=${encodeURIComponent(reset.token)}`;
	try {
		await sendPasswordResetLink(ctx.db, ctx.provider, reset.user, reset.recoveryEmail, link, PASSWORD_RESET_TTL_MINUTES, 'admin');
	} catch {
		return json({ error: 'The reset link could not be sent' }, { status: 502 });
	}
	return json({ ok: true, sentTo: reset.recoveryEmail });
}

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

	const ctx: ResetContext = {
		db,
		auth: getAuthService(platform),
		provider: getEmailProvider(platform),
		actor: locals.user,
		targetId: params.id!,
		origin: url.origin
	};

	if (body.method === 'temporary') return resetWithTemporary(ctx, body.password);
	if (body.method === 'link') return sendResetLink(ctx);
	return json({ error: 'method must be "temporary" or "link"' }, { status: 400 });
};
