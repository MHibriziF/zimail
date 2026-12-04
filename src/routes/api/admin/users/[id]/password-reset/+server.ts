import { json, type RequestHandler } from '@sveltejs/kit';
import type { D1Database } from '@cloudflare/workers-types';
import type { User } from '$lib/types';
import {
	getAuthService,
	PASSWORD_RESET_TTL_MINUTES,
	type AdminResetRefusal,
	type AuthService
} from '$lib/server/auth';
import { getEmailProvider } from '$lib/server/context';
import { getAuditService } from '$lib/server/audit';
import { notifySecurityEvent, sendPasswordResetLink } from '$lib/server/outbound/security-notice';

type ResetBody = { method?: unknown; password?: unknown };

type ResetContext = {
	db: D1Database;
	auth: AuthService;
	platform: App.Platform;
	actor: User;
	targetId: string;
	origin: string;
};

const REFUSALS: Record<AdminResetRefusal, string> = {
	own_password: 'Change your own password in Settings',
	password_too_short: 'The temporary password is too short',
	not_found: 'User not found',
	no_recovery: 'This user has no verified recovery address',
	cooldown: 'A reset link was sent recently. Try again in a few minutes'
};

function refused(refusal: AdminResetRefusal) {
	return json({ error: REFUSALS[refusal], code: refusal }, { status: refusal === 'not_found' ? 404 : 400 });
}

async function resetWithTemporary(ctx: ResetContext, password: unknown) {
	if (typeof password !== 'string' || !password) {
		return json({ error: 'Password is required', code: 'password_too_short' }, { status: 400 });
	}

	const outcome = await ctx.auth.resetUserPassword(ctx.actor, ctx.targetId, password);
	if (!outcome.ok) return refused(outcome.refusal);
	const user = outcome.value;
	await getAuditService(ctx.platform).record(ctx.actor, 'user.password_reset', { id: user.id, label: user.email }, { method: 'temporary' });

	// The reset has happened; a mail provider that isn't set up must not undo it.
	try {
		await notifySecurityEvent(ctx.db, getEmailProvider(ctx.platform), user, 'admin-reset');
	} catch {
		// notifySecurityEvent never throws itself; this covers building the provider.
	}
	return json({ ok: true });
}

async function sendResetLink(ctx: ResetContext) {
	let provider;
	try {
		provider = getEmailProvider(ctx.platform);
	} catch {
		return json({ error: 'No mail provider is set up to send the link', code: 'no_provider' }, { status: 503 });
	}

	const outcome = await ctx.auth.startAdminResetLink(ctx.actor, ctx.targetId);
	if (!outcome.ok) return refused(outcome.refusal);
	const reset = outcome.value;
	// The user is already signed out at this point, so it is recorded even if the mail then fails.
	await getAuditService(ctx.platform).record(
		ctx.actor,
		'user.password_reset',
		{ id: reset.user.id, label: reset.user.email },
		{ method: 'link' }
	);

	const link = `${ctx.origin}/reset?token=${encodeURIComponent(reset.token)}`;
	try {
		await sendPasswordResetLink(ctx.db, provider, reset.user, reset.recoveryEmail, link, PASSWORD_RESET_TTL_MINUTES, 'admin');
	} catch {
		return json({ error: 'The reset link could not be sent', code: 'send_failed' }, { status: 502 });
	}
	return json({ ok: true, sentTo: reset.recoveryEmail });
}

/**
 * An admin resets another user's password (#298), either with a temporary
 * password the user must replace at next sign-in, or by mailing a reset link to
 * their verified recovery address. Both sign the user out everywhere.
 */
export const POST: RequestHandler = async ({ params, request, url, locals, platform }) => {
	if (!locals.user?.is_admin) {
		return json({ error: 'Forbidden' }, { status: 403 });
	}
	const db = platform?.env.DB;
	if (!platform || !db) return json({ error: 'Database unavailable' }, { status: 503 });

	let body: ResetBody;
	try {
		body = (await request.json()) as ResetBody;
	} catch {
		return json({ error: 'Invalid request' }, { status: 400 });
	}

	const ctx: ResetContext = {
		db,
		auth: getAuthService(platform),
		platform,
		actor: locals.user,
		targetId: params.id!,
		origin: url.origin
	};

	if (body.method === 'temporary') return resetWithTemporary(ctx, body.password);
	if (body.method === 'link') return sendResetLink(ctx);
	return json({ error: 'method must be "temporary" or "link"' }, { status: 400 });
};
