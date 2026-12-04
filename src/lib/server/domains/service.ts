import type { Domain, MailAddress } from '$lib/types';
import { cleanSignature } from '../util/signature-html';
import { parseEmailAddress } from '../util/email-address';
import type { EmailProvider, ProviderDomain } from '../email-provider';
import type { DomainsRepository, NewUnroutedEmail, UnroutedEmail } from './repository';

export type InboundRoute = {
	userId: string;
	domainId: string | null;
	/** The registered address row that claimed the message; null via catch-all. */
	addressId: string | null;
	address: string;
	viaCatchall: boolean;
};

export type CreateAddressInput = {
	userId: string;
	domainId: string;
	localPart: string;
	label?: string | null;
	/** Admins may claim any free address; members are kept off role and catch-all addresses. */
	actorIsAdmin: boolean;
};

export type AddressUpdate = { label?: string | null; signature?: string | null; replyTo?: string | null };

/** Characters that can't appear in a bare address, or that would turn one into a list. */
const NOT_IN_ADDRESS = /[\s<>",;()[\]\\]/;

/**
 * One plain address, or `null` for none. Pointing an address's replies back at
 * itself is what happens with no header at all, so that is stored as none too.
 */
export function cleanReplyTo(value: string | null, ownAddress: string): string | null {
	const raw = value?.trim() ?? '';
	if (!raw) return null;

	// `Name <addr>` is unwrapped; anything else must already be the bare address,
	// since the parser would otherwise pick one out of `a b@example.com`.
	const address = raw.includes('<') ? parseEmailAddress(raw) : raw.toLowerCase();
	const [local, domain, ...rest] = address.split('@');
	const valid =
		rest.length === 0 &&
		Boolean(local) &&
		Boolean(domain) &&
		domain.includes('.') &&
		!domain.startsWith('.') &&
		!domain.endsWith('.') &&
		!NOT_IN_ADDRESS.test(address);
	if (!valid) {
		throw new DomainsServiceError(400, 'Reply-To must be a single email address', 'invalid_reply_to');
	}
	return address === ownAddress.toLowerCase() ? null : address;
}

export type DomainsServiceErrorCode = 'reserved_address' | 'catchall_address' | 'invalid_reply_to';

export class DomainsServiceError extends Error {
	readonly status: number;
	readonly code: DomainsServiceErrorCode | null;

	constructor(status: number, message: string, code: DomainsServiceErrorCode | null = null) {
		super(message);
		this.name = 'DomainsServiceError';
		this.status = status;
		this.code = code;
	}
}

const LOCAL_PART = /^[a-z0-9._%+-]+$/i;

const RESERVED_LOCAL_PARTS = new Set([
	'postmaster',
	'abuse',
	'admin',
	'administrator',
	'hostmaster',
	'webmaster',
	'security',
	'root',
	'noreply',
	'no-reply',
	'mailer-daemon',
	'support',
	'billing',
	'info'
]);

/** `postmaster+anything` is still postmaster's mail. */
export function isReservedLocalPart(localPart: string): boolean {
	return RESERVED_LOCAL_PARTS.has(localPart.toLowerCase().split('+')[0]);
}

export type DomainsService = {
	listConnected(): Promise<Domain[]>;
	getDomain(id: string): Promise<Domain | null>;
	sync(): Promise<Domain[]>;
	connect(providerDomainIds: string[]): Promise<Domain[]>;
	refreshDomain(id: string): Promise<Domain>;
	/**
	 * Asks the provider again about each domain that can't send yet, writing only
	 * those whose status changed. Provider errors leave the stored row as it was,
	 * and a domain disconnected meanwhile is dropped rather than reconnected.
	 */
	refreshUnsent(domains: Domain[]): Promise<{ domains: Domain[]; nowSending: string[] }>;
	disconnectDomain(id: string): Promise<void>;
	setCatchallUser(domainId: string, userId: string | null): Promise<void>;

	listAddressesForUser(userId: string): Promise<MailAddress[]>;
	listAllAddresses(): Promise<MailAddress[]>;
	getAddressForUser(userId: string, addressId: string): Promise<MailAddress | null>;
	getDefaultAddress(userId: string): Promise<MailAddress | null>;
	createAddress(input: CreateAddressInput): Promise<MailAddress>;
	updateAddress(userId: string, addressId: string, patch: AddressUpdate): Promise<MailAddress>;
	setDefaultAddress(userId: string, addressId: string): Promise<void>;
	deleteAddress(userId: string, addressId: string): Promise<void>;

	resolveInboundRoute(recipients: string[]): Promise<InboundRoute | null>;
	/** Returns whether a new row was stored — false when this is a provider retry. */
	recordUnroutedEmail(input: NewUnroutedEmail): Promise<boolean>;
	listUnroutedEmails(limit?: number): Promise<UnroutedEmail[]>;
};

export type DomainsServiceDeps = {
	repo: DomainsRepository;
	/**
	 * Lazy so constructing the service never requires a configured mail
	 * provider — only `sync`/`connect`/`refreshDomain` actually call it.
	 */
	getProvider?: () => EmailProvider;
};

function providerStatusChanged(stored: Domain, remote: ProviderDomain): boolean {
	return (
		stored.status !== remote.status ||
		stored.sending_enabled !== remote.sendingEnabled ||
		stored.receiving_enabled !== remote.receivingEnabled ||
		stored.region !== (remote.region ?? null)
	);
}

function requireProvider(deps: DomainsServiceDeps): EmailProvider {
	if (!deps.getProvider) {
		throw new DomainsServiceError(503, 'No email provider available in this context');
	}
	return deps.getProvider();
}

export function createDomainsService(deps: DomainsServiceDeps): DomainsService {
	const { repo } = deps;

	async function connectOne(providerDomainId: string): Promise<Domain> {
		const remote = await requireProvider(deps).getDomain(providerDomainId);
		return repo.upsertDomain(remote);
	}

	// Mail to an unclaimed address goes to the catch-all owner, so a member who
	// claimed it would take over mail someone else already relies on.
	async function assertMemberMayClaim(domain: Domain, userId: string, localPart: string, address: string) {
		if (isReservedLocalPart(localPart)) {
			throw new DomainsServiceError(403, `${address} is kept for the admin`, 'reserved_address');
		}
		const catchallUserId = domain.catchall_user_id;
		if (
			catchallUserId &&
			catchallUserId !== userId &&
			(await repo.hasCatchallMailFor(catchallUserId, domain.id, address))
		) {
			throw new DomainsServiceError(
				403,
				`${address} already gets mail through the catch-all`,
				'catchall_address'
			);
		}
	}

	return {
		listConnected: () => repo.listConnected(),
		getDomain: (id) => repo.getDomain(id),

		async sync() {
			const connected = await repo.listConnected();
			if (connected.length === 0) return [];

			const remote = await requireProvider(deps).listDomains();
			const byId = new Map(remote.map((domain) => [domain.id, domain]));

			for (const domain of connected) {
				const match = byId.get(domain.provider_domain_id);
				if (match) {
					await repo.updateDomainStatus(domain.id, domain.provider_domain_id, match);
				} else {
					await repo.markDomainMissing(domain.id);
				}
			}

			return repo.listConnected();
		},

		async connect(providerDomainIds) {
			const connected: Domain[] = [];
			for (const id of providerDomainIds) {
				connected.push(await connectOne(id));
			}
			return connected;
		},

		async refreshDomain(id) {
			const domain = await repo.getDomain(id);
			if (!domain) throw new Error('Domain not connected');
			const providerId = domain.provider_domain_id;
			const remote = await requireProvider(deps).getDomain(providerId);
			const updated = await repo.updateDomainStatus(domain.id, providerId, remote);
			if (updated) return updated;
			// Moved to another provider while we asked: the newer link's status stands.
			const current = await repo.getDomain(id);
			if (!current) throw new Error('Domain not connected');
			return current;
		},

		async refreshUnsent(domains) {
			const nowSending: string[] = [];
			const refreshed: Array<Domain | null> = await Promise.all(
				domains.map(async (domain) => {
					if (domain.sending_enabled) return domain;
					const providerId = domain.provider_domain_id;

					let remote: ProviderDomain;
					try {
						remote = await requireProvider(deps).getDomain(providerId);
					} catch {
						return domain;
					}
					if (!providerStatusChanged(domain, remote)) return domain;

					const updated =
						(await repo.updateDomainStatus(domain.id, providerId, remote)) ??
						(await repo.getDomain(domain.id));
					if (updated?.sending_enabled) nowSending.push(updated.id);
					return updated;
				})
			);
			return { domains: refreshed.filter((domain): domain is Domain => domain !== null), nowSending };
		},
		disconnectDomain: (id) => repo.disconnectDomain(id),
		setCatchallUser: (domainId, userId) => repo.setCatchallUser(domainId, userId),

		listAddressesForUser: (userId) => repo.listAddressesForUser(userId),
		listAllAddresses: () => repo.listAllAddresses(),
		getAddressForUser: (userId, addressId) => repo.getAddressForUser(userId, addressId),

		async getDefaultAddress(userId) {
			const addresses = await repo.listAddressesForUser(userId);
			return addresses[0] ?? null;
		},

		async createAddress(input) {
			const domain = await repo.getDomain(input.domainId);
			if (!domain) {
				throw new DomainsServiceError(400, 'Domain is not connected');
			}

			const localPart = input.localPart.trim().toLowerCase().split('@')[0];
			if (!LOCAL_PART.test(localPart)) {
				throw new DomainsServiceError(400, 'Use letters, numbers and . _ % + - before the @');
			}

			const address = `${localPart}@${domain.name}`;
			const existing = await repo.findAddressByValue(address);
			if (existing) {
				throw new DomainsServiceError(400, `${address} is already taken`);
			}

			if (!input.actorIsAdmin) {
				await assertMemberMayClaim(domain, input.userId, localPart, address);
			}

			const isFirst = (await repo.listAddressesForUser(input.userId)).length === 0;
			const id = crypto.randomUUID();

			await repo.insertAddress({
				id,
				userId: input.userId,
				domainId: domain.id,
				address,
				label: input.label?.trim() || null,
				isDefault: isFirst
			});

			const created = await repo.getAddressForUser(input.userId, id);
			if (!created) throw new DomainsServiceError(400, 'Failed to create address');
			return created;
		},

		async updateAddress(userId, addressId, patch) {
			const current = await repo.getAddressForUser(userId, addressId);
			if (!current) {
				throw new DomainsServiceError(404, 'Address not found');
			}

			const label = patch.label !== undefined ? patch.label?.trim() || null : current.label;
			// Blank means "use the account signature", stored as null.
			const signature =
				patch.signature !== undefined
					? (await cleanSignature(patch.signature ?? '')) || null
					: current.signature;

			const replyTo = patch.replyTo !== undefined ? cleanReplyTo(patch.replyTo, current.address) : current.reply_to;

			await repo.updateAddressRow(userId, addressId, { label, signature, replyTo });

			const saved = await repo.getAddressForUser(userId, addressId);
			if (!saved) throw new DomainsServiceError(400, 'Failed to update address');
			return saved;
		},

		setDefaultAddress: (userId, addressId) => repo.setDefaultAddress(userId, addressId),
		deleteAddress: (userId, addressId) => repo.deleteAddress(userId, addressId),

		/**
		 * The provider accepts mail for every address on a connected domain, so we
		 * try an exact address match first and fall back to the domain's catch-all
		 * owner.
		 */
		async resolveInboundRoute(recipients) {
			const candidates = recipients
				.map((value) => value.trim().toLowerCase())
				.filter((value) => value.includes('@'));

			if (candidates.length === 0) return null;

			const matches = await repo.findAddressesByValues(candidates);
			if (matches.length > 0) {
				// Honour the order the recipients arrived in, not the row order.
				for (const candidate of candidates) {
					const match = matches.find((row) => row.address.toLowerCase() === candidate);
					if (match) {
						return {
							userId: match.userId,
							domainId: match.domainId,
							addressId: match.id,
							address: match.address,
							viaCatchall: false
						};
					}
				}
			}

			for (const candidate of candidates) {
				const domainName = candidate.split('@')[1];
				if (!domainName) continue;

				const domain = await repo.findDomainCatchallByName(domainName);
				if (domain?.catchallUserId) {
					return {
						userId: domain.catchallUserId,
						domainId: domain.id,
						addressId: null,
						address: candidate,
						viaCatchall: true
					};
				}
			}

			return null;
		},

		recordUnroutedEmail: (input) => repo.recordUnroutedEmail(input),
		listUnroutedEmails: (limit = 50) => repo.listUnroutedEmails(limit)
	};
}
