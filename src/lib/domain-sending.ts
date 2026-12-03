import type { Domain } from '$lib/types';

/** Why a connected domain can't send yet (#299). */
export type SendingBlock = 'not_started' | 'pending' | 'failed' | 'disabled' | 'missing';

/**
 * Read from the provider's verification status. Only Resend reports anything
 * but `verified`; Cloudflare and SMTP domains always send. An unknown status is
 * treated as still verifying, the state that resolves on its own.
 */
export function sendingBlock(domain: Pick<Domain, 'status' | 'sending_enabled'>): SendingBlock | null {
	if (domain.sending_enabled) return null;
	switch (domain.status) {
		case 'verified':
			return 'disabled';
		case 'not_started':
			return 'not_started';
		case 'missing':
			return 'missing';
		case 'failed':
		case 'temporary_failure':
			return 'failed';
		default:
			return 'pending';
	}
}
