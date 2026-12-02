import { DisconnectReason } from 'livekit-client';

/**
 * How long a dropped participant's tile waits for them to rejoin before they
 * count as gone: as long as LiveKit's default reconnect policy keeps retrying
 * (about 44 s), so a client still trying never looks like it left.
 */
export const RECONNECT_GRACE_MS = 45_000;

/** Reasons someone is gone on purpose: they left, were removed, or the call ended. */
const DELIBERATE_REASONS: ReadonlySet<DisconnectReason> = new Set([
	DisconnectReason.CLIENT_INITIATED,
	DisconnectReason.PARTICIPANT_REMOVED,
	DisconnectReason.ROOM_DELETED,
	DisconnectReason.ROOM_CLOSED,
	DisconnectReason.USER_REJECTED,
	DisconnectReason.USER_UNAVAILABLE,
	DisconnectReason.JOIN_FAILURE
]);

/**
 * Whether a departure looks like a network drop the participant may come back
 * from. No reason counts too: LiveKit gives none when this browser's own
 * connection restarts and it unwinds everyone else.
 */
export function mayReconnect(reason: DisconnectReason | undefined): boolean {
	return reason === undefined || !DELIBERATE_REASONS.has(reason);
}

type Timers = {
	set: (callback: () => void, ms: number) => unknown;
	clear: (handle: unknown) => void;
};

const browserTimers: Timers = {
	set: (callback, ms) => setTimeout(callback, ms),
	clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>)
};

/** Participants who dropped and are being given a moment to come back, by identity. */
export class ReconnectGrace {
	private readonly pending = new Map<string, unknown>();

	constructor(
		private readonly ms = RECONNECT_GRACE_MS,
		private readonly timers: Timers = browserTimers
	) {}

	/** Starts waiting for `identity`; `onGone` runs if they don't come back in time. */
	hold(identity: string, onGone: () => void) {
		this.cancel(identity);
		const handle = this.timers.set(() => {
			this.pending.delete(identity);
			onGone();
		}, this.ms);
		this.pending.set(identity, handle);
	}

	/** True when `identity` came back while held, which ends the wait. */
	resume(identity: string): boolean {
		return this.cancel(identity);
	}

	isHeld(identity: string): boolean {
		return this.pending.has(identity);
	}

	clear() {
		for (const handle of this.pending.values()) this.timers.clear(handle);
		this.pending.clear();
	}

	private cancel(identity: string): boolean {
		const handle = this.pending.get(identity);
		if (handle === undefined) return false;
		this.timers.clear(handle);
		this.pending.delete(identity);
		return true;
	}
}
