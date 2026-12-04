import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Domain, MailAddress } from '$lib/types';
import type { EmailProvider, ProviderDomain } from '../../email-provider';
import type { DomainsRepository, MatchedAddress } from '../repository';
import { createDomainsService, DomainsServiceError } from '../service';

function domain(overrides: Partial<Domain> = {}): Domain {
	const id = overrides.id ?? 'domain-1';
	return {
		id,
		provider_domain_id: id,
		name: 'example.com',
		status: 'active',
		region: null,
		sending_enabled: true,
		receiving_enabled: true,
		catchall_user_id: null,
		created_at: '2026-01-01',
		synced_at: null,
		...overrides
	};
}

function address(overrides: Partial<MailAddress> = {}): MailAddress {
	return {
		id: 'address-1',
		user_id: 'user-1',
		domain_id: 'domain-1',
		domain_name: 'example.com',
		address: 'me@example.com',
		label: null,
		is_default: true,
		signature: null,
		reply_to: null,
		created_at: '2026-01-01',
		...overrides
	};
}

/**
 * An in-memory `DomainsRepository` — no SQL, no D1, just plain arrays. This is
 * the payoff of the repository/service split: business rules get tested
 * without hand-rolling a fake database.
 */
type CatchallMail = { userId: string; domainId: string; address: string };

function fakeRepo(
	seed: { domains?: Domain[]; addresses?: MailAddress[]; catchallMail?: CatchallMail[] } = {}
): DomainsRepository {
	const domains = seed.domains ?? [];
	const addresses = seed.addresses ?? [];
	const catchallMail = seed.catchallMail ?? [];

	return {
		async listConnected() {
			return domains;
		},
		async getDomain(id) {
			return domains.find((d) => d.id === id) ?? null;
		},
		async getDomainByName(name) {
			return domains.find((d) => d.name === name) ?? null;
		},
		async upsertDomain(providerDomain: ProviderDomain) {
			const existing = domains.find((d) => d.name === providerDomain.name);
			const updated = domain({
				id: existing?.id ?? providerDomain.id,
				provider_domain_id: providerDomain.id,
				name: providerDomain.name,
				status: providerDomain.status,
				region: providerDomain.region ?? null,
				sending_enabled: providerDomain.sendingEnabled,
				receiving_enabled: providerDomain.receivingEnabled,
				catchall_user_id: existing?.catchall_user_id ?? null
			});
			if (existing) Object.assign(existing, updated);
			else domains.push(updated);
			return updated;
		},
		async disconnectDomain(id) {
			const index = domains.findIndex((d) => d.id === id);
			if (index >= 0) domains.splice(index, 1);
		},
		async setCatchallUser(domainId, userId) {
			const found = domains.find((d) => d.id === domainId);
			if (found) found.catchall_user_id = userId;
		},
		async updateDomainStatus(id: string, providerId: string, providerDomain: ProviderDomain) {
			const found = domains.find((d) => d.id === id);
			if (!found || found.provider_domain_id !== providerId) return null;
			Object.assign(found, {
				status: providerDomain.status,
				region: providerDomain.region ?? null,
				sending_enabled: providerDomain.sendingEnabled,
				receiving_enabled: providerDomain.receivingEnabled
			});
			return found;
		},
		async markDomainMissing(id) {
			const found = domains.find((d) => d.id === id);
			if (found) Object.assign(found, { status: 'missing', sending_enabled: false, receiving_enabled: false });
		},
		async listAddressesForUser(userId) {
			return addresses.filter((a) => a.user_id === userId);
		},
		async listAllAddresses() {
			return addresses;
		},
		async getAddressForUser(userId, addressId) {
			return addresses.find((a) => a.id === addressId && a.user_id === userId) ?? null;
		},
		async findAddressByValue(value) {
			const found = addresses.find((a) => a.address === value);
			return found ? { id: found.id } : null;
		},
		async findAddressesByValues(values): Promise<MatchedAddress[]> {
			return addresses
				.filter((a) => values.includes(a.address))
				.map((a) => ({ id: a.id, userId: a.user_id, domainId: a.domain_id, address: a.address }));
		},
		async findDomainCatchallByName(name) {
			const found = domains.find((d) => d.name === name);
			return found ? { id: found.id, catchallUserId: found.catchall_user_id } : null;
		},
		async hasCatchallMailFor(userId, domainId, value) {
			return catchallMail.some(
				(mail) => mail.userId === userId && mail.domainId === domainId && mail.address === value
			);
		},
		async insertAddress(input) {
			addresses.push(
				address({
					id: input.id,
					user_id: input.userId,
					domain_id: input.domainId,
					address: input.address,
					label: input.label,
					is_default: input.isDefault
				})
			);
		},
		async updateAddressRow(userId, addressId, patch) {
			const found = addresses.find((a) => a.id === addressId && a.user_id === userId);
			if (found) Object.assign(found, { label: patch.label, signature: patch.signature, reply_to: patch.replyTo });
		},
		async setDefaultAddress(userId, addressId) {
			for (const a of addresses) if (a.user_id === userId) a.is_default = a.id === addressId;
		},
		async deleteAddress(userId, addressId) {
			const index = addresses.findIndex((a) => a.id === addressId && a.user_id === userId);
			if (index >= 0) addresses.splice(index, 1);
		},
		async recordUnroutedEmail() {
			return true;
		},
		async listUnroutedEmails() {
			return [];
		}
	};
}

function fakeProvider(domains: ProviderDomain[] = []): EmailProvider {
	return {
		kind: 'resend',
		async send() {
			throw new Error('unused');
		},
		async listDomains() {
			return domains;
		},
		async getDomain(id) {
			const found = domains.find((d) => d.id === id);
			if (!found) throw new Error(`no such provider domain: ${id}`);
			return found;
		}
	};
}

describe('createAddress', () => {
	test('rejects an address on a domain that is not connected', async () => {
		const service = createDomainsService({ repo: fakeRepo() });
		await assert.rejects(
			service.createAddress({ userId: 'user-1', domainId: 'missing', localPart: 'me', actorIsAdmin: false }),
			(error) => error instanceof DomainsServiceError && error.message === 'Domain is not connected'
		);
	});

	test('rejects a local part with disallowed characters', async () => {
		const service = createDomainsService({ repo: fakeRepo({ domains: [domain()] }) });
		await assert.rejects(
			service.createAddress({ userId: 'user-1', domainId: 'domain-1', localPart: 'me you', actorIsAdmin: false }),
			/letters, numbers/
		);
	});

	test('rejects an address that already exists', async () => {
		const repo = fakeRepo({ domains: [domain()], addresses: [address({ address: 'me@example.com' })] });
		const service = createDomainsService({ repo });
		await assert.rejects(
			service.createAddress({ userId: 'user-2', domainId: 'domain-1', localPart: 'me', actorIsAdmin: true }),
			/already taken/
		);
	});

	test('the first address created for a user becomes their default', async () => {
		const repo = fakeRepo({ domains: [domain()] });
		const service = createDomainsService({ repo });
		const created = await service.createAddress({
			userId: 'user-1',
			domainId: 'domain-1',
			localPart: 'Me',
			actorIsAdmin: false
		});
		assert.equal(created.address, 'me@example.com');
		assert.equal(created.is_default, true);
	});
});

describe('createAddress for members', () => {
	const refusedWith = (code: string) => (error: unknown) =>
		error instanceof DomainsServiceError && error.code === code && error.status === 403;

	test('refuses role addresses, their +tag variants, and any casing', async () => {
		const service = createDomainsService({ repo: fakeRepo({ domains: [domain()] }) });
		for (const localPart of ['postmaster', 'Abuse', 'no-reply', 'mailer-daemon', 'billing+invoices', 'INFO+x']) {
			await assert.rejects(
				service.createAddress({ userId: 'member', domainId: 'domain-1', localPart, actorIsAdmin: false }),
				refusedWith('reserved_address'),
				localPart
			);
		}
	});

	test('allows names that only contain a role word', async () => {
		const service = createDomainsService({ repo: fakeRepo({ domains: [domain()] }) });
		const created = await service.createAddress({
			userId: 'member',
			domainId: 'domain-1',
			localPart: 'info-desk',
			actorIsAdmin: false
		});
		assert.equal(created.address, 'info-desk@example.com');
	});

	test('refuses an address the catch-all owner already receives mail for', async () => {
		const repo = fakeRepo({
			domains: [domain({ catchall_user_id: 'admin' })],
			catchallMail: [{ userId: 'admin', domainId: 'domain-1', address: 'bank@example.com' }]
		});
		const service = createDomainsService({ repo });
		await assert.rejects(
			service.createAddress({ userId: 'member', domainId: 'domain-1', localPart: 'Bank', actorIsAdmin: false }),
			refusedWith('catchall_address')
		);
		const fresh = await service.createAddress({
			userId: 'member',
			domainId: 'domain-1',
			localPart: 'ada',
			actorIsAdmin: false
		});
		assert.equal(fresh.address, 'ada@example.com');
	});

	test('the catch-all owner may claim their own catch-all mail', async () => {
		const repo = fakeRepo({
			domains: [domain({ catchall_user_id: 'member' })],
			catchallMail: [{ userId: 'member', domainId: 'domain-1', address: 'bank@example.com' }]
		});
		const service = createDomainsService({ repo });
		const created = await service.createAddress({
			userId: 'member',
			domainId: 'domain-1',
			localPart: 'bank',
			actorIsAdmin: false
		});
		assert.equal(created.address, 'bank@example.com');
	});

	test('admins stay unrestricted, including for other users', async () => {
		const repo = fakeRepo({
			domains: [domain({ catchall_user_id: 'admin' })],
			catchallMail: [{ userId: 'admin', domainId: 'domain-1', address: 'bank@example.com' }]
		});
		const service = createDomainsService({ repo });
		for (const localPart of ['postmaster', 'bank']) {
			const created = await service.createAddress({
				userId: 'member',
				domainId: 'domain-1',
				localPart,
				actorIsAdmin: true
			});
			assert.equal(created.address, `${localPart}@example.com`);
		}
	});
});

describe('getAddressForUser / getDefaultAddress', () => {
	test('getAddressForUser only returns the owning user\'s address', async () => {
		const service = createDomainsService({ repo: fakeRepo({ addresses: [address({ user_id: 'someone-else' })] }) });
		assert.equal(await service.getAddressForUser('user-1', 'address-1'), null);
		assert.equal((await service.getAddressForUser('someone-else', 'address-1'))?.id, 'address-1');
	});

	test('getDefaultAddress returns the first of the user\'s addresses, or null', async () => {
		const service = createDomainsService({ repo: fakeRepo({ addresses: [address()] }) });
		assert.equal((await service.getDefaultAddress('user-1'))?.id, 'address-1');
		assert.equal(await service.getDefaultAddress('nobody'), null);
	});
});

describe('updateAddress', () => {
	test('rejects an address the user does not own', async () => {
		const repo = fakeRepo({ addresses: [address({ user_id: 'someone-else' })] });
		const service = createDomainsService({ repo });
		await assert.rejects(
			service.updateAddress('user-1', 'address-1', { label: 'Work' }),
			/Address not found/
		);
	});

	test('stores a Reply-To as one lowercase address, and clears it when blank or the address itself', async () => {
		const repo = fakeRepo({ addresses: [address({ address: 'no-reply@example.com' })] });
		const service = createDomainsService({ repo });

		const set = await service.updateAddress('user-1', 'address-1', { replyTo: ' Support <Help@Example.com> ' });
		assert.equal(set.reply_to, 'help@example.com');

		const kept = await service.updateAddress('user-1', 'address-1', { label: 'Robot' });
		assert.equal(kept.reply_to, 'help@example.com');

		assert.equal((await service.updateAddress('user-1', 'address-1', { replyTo: 'NO-REPLY@example.com' })).reply_to, null);
		await service.updateAddress('user-1', 'address-1', { replyTo: 'help@example.com' });
		assert.equal((await service.updateAddress('user-1', 'address-1', { replyTo: '  ' })).reply_to, null);
	});

	test('refuses a Reply-To that is not one plain address', async () => {
		const service = createDomainsService({ repo: fakeRepo({ addresses: [address()] }) });
		for (const bad of ['help', 'help@', '@example.com', 'help@localhost', 'a@example.com, b@example.com', 'a b@example.com', 'help@.example.com', 'help@example.com.']) {
			await assert.rejects(service.updateAddress('user-1', 'address-1', { replyTo: bad }), /single email address/, bad);
		}
	});
});

describe('resolveInboundRoute', () => {
	test('prefers an exact address match, honouring recipient order', async () => {
		const repo = fakeRepo({
			addresses: [address({ id: 'a', address: 'first@example.com' }), address({ id: 'b', address: 'second@example.com' })]
		});
		const service = createDomainsService({ repo });
		const route = await service.resolveInboundRoute(['second@example.com', 'first@example.com']);
		assert.equal(route?.addressId, 'b');
		assert.equal(route?.viaCatchall, false);
	});

	test('falls back to the domain catch-all when no address matches', async () => {
		const repo = fakeRepo({ domains: [domain({ catchall_user_id: 'catchall-user' })] });
		const service = createDomainsService({ repo });
		const route = await service.resolveInboundRoute(['nobody@example.com']);
		assert.deepEqual(route, {
			userId: 'catchall-user',
			domainId: 'domain-1',
			addressId: null,
			address: 'nobody@example.com',
			viaCatchall: true
		});
	});

	test('returns null when nothing matches and there is no catch-all', async () => {
		const service = createDomainsService({ repo: fakeRepo({ domains: [domain({ catchall_user_id: null })] }) });
		assert.equal(await service.resolveInboundRoute(['nobody@example.com']), null);
	});
});

describe('sync', () => {
	test('refreshes domains still on the provider and marks the rest missing', async () => {
		const repo = fakeRepo({ domains: [domain({ id: 'kept' }), domain({ id: 'gone', name: 'gone.com' })] });
		const provider = fakeProvider([
			{ id: 'kept', name: 'example.com', status: 'active', sendingEnabled: true, receivingEnabled: true }
		]);
		const service = createDomainsService({ repo, getProvider: () => provider });

		const result = await service.sync();
		assert.equal(result.find((d) => d.id === 'kept')?.status, 'active');
		assert.equal(result.find((d) => d.id === 'gone')?.status, 'missing');
	});

	test('is a no-op when nothing is connected yet', async () => {
		const service = createDomainsService({
			repo: fakeRepo(),
			getProvider: () => {
				throw new Error('should not be called');
			}
		});
		assert.deepEqual(await service.sync(), []);
	});
});

describe('refreshUnsent', () => {
	const pending = (id: string) =>
		domain({ id, name: `${id}.com`, status: 'pending', sending_enabled: false, receiving_enabled: false });

	test('asks again only about domains that cannot send, and reports the ones that now can', async () => {
		const sending = domain({ id: 'live', name: 'live.com', status: 'verified', sending_enabled: true });
		const stored = [sending, pending('ready'), pending('still')];
		const repo = fakeRepo({ domains: stored });
		const asked: string[] = [];
		const provider = fakeProvider([
			{ id: 'ready', name: 'ready.com', status: 'verified', sendingEnabled: true, receivingEnabled: false },
			{ id: 'still', name: 'still.com', status: 'pending', sendingEnabled: false, receivingEnabled: false }
		]);
		const getDomain = provider.getDomain;
		provider.getDomain = (id) => {
			asked.push(id);
			return getDomain(id);
		};
		const service = createDomainsService({ repo, getProvider: () => provider });

		const result = await service.refreshUnsent(stored);

		assert.deepEqual(asked.sort(), ['ready', 'still']);
		assert.deepEqual(result.nowSending, ['ready']);
		assert.equal(result.domains.find((d) => d.id === 'ready')?.sending_enabled, true);
	});

	test('writes nothing when the provider reports the same status', async () => {
		const stored = [pending('still')];
		const repo = fakeRepo({ domains: stored });
		let writes = 0;
		const update = repo.updateDomainStatus;
		repo.updateDomainStatus = (id, providerId, remote) => {
			writes++;
			return update(id, providerId, remote);
		};
		const provider = fakeProvider([
			{ id: 'still', name: 'still.com', status: 'pending', sendingEnabled: false, receivingEnabled: false }
		]);
		const service = createDomainsService({ repo, getProvider: () => provider });

		const result = await service.refreshUnsent(stored);

		assert.equal(writes, 0);
		assert.deepEqual(result.nowSending, []);
	});

	test('drops a domain disconnected while the provider was asked, instead of reconnecting it', async () => {
		const stored = [pending('gone')];
		const repo = fakeRepo({ domains: [...stored] });
		const provider = fakeProvider([
			{ id: 'gone', name: 'gone.com', status: 'verified', sendingEnabled: true, receivingEnabled: false }
		]);
		const getDomain = provider.getDomain;
		provider.getDomain = async (id) => {
			const remote = await getDomain(id);
			await repo.disconnectDomain(id);
			return remote;
		};
		const service = createDomainsService({ repo, getProvider: () => provider });

		const result = await service.refreshUnsent(stored);

		assert.deepEqual(result, { domains: [], nowSending: [] });
		assert.equal(await repo.getDomain('gone'), null);
	});

	test('keeps the stored row when the provider fails', async () => {
		const stored = [pending('ready')];
		const service = createDomainsService({
			repo: fakeRepo({ domains: stored }),
			getProvider: () => {
				throw new Error('no provider configured');
			}
		});

		const result = await service.refreshUnsent(stored);
		assert.deepEqual(result, { domains: stored, nowSending: [] });
	});
});

describe('moving a domain to another provider (#309)', () => {
	const resendLinked = () =>
		domain({ id: 're_123', provider_domain_id: 're_123', name: 'example.com', catchall_user_id: 'user-1' });
	const smtpDomain: ProviderDomain = {
		id: 'example.com',
		name: 'example.com',
		status: 'verified',
		sendingEnabled: true,
		receivingEnabled: true
	};
	const address: MailAddress = {
		id: 'addr-1',
		user_id: 'user-1',
		domain_id: 're_123',
		address: 'me@example.com'
	} as MailAddress;

	test('connecting the same name from the new provider keeps the row, its id and its addresses', async () => {
		const repo = fakeRepo({ domains: [resendLinked()], addresses: [address] });
		const service = createDomainsService({ repo, getProvider: () => fakeProvider([smtpDomain]) });

		const [moved] = await service.connect(['example.com']);

		assert.equal(moved.id, 're_123');
		assert.equal(moved.provider_domain_id, 'example.com');
		assert.equal(moved.catchall_user_id, 'user-1');
		assert.equal((await service.listConnected()).length, 1);
		assert.deepEqual(
			(await service.listAllAddresses()).map((a) => a.domain_id),
			['re_123']
		);
	});

	test('a status read from the old provider does not land after the domain moved', async () => {
		const repo = fakeRepo({ domains: [resendLinked()] });
		const resend = fakeProvider([
			{ id: 're_123', name: 'example.com', status: 'pending', sendingEnabled: false, receivingEnabled: false }
		]);
		let moveMidway = true;
		const getDomain = resend.getDomain;
		resend.getDomain = async (id) => {
			const remote = await getDomain(id);
			if (moveMidway) {
				moveMidway = false;
				await repo.upsertDomain(smtpDomain);
			}
			return remote;
		};
		const service = createDomainsService({ repo, getProvider: () => resend });

		const result = await service.refreshDomain('re_123');

		assert.equal(result.provider_domain_id, 'example.com');
		assert.equal(result.status, 'verified');
		assert.equal(result.sending_enabled, true);
	});

	test('status checks after the move ask the new provider by its own id', async () => {
		const repo = fakeRepo({ domains: [resendLinked()] });
		const asked: string[] = [];
		const provider = fakeProvider([smtpDomain]);
		const getDomain = provider.getDomain;
		provider.getDomain = (id) => {
			asked.push(id);
			return getDomain(id);
		};
		const service = createDomainsService({ repo, getProvider: () => provider });

		await service.connect(['example.com']);
		await service.refreshDomain('re_123');
		await service.sync();

		assert.deepEqual(asked, ['example.com', 'example.com']);
		assert.equal((await service.getDomain('re_123'))?.status, 'verified');
	});
});

describe('connect', () => {
	test('fetches each id from the provider and stores it', async () => {
		const repo = fakeRepo();
		const provider = fakeProvider([
			{ id: 'domain-1', name: 'example.com', status: 'active', sendingEnabled: true, receivingEnabled: true }
		]);
		const service = createDomainsService({ repo, getProvider: () => provider });
		const [connected] = await service.connect(['domain-1']);
		assert.equal(connected.name, 'example.com');
	});
});
