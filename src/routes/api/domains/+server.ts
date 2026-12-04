import { json, type RequestHandler } from '@sveltejs/kit';
import {
	ConfigError,
	safeEmailProviderKind,
	hasProviderConfigured,
	listAvailableDomains,
	ProviderError,
	providerLoadError
} from '$lib/server/context';
import { getDomainsService } from '$lib/server/domains';
import { getAuditService } from '$lib/server/audit';

/** The provider turning the request down is a 400; it failing, or anything else, is a 502. */
function listFailureStatus(error: unknown): number {
	if (!(error instanceof ProviderError)) return 502;
	return error.status >= 500 ? 502 : 400;
}

/**
 * GET  — every domain the configured provider can reach, flagged with
 *        whether it is already connected to this dashboard.
 * POST — connect one (or several) of them.
 */
export const GET: RequestHandler = async ({ locals, platform, url }) => {
	if (!platform?.env.DB || !locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const domains = getDomainsService(platform);
	const connected = await domains.listConnected();
	const providerKind = safeEmailProviderKind(platform);

	// Non-admins only need what is already wired up.
	if (!locals.user.is_admin) {
		return json({
			connected,
			available: [],
			providerConfigured: true,
			providerKind
		});
	}

	try {
		if (url.searchParams.get('sync') === '1') {
			return json({
				connected: await domains.sync(),
				available: [],
				providerKind
			});
		}

		return json({
			connected,
			providerConfigured: true,
			providerKind,
			available: await listAvailableDomains(
				platform,
				connected.map((domain) => domain.id)
			)
		});
	} catch (error) {
		if (error instanceof ConfigError) {
			return json({
				connected,
				available: [],
				providerConfigured: false,
				providerKind,
				error: error.message
			});
		}
		return json(
			{
				connected,
				available: [],
				providerConfigured: hasProviderConfigured(platform),
				providerKind,
				error: providerLoadError(providerKind, error)
			},
			{ status: listFailureStatus(error) }
		);
	}
};

export const POST: RequestHandler = async ({ request, locals, platform }) => {
	if (!platform?.env.DB || !locals.user?.is_admin) {
		return json({ error: 'Forbidden' }, { status: 403 });
	}

	const body = (await request.json()) as { domainIds?: string[]; domainId?: string };
	const ids = body.domainIds ?? (body.domainId ? [body.domainId] : []);

	if (ids.length === 0) {
		return json({ error: 'Select at least one domain' }, { status: 400 });
	}

	const domains = getDomainsService(platform);

	const audit = getAuditService(platform);

	try {
		// One at a time, so a domain that connected before a later one failed is still recorded.
		const connected = [];
		for (const id of ids) {
			const [domain] = await domains.connect([id]);
			await audit.record(locals.user, 'domain.connect', { id: domain.id, label: domain.name });
			connected.push(domain);
		}
		return json({ connected, domains: await domains.listConnected() }, { status: 201 });
	} catch (error) {
		const message =
			error instanceof ConfigError || error instanceof ProviderError
				? error.message
				: 'Failed to connect domain';
		return json({ error: message }, { status: 400 });
	}
};
