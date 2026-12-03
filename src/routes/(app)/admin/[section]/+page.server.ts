import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { isAdminSection } from '$lib/admin-section';
import { getAuthService } from '$lib/server/auth';
import { listAvailableDomains, providerLoadError, safeEmailProviderKind } from '$lib/server/context';
import { getDomainsService, type UnroutedEmail } from '$lib/server/domains';
import type { AvailableDomain, MailAddress, User } from '$lib/types';

const UNROUTED_SHOWN = 25;

type ProviderDomains = { available: AvailableDomain[]; loadError: string | null };

/** Each section loads only what it shows; only Domains asks the mail provider for anything. */
export const load: PageServerLoad = async ({ params, locals, platform }) => {
	const section = params.section;
	if (!isAdminSection(section)) {
		throw error(404, 'Not found');
	}

	const providerKind = safeEmailProviderKind(platform);
	const empty = {
		section,
		domains: locals.domains,
		providerKind,
		users: [] as User[],
		addresses: [] as MailAddress[],
		available: [] as AvailableDomain[],
		unrouted: [] as UnroutedEmail[],
		recoverable: [] as string[],
		nowSending: [] as string[],
		loadError: null as string | null
	};
	if (!platform?.env.DB) return { ...empty, loadError: 'Database unavailable' };

	const domains = getDomainsService(platform);
	if (section === 'unrouted') {
		return { ...empty, unrouted: await domains.listUnroutedEmails(UNROUTED_SHOWN) };
	}

	const auth = getAuthService(platform);
	if (section === 'users') {
		const [users, addresses, recoverable] = await Promise.all([
			auth.listUsers(),
			domains.listAllAddresses(),
			auth.listUserIdsWithRecovery()
		]);
		return { ...empty, users, addresses, recoverable };
	}

	// One provider call per domain that can't send yet, only while an admin is looking (#299).
	const [users, addresses, checked] = await Promise.all([
		auth.listUsers(),
		domains.listAllAddresses(),
		domains.refreshUnsent(locals.domains)
	]);

	const provider: ProviderDomains = await listAvailableDomains(
		platform,
		locals.domains.map((domain) => domain.id)
	).then(
		(available) => ({ available, loadError: null }),
		(err: unknown) => ({ available: [], loadError: providerLoadError(providerKind, err) })
	);
	return { ...empty, domains: checked.domains, nowSending: checked.nowSending, users, addresses, ...provider };
};
