<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { t } from '$lib/i18n';
	import StackHeader from '$lib/components/StackHeader.svelte';
	import AddressField from '$lib/components/AddressField.svelte';
	import Check from '$lib/components/Check.svelte';
	import { APP_NAME, MIN_PASSWORD_LENGTH } from '$lib/constants';
	import { providerName } from '$lib/provider-copy';
	import { ADMIN_SECTIONS, type AdminSection } from '$lib/admin-section';
	import { sendingBlock, type SendingBlock } from '$lib/domain-sending';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/stores';
	import { formatFullDate } from '$lib/utils/date';
	import { ADMIN_ACTIONS, AUDIT_RETENTION_DAYS, isAdminAction, type AdminAction, type AuditEntry } from '$lib/admin-audit';
	import type { EmailProviderKind } from '$lib/types';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const SENDING_BLOCK_COPY: Record<SendingBlock, string> = {
		not_started: 'admin.sendingNotStarted',
		pending: 'admin.sendingPending',
		failed: 'admin.sendingFailed',
		disabled: 'admin.sendingDisabled',
		missing: 'admin.sendingMissing'
	};

	// The load asks the provider again about every domain that can't send yet.
	const nowSendingNames = $derived(
		data.domains.filter((domain) => data.nowSending.includes(domain.id)).map((domain) => domain.name)
	);
	let checking = $state(false);

	const ACTION_LABELS: Record<AdminAction, string> = {
		'user.create': 'admin.auditFilterUserCreate',
		'user.delete': 'admin.auditFilterUserDelete',
		'user.password_reset': 'admin.auditFilterPasswordReset',
		'user.role': 'admin.auditFilterRole',
		'domain.connect': 'admin.auditFilterDomainConnect',
		'domain.disconnect': 'admin.auditFilterDomainDisconnect',
		'domain.relink': 'admin.auditFilterDomainRelink',
		'domain.catchall': 'admin.auditFilterCatchall'
	};

	const RESET_SENTENCES: Record<string, string> = {
		temporary: 'admin.auditPasswordTemporary',
		link: 'admin.auditPasswordLink',
		set: 'admin.auditPasswordSet'
	};

	/** The translation key for what happened; the detail picks between wordings. */
	function sentenceKey(entry: AuditEntry): string {
		const detail = entry.detail ?? {};
		switch (entry.action) {
			case 'user.create':
				return detail.isAdmin ? 'admin.auditUserCreateAdmin' : 'admin.auditUserCreate';
			case 'user.delete':
				return 'admin.auditUserDelete';
			case 'user.password_reset':
				return RESET_SENTENCES[String(detail.method)] ?? 'admin.auditPasswordSet';
			case 'user.role':
				return detail.isAdmin ? 'admin.auditRoleGranted' : 'admin.auditRoleRevoked';
			case 'domain.connect':
				return 'admin.auditDomainConnect';
			case 'domain.disconnect':
				return 'admin.auditDomainDisconnect';
			case 'domain.relink':
				return 'admin.auditDomainRelink';
			case 'domain.catchall':
				return detail.userId ? 'admin.auditCatchallSet' : 'admin.auditCatchallCleared';
		}
	}

	function describe(entry: AuditEntry): string {
		return t(sentenceKey(entry), {
			target: entry.targetLabel ?? entry.targetId ?? '?',
			user: String(entry.detail?.user ?? entry.detail?.userId ?? '?'),
			provider: entry.detail?.provider ? providerName(entry.detail.provider as EmailProviderKind) : ''
		});
	}

	function activityHref(action: string | null, pageNumber: number): string {
		const params = new URLSearchParams();
		if (action) params.set('action', action);
		if (pageNumber > 1) params.set('page', String(pageNumber));
		const query = params.toString();
		return query ? `/admin/activity?${query}` : '/admin/activity';
	}

	function filterActivity(event: Event) {
		const value = (event.currentTarget as HTMLSelectElement).value;
		goto(activityHref(isAdminAction(value) ? value : null, 1));
	}

	async function checkAgain() {
		checking = true;
		try {
			await invalidateAll();
		} finally {
			checking = false;
		}
	}

	const SECTION_LABELS: Record<AdminSection, string> = {
		domains: 'nav.domains',
		users: 'admin.users',
		unrouted: 'admin.unrouted',
		activity: 'admin.activity'
	};

	let localPart = $state('');
	let newUserDomainId = $state('');
	let name = $state('');
	let password = $state('');
	let makeAdmin = $state(false);

	$effect(() => {
		if (!newUserDomainId && data.domains[0]) {
			newUserDomainId = data.domains[0].id;
		}
	});
	let userError = $state('');
	let creatingUser = $state(false);

	let deleteError = $state('');
	let deletingUser = $state<string | null>(null);

	let roleError = $state('');
	let changingRole = $state<string | null>(null);

	let connecting = $state<string | null>(null);
	let domainError = $state('');

	const connectable = $derived(data.available.filter((domain) => !domain.connected));

	function addressesFor(domainId: string) {
		return data.addresses.filter((address) => address.domain_id === domainId);
	}

	function userLabel(userId: string | null) {
		if (!userId) return 'Nobody (unrouted mail is held)';
		const match = data.users.find((user) => user.id === userId);
		return match ? `${match.name} (${match.email})` : 'Unknown user';
	}

	async function createUser(event: SubmitEvent) {
		event.preventDefault();
		userError = '';
		creatingUser = true;

		try {
			const res = await fetch('/api/admin/users', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					name,
					localPart,
					domainId: newUserDomainId,
					password,
					isAdmin: makeAdmin
				})
			});
			const body = await res.json();
			if (!res.ok) {
				userError = body.error ?? 'Failed to create user';
				return;
			}
			window.location.reload();
		} catch {
			userError = t('common.networkError');
		} finally {
			creatingUser = false;
		}
	}

	/**
	 * The server refuses demoting the last admin, so that error surfaces here
	 * rather than being second-guessed in the UI.
	 */
	async function setRole(userId: string, isAdmin: boolean) {
		roleError = '';
		changingRole = userId;

		try {
			const res = await fetch(`/api/admin/users/${userId}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ isAdmin })
			});
			if (!res.ok) {
				const body = await res.json().catch(() => ({}));
				roleError = body.error ?? 'Could not change that role';
				return;
			}
			window.location.reload();
		} catch {
			roleError = t('common.networkError');
		} finally {
			changingRole = null;
		}
	}

	/**
	 * The server refuses self-deletion and the last remaining admin, so those
	 * errors surface here rather than being pre-empted in the UI.
	 */
	async function removeUser(userId: string, label: string) {
		if (
			!confirm(
				`Delete ${label}? Their addresses and stored mail go too, and any domain they catch mail for falls back to unrouted.`
			)
		) {
			return;
		}

		deleteError = '';
		deletingUser = userId;

		try {
			const res = await fetch(`/api/admin/users/${userId}`, { method: 'DELETE' });
			if (!res.ok) {
				const body = await res.json().catch(() => ({}));
				deleteError = body.error ?? 'Failed to delete user';
				return;
			}
			window.location.reload();
		} catch {
			deleteError = t('common.networkError');
		} finally {
			deletingUser = null;
		}
	}

	let resetFor = $state<string | null>(null);
	let resetMethod = $state<'temporary' | 'link'>('temporary');
	let resetTemporary = $state('');
	let resetBusy = $state(false);
	let resetError = $state('');
	let resetDone = $state<{ userId: string; message: string } | null>(null);

	function openReset(userId: string) {
		resetFor = resetFor === userId ? null : userId;
		resetMethod = 'temporary';
		resetTemporary = '';
		resetError = '';
		resetDone = null;
	}

	const RESET_ERRORS: Record<string, string> = {
		own_password: 'admin.resetErrorOwn',
		password_too_short: 'admin.resetErrorShort',
		not_found: 'admin.resetErrorNotFound',
		no_recovery: 'admin.resetErrorNoRecovery',
		cooldown: 'admin.resetErrorCooldown',
		no_provider: 'admin.resetErrorNoProvider',
		send_failed: 'admin.resetErrorSendFailed'
	};

	function resetErrorMessage(code: unknown): string {
		const key = typeof code === 'string' ? RESET_ERRORS[code] : undefined;
		return key ? t(key, { min: MIN_PASSWORD_LENGTH }) : t('admin.resetFailed');
	}

	/** The server refuses resetting yourself and a link without a verified recovery address. */
	async function resetPassword(event: SubmitEvent, userId: string) {
		event.preventDefault();
		resetError = '';
		resetBusy = true;
		// The choice can change while the request is out; report the one that was sent.
		const method = resetMethod;

		try {
			const res = await fetch(`/api/admin/users/${userId}/password-reset`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(
					method === 'temporary' ? { method: 'temporary', password: resetTemporary } : { method: 'link' }
				)
			});
			const body = await res.json().catch(() => ({}));
			// The admin may have opened another user's panel meanwhile; only this user's panel is ours to change.
			const panelStillOurs = resetFor === userId;
			if (!res.ok) {
				if (panelStillOurs) resetError = resetErrorMessage(body.code);
				return;
			}
			resetDone = {
				userId,
				message:
					method === 'temporary'
						? t('admin.resetDone')
						: t('admin.resetLinkSent', { email: body.sentTo ?? '' })
			};
			if (panelStillOurs) {
				resetFor = null;
				resetTemporary = '';
			}
		} catch {
			if (resetFor === userId) resetError = t('common.networkError');
		} finally {
			resetBusy = false;
		}
	}

	async function connect(domainId: string) {
		connecting = domainId;
		domainError = '';

		try {
			const res = await fetch('/api/domains', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ domainId })
			});
			const body = await res.json();
			if (!res.ok) {
				domainError = body.error ?? 'Could not connect that domain';
				return;
			}
			window.location.reload();
		} catch {
			domainError = t('common.networkError');
		} finally {
			connecting = null;
		}
	}

	async function updateDomain(domainId: string, patch: Record<string, unknown>) {
		domainError = '';
		const res = await fetch(`/api/domains/${domainId}`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(patch)
		});
		const body = await res.json();
		if (!res.ok) {
			domainError = body.error ?? 'Update failed';
			return;
		}
		window.location.reload();
	}

	async function disconnect(domainId: string, domainName: string) {
		if (!confirm(`Stop using ${domainName} in this dashboard? Mail already received is kept.`)) {
			return;
		}

		const res = await fetch(`/api/domains/${domainId}`, { method: 'DELETE' });
		if (res.ok) window.location.reload();
	}
</script>

<svelte:head>
	<title>Admin — {APP_NAME}</title>
</svelte:head>

<div class="admin-page">
	<StackHeader title={t('nav.admin')} back={false} />

	<nav class="admin-tabs" aria-label={t('admin.sectionsLabel')}>
		{#each ADMIN_SECTIONS as section (section)}
			<a
				href="/admin/{section}"
				class="admin-tab"
				class:active={data.section === section}
				aria-current={data.section === section ? 'page' : undefined}
			>
				{t(SECTION_LABELS[section])}
			</a>
		{/each}
	</nav>

	{#if data.loadError}
		<div class="surface-lg banner">
			<Icon name="error-warning-line" size={16} />
			<span>{data.loadError}</span>
		</div>
	{/if}

	{#if data.section === 'domains'}
	<section class="surface-lg admin-card">
		<h2><Icon name="global-line" size={18} /> {t('nav.domains')}</h2>
		<p class="card-hint">{t('admin.domainsHint')}</p>

		{#each nowSendingNames as name (name)}
			<div class="now-sending" role="status">
				<Icon name="checkbox-circle-line" size={16} />
				<span>{t('admin.canSendNow', { domain: name })}</span>
				<a href="/settings/connections" class="btn-ghost text-xs">{t('admin.addAddress')}</a>
			</div>
		{/each}

		<ul class="domain-list">
			{#each data.domains as domain (domain.id)}
				{@const block = sendingBlock(domain)}
				<li class="domain-item">
					<div class="domain-head">
						<div class="min-w-0">
							<p class="domain-name">{domain.name}</p>
							<p class="domain-sub">
								{addressesFor(domain.id).length} address{addressesFor(domain.id).length === 1
									? ''
									: 'es'}
								{#if domain.region}· {domain.region}{/if}
							</p>
						</div>
						<div class="chips">
							<span class="chip" class:chip-on={domain.sending_enabled}>send</span>
							<span class="chip" class:chip-on={domain.receiving_enabled}>receive</span>
							<span class="chip" class:chip-ok={domain.status === 'verified'}>{domain.status}</span>
						</div>
					</div>

					<div class="domain-controls">
						<label class="control">
							<span class="control-label">{t('admin.catchall')}</span>
							<select
								value={domain.catchall_user_id ?? ''}
								onchange={(event) =>
									updateDomain(domain.id, {
										catchallUserId: (event.currentTarget as HTMLSelectElement).value || null
									})}
							>
								<option value="">{t('admin.nobodyHold')}</option>
								{#each data.users as user (user.id)}
									<option value={user.id}>{user.name} — {user.email}</option>
								{/each}
							</select>
						</label>

						<div class="control-actions">
							<button
								type="button"
								class="btn-ghost text-xs"
								onclick={() => updateDomain(domain.id, { refresh: true })}
							>
								<Icon name="refresh-line" size={14} /> {t('admin.resync')}
							</button>
							<button
								type="button"
								class="btn-ghost text-xs"
								onclick={() => disconnect(domain.id, domain.name)}
							>
								Disconnect
							</button>
						</div>
					</div>

					{#if block}
						<div class="sending-block" role="status">
							<p>
								<Icon name="time-line" size={13} />
								{t(SENDING_BLOCK_COPY[block], {
									domain: domain.name,
									provider: providerName(data.providerKind)
								})}
							</p>
							<button type="button" class="btn-ghost text-xs" disabled={checking} onclick={checkAgain}>
								<Icon name="refresh-line" size={14} />
								{checking ? t('admin.checking') : t('admin.checkAgain')}
							</button>
						</div>
					{/if}
					{#if !domain.receiving_enabled}
						<p class="hint">
							<Icon name="information-line" size={13} />
							Inbound is off
							{data.providerKind === 'cloudflare'
								? '— point Email Routing’s catch-all at this Worker'
								: '— add the MX record'}
							to receive.
						</p>
					{/if}
					{#if domain.catchall_user_id}
						<p class="hint">
							<Icon name="user-received-line" size={13} />
							{t('admin.goesTo', { label: userLabel(domain.catchall_user_id) })}
						</p>
					{/if}
				</li>
			{/each}
		</ul>

		{#if connectable.length > 0}
			<div class="connect-block">
				<p class="connect-title">
					{t('admin.availableIn', {
						provider:
							providerName(data.providerKind)
					})}
				</p>
				<ul class="connect-list">
					{#each connectable as domain (domain.id)}
						<li class="connect-row">
							<div class="min-w-0">
								<p class="domain-name">{domain.name}</p>
								<p class="domain-sub">{domain.status}{#if domain.region} · {domain.region}{/if}</p>
							</div>
							<button
								type="button"
								class="btn-primary text-xs"
								disabled={connecting === domain.id}
								onclick={() => connect(domain.id)}
							>
								{connecting === domain.id ? 'Connecting…' : 'Connect'}
							</button>
						</li>
					{/each}
				</ul>
			</div>
		{/if}

		{#if domainError}<p class="error">{domainError}</p>{/if}
	</section>
	{/if}

	{#if data.section === 'users'}
	<div class="admin-grid">
		<section class="surface-lg admin-card">
			<h2><Icon name="user-add-line" size={18} /> New user</h2>
			<p class="card-hint">{t('admin.addressIsLogin')}</p>
			<form class="mt-4 space-y-3" onsubmit={createUser}>
				<input type="text" bind:value={name} required placeholder={t('admin.displayNamePlaceholder')} class="admin-input" />
				<AddressField
					bind:localPart
					bind:domainId={newUserDomainId}
					domains={data.domains}
					placeholder="name"
					label={t('settings.addressLabel')}
				/>
				<input
					type="text"
					bind:value={password}
					required
					minlength="8"
					placeholder={t('admin.tempPasswordPlaceholder')}
					class="admin-input"
				/>

				<div class="role-row">
					<Check
						label={t('admin.makeAdmin')}
						caption="Admin"
						checked={makeAdmin}
						onchange={(next) => (makeAdmin = next)}
					/>
					<span class="role-hint">{t('admin.roleHint')}</span>
				</div>

				{#if userError}<p class="error">{userError}</p>{/if}

				<button type="submit" disabled={creatingUser} class="btn-primary">
					{creatingUser ? 'Creating…' : 'Create'}
				</button>
			</form>
		</section>

		<section class="surface-lg admin-card">
			<h2>
				<Icon name="group-line" size={18} />
				{t(data.users.length === 1 ? 'admin.usersCount' : 'admin.usersCountPlural', {
					count: data.users.length
				})}
			</h2>
			<ul class="user-list">
				{#each data.users as user (user.id)}
					<li class="user-row">
						<div class="user-avatar">{(user.name[0] ?? '?').toUpperCase()}</div>
						<div class="min-w-0 flex-1">
							<p class="user-name">{user.name}</p>
							<p class="user-email">
								{data.addresses
									.filter((address) => address.user_id === user.id)
									.map((address) => address.address)
									.join(', ') || user.email}
							</p>
							{#if user.must_change_password}
								<p class="user-status">{t('admin.pendingAccountSetup')}</p>
							{/if}
						</div>
						{#if user.id === data.user?.id}
							{#if user.is_admin}
								<span class="admin-badge">{t('nav.admin')}</span>
							{/if}
						{:else}
							<Check
								label={user.is_admin
									? t('admin.removeAdminFrom', { name: user.name })
									: t('admin.makeNamedAdmin', { name: user.name })}
								caption="Admin"
								checked={user.is_admin}
								disabled={changingRole === user.id}
								onchange={(next) => setRole(user.id, next)}
							/>
						{/if}
						{#if user.id !== data.user?.id}
							<button
								type="button"
								class="user-action"
								class:open={resetFor === user.id}
								title={t('admin.resetPasswordFor', { name: user.name })}
								aria-label={t('admin.resetPasswordFor', { name: user.name })}
								aria-expanded={resetFor === user.id}
								onclick={() => openReset(user.id)}
							>
								<Icon name="lock-password-line" size={16} />
							</button>
							<button
								type="button"
								class="user-action danger"
								title={t('admin.deleteNamed', { name: user.name })}
								aria-label={t('admin.deleteNamed', { name: user.name })}
								disabled={deletingUser === user.id}
								onclick={() => removeUser(user.id, user.name)}
							>
								<Icon name="delete-bin-line" size={16} />
							</button>
						{/if}
						{#if resetFor === user.id}
							<form class="reset-panel" onsubmit={(event) => resetPassword(event, user.id)}>
								{#if data.recoverable.includes(user.id)}
									<div class="reset-methods" role="radiogroup" aria-label={t('admin.resetPasswordFor', { name: user.name })}>
										<button
											type="button"
											role="radio"
											aria-checked={resetMethod === 'temporary'}
											class="reset-method"
											class:active={resetMethod === 'temporary'}
											onclick={() => (resetMethod = 'temporary')}
										>
											{t('admin.resetTemporary')}
										</button>
										<button
											type="button"
											role="radio"
											aria-checked={resetMethod === 'link'}
											class="reset-method"
											class:active={resetMethod === 'link'}
											onclick={() => (resetMethod = 'link')}
										>
											{t('admin.resetLink')}
										</button>
									</div>
								{/if}

								{#if resetMethod === 'temporary'}
									<input
										type="text"
										bind:value={resetTemporary}
										required
										minlength={MIN_PASSWORD_LENGTH}
										autocomplete="off"
										placeholder={t('admin.tempPasswordPlaceholder')}
										aria-label={t('admin.tempPasswordPlaceholder')}
										class="admin-input"
									/>
									<p class="reset-hint">{t('admin.resetTemporaryHint')}</p>
								{:else}
									<p class="reset-hint">{t('admin.resetLinkHint')}</p>
								{/if}

								{#if resetError}<p class="error">{resetError}</p>{/if}

								<div class="reset-actions">
									<button type="button" class="btn-ghost text-xs" onclick={() => (resetFor = null)}>
										{t('common.cancel')}
									</button>
									<button type="submit" class="btn-primary text-xs" disabled={resetBusy}>
										{resetMethod === 'temporary' ? t('admin.resetSubmit') : t('admin.resetSendLink')}
									</button>
								</div>
							</form>
						{/if}
						{#if resetDone?.userId === user.id}
							<p class="reset-done" role="status">{resetDone.message}</p>
						{/if}
					</li>
				{/each}
			</ul>
			{#if roleError}<p class="error">{roleError}</p>{/if}
			{#if deleteError}<p class="error">{deleteError}</p>{/if}
		</section>
	</div>
	{/if}

	{#if data.section === 'activity'}
		<section class="surface-lg admin-card">
			<h2><Icon name="history-line" size={18} /> {t('admin.activity')}</h2>
			<p class="card-hint">{t('admin.activityHint', { days: AUDIT_RETENTION_DAYS })}</p>

			<label class="activity-filter">
				<span>{t('admin.auditFilterLabel')}</span>
				<select value={data.activity.action ?? ''} onchange={filterActivity}>
					<option value="">{t('admin.auditFilterAll')}</option>
					{#each ADMIN_ACTIONS as action (action)}
						<option value={action}>{t(ACTION_LABELS[action])}</option>
					{/each}
				</select>
			</label>

			{#if data.activity.entries.length === 0}
				<p class="empty">{t('admin.activityEmpty')}</p>
			{/if}
			<ul class="user-list">
				{#each data.activity.entries as entry (entry.id)}
					<li class="user-row">
						<div class="min-w-0 flex-1">
							<p class="user-name">{describe(entry)}</p>
							<p class="user-email">
								{entry.actorEmail} ·
								<time datetime={entry.createdAt}>
									{formatFullDate(entry.createdAt, $page.data.locale, $page.data.timeZone ?? undefined)}
								</time>
							</p>
						</div>
					</li>
				{/each}
			</ul>

			{#if data.activity.page > 1 || data.activity.hasMore}
				<nav class="activity-pages" aria-label={t('admin.activityPages')}>
					{#if data.activity.page > 1}
						<a class="btn-ghost text-xs" href={activityHref(data.activity.action, data.activity.page - 1)}>
							<Icon name="arrow-left-s-line" size={14} />
							{t('admin.activityNewer')}
						</a>
					{/if}
					{#if data.activity.hasMore}
						<a class="btn-ghost text-xs" href={activityHref(data.activity.action, data.activity.page + 1)}>
							{t('admin.activityOlder')}
							<Icon name="arrow-right-s-line" size={14} />
						</a>
					{/if}
				</nav>
			{/if}
		</section>
	{/if}

	{#if data.section === 'unrouted'}
		<section class="surface-lg admin-card">
			<h2><Icon name="question-mark" size={18} /> {t('admin.unrouted')}</h2>
			<p class="card-hint">{t('admin.unroutedHint')}</p>
			{#if data.unrouted.length === 0}
				<p class="empty">{t('admin.unroutedEmpty')}</p>
			{/if}
			<ul class="user-list">
				{#each data.unrouted as item (item.id)}
					<li class="user-row">
						<div class="min-w-0 flex-1">
							<p class="user-name">{item.subject || '(no subject)'}</p>
							<p class="user-email">{item.from_addr} → {item.to_addr}</p>
						</div>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>

<style>
	.admin-page :global(.stack-header) {
		margin-bottom: 0;
	}

	.admin-tabs {
		display: flex;
		gap: 0.25rem;
		margin-top: 1rem;
		overflow-x: auto;
	}

	.admin-tab {
		flex-shrink: 0;
		padding: 0.4375rem 0.875rem;
		border-radius: 9999px;
		font-size: 0.8125rem;
		font-weight: 500;
		color: var(--color-muted);
		transition: color 0.15s, background 0.15s;
	}

	.admin-tab:hover {
		color: var(--color-text-secondary);
		background: var(--color-surface-muted);
	}

	.admin-tab.active {
		color: var(--color-text);
		background: var(--color-surface-muted);
	}

	.admin-tab:focus-visible {
		outline: none;
		box-shadow: 0 0 0 3px var(--color-focus-halo);
	}

	@media (max-width: 900px) {
		.admin-tabs {
			flex-direction: column;
			overflow-x: visible;
		}

		.admin-tab {
			display: flex;
			align-items: center;
			min-height: var(--touch-target);
			border-radius: calc(0.625rem * var(--radius-scale, 1));
		}
	}

	.empty {
		margin-top: 1rem;
		font-size: 0.8125rem;
		color: var(--color-muted);
	}

	.banner {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-top: 1rem;
		padding: 0.875rem 1.125rem;
		font-size: 0.8125rem;
		color: var(--color-text-secondary);
		box-shadow: 0 0 0 1px var(--tone-notice-line), var(--shadow-sm);
	}

	.admin-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 1.25rem;
		margin-top: 1.25rem;
	}

	@media (min-width: 900px) {
		.admin-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	.admin-card {
		margin-top: 1.25rem;
		padding: 1.5rem;
	}

	.admin-grid .admin-card {
		margin-top: 0;
	}

	.admin-card h2 {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.9375rem;
		font-weight: 600;
	}

	.card-hint {
		margin-top: 0.375rem;
		font-size: 0.8125rem;
		line-height: 1.5;
		color: var(--color-muted);
	}

	.domain-list {
		margin-top: 1rem;
	}

	.domain-item {
		padding: 1rem 0;
	}

	.domain-item + .domain-item {
		box-shadow: inset 0 1px 0 var(--color-line);
	}

	.domain-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.domain-name {
		font-size: 0.9375rem;
		font-weight: 500;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.domain-sub {
		margin-top: 0.125rem;
		font-size: 0.75rem;
		color: var(--color-muted);
	}

	.chips {
		display: flex;
		gap: 0.3rem;
		flex-shrink: 0;
	}

	.chip {
		padding: 0.0625rem 0.4375rem;
		border-radius: 9999px;
		font-size: 0.6875rem;
		color: var(--color-muted);
		background: var(--color-surface-muted);
	}

	.chip-on {
		color: var(--color-text-secondary);
	}

	.chip-ok {
		color: var(--tone-good-fg);
		background: var(--tone-good-bg);
	}

	.domain-controls {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-top: 0.875rem;
	}

	.control {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
		flex: 1;
	}

	.control-label {
		font-size: 0.6875rem;
		color: var(--color-muted);
	}

	.control select {
		max-width: 100%;
		padding: 0.4375rem 0.625rem;
		border-radius: calc(0.5rem * var(--radius-scale, 1));
		font-size: 0.8125rem;
		color: var(--color-text-secondary);
		background: var(--color-surface-muted);
		outline: none;
		cursor: pointer;
	}

	.control-actions {
		display: flex;
		gap: 0.25rem;
	}

	.hint {
		display: flex;
		align-items: flex-start;
		gap: 0.375rem;
		margin-top: 0.5rem;
		font-size: 0.75rem;
		line-height: 1.5;
		color: var(--color-muted);
	}

	.activity-filter {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem 0.75rem;
		margin-top: 1rem;
		font-size: 0.8125rem;
		color: var(--color-text-secondary);
	}

	.activity-filter select {
		width: auto;
		min-width: 12rem;
		max-width: 100%;
	}

	.activity-pages {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		margin-top: 1rem;
	}

	.activity-pages a:last-child {
		margin-left: auto;
	}

	.sending-block {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 0.5rem 0.75rem;
		margin-top: 0.75rem;
		padding: 0.625rem 0.75rem;
		border-radius: calc(0.625rem * var(--radius-scale, 1));
		font-size: 0.8125rem;
		line-height: 1.5;
		color: var(--color-text-secondary);
		background: var(--color-surface-muted);
	}

	.sending-block p {
		display: flex;
		align-items: flex-start;
		gap: 0.375rem;
		flex: 1;
		min-width: 12rem;
	}

	.now-sending {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 1rem;
		padding: 0.625rem 0.75rem;
		border-radius: calc(0.625rem * var(--radius-scale, 1));
		font-size: 0.8125rem;
		color: var(--tone-good-fg);
		background: var(--tone-good-bg);
	}

	.now-sending span {
		flex: 1;
	}

	.connect-block {
		margin-top: 1.25rem;
		padding-top: 1rem;
		box-shadow: inset 0 1px 0 var(--color-line);
	}

	.connect-title {
		font-size: 0.75rem;
		font-weight: 500;
		color: var(--color-muted);
	}

	.connect-list {
		margin-top: 0.625rem;
	}

	.connect-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.5rem 0;
	}

	.admin-input {
		width: 100%;
		padding: 0.625rem 0.875rem;
		border-radius: calc(0.625rem * var(--radius-scale, 1));
		font-size: 0.875rem;
		background: var(--color-surface-muted);
		box-shadow: inset 0 0 0 1px var(--color-line);
		outline: none;
	}

	.admin-input:focus {
		box-shadow: inset 0 0 0 1px var(--color-focus-line), 0 0 0 3px var(--color-focus-halo);
	}

	.user-list {
		margin-top: 1rem;
	}

	.user-row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.75rem 0;
	}

	.user-row + .user-row {
		box-shadow: inset 0 1px 0 var(--color-line);
	}

	.user-avatar {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 2.25rem;
		height: 2.25rem;
		border-radius: 9999px;
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--color-text-secondary);
		background: var(--color-surface-muted);
	}

	.user-name {
		font-size: 0.875rem;
		font-weight: 500;
	}

	.user-status {
		margin-top: 0.1875rem;
		font-size: 0.6875rem;
		color: var(--color-muted);
	}

	.user-email {
		font-size: 0.8125rem;
		color: var(--color-muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.admin-badge {
		padding: 0.125rem 0.5rem;
		border-radius: 9999px;
		font-size: 0.6875rem;
		font-weight: 500;
		color: var(--color-text);
		background: var(--color-surface-muted);
	}

	.role-row {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		flex-wrap: wrap;
	}

	.role-hint {
		font-size: 0.75rem;
		color: var(--color-muted);
	}

	.user-action {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
		width: 2rem;
		height: 2rem;
		padding: 0;
		border: none;
		border-radius: calc(0.5rem * var(--radius-scale, 1));
		color: var(--color-muted);
		background: transparent;
		cursor: pointer;
		transition: color 0.15s, background 0.15s;
	}

	.user-action:hover:not(:disabled) {
		color: var(--color-text);
		background: var(--color-surface-muted);
	}

	.user-action.danger:hover:not(:disabled) {
		color: var(--color-danger);
		background: var(--color-surface-muted);
	}

	.user-action:focus-visible {
		outline: none;
		box-shadow: 0 0 0 3px var(--color-focus-halo);
	}

	.user-action.open {
		color: var(--color-text);
		background: var(--color-surface-muted);
	}

	.user-row {
		flex-wrap: wrap;
	}

	.reset-panel,
	.reset-done {
		flex-basis: 100%;
		padding-left: 3rem;
	}

	.reset-panel {
		display: flex;
		flex-direction: column;
		gap: 0.625rem;
	}

	.reset-methods {
		display: flex;
		gap: 0.25rem;
	}

	.reset-method {
		padding: 0.375rem 0.75rem;
		border: none;
		border-radius: 9999px;
		font-size: 0.75rem;
		font-weight: 500;
		color: var(--color-muted);
		background: transparent;
		cursor: pointer;
	}

	.reset-method.active {
		color: var(--color-text);
		background: var(--color-surface-muted);
	}

	.reset-method:focus-visible {
		outline: none;
		box-shadow: 0 0 0 3px var(--color-focus-halo);
	}

	.reset-hint,
	.reset-done {
		font-size: 0.75rem;
		line-height: 1.5;
		color: var(--color-muted);
	}

	.reset-actions {
		display: flex;
		justify-content: flex-end;
		gap: 0.375rem;
	}

	@media (max-width: 900px) {
		.reset-panel,
		.reset-done {
			padding-left: 0;
		}
	}

	.user-action:disabled {
		opacity: 0.4;
		cursor: default;
	}

	@media (max-width: 900px) {
		.user-action {
			width: var(--touch-target);
			height: var(--touch-target);
		}
	}

	.error {
		margin-top: 0.5rem;
		font-size: 0.8125rem;
		color: var(--color-danger);
	}

	@media (max-width: 900px) {
		.admin-card {
			padding: 1.25rem 1rem;
			box-shadow: none;
		}
	}
</style>
