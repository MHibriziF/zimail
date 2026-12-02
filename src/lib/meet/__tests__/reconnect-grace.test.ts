import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DisconnectReason } from 'livekit-client';
import { mayReconnect, ReconnectGrace } from '../reconnect-grace';

function fakeTimers() {
	const scheduled = new Map<number, () => void>();
	let next = 0;
	return {
		scheduled,
		timers: {
			set: (callback: () => void) => {
				scheduled.set(++next, callback);
				return next;
			},
			clear: (handle: unknown) => {
				scheduled.delete(handle as number);
			}
		},
		fireAll() {
			const callbacks = [...scheduled.values()];
			scheduled.clear();
			for (const callback of callbacks) callback();
		}
	};
}

describe('mayReconnect', () => {
	test('network failures may come back', () => {
		for (const reason of [
			DisconnectReason.SIGNAL_CLOSE,
			DisconnectReason.CONNECTION_TIMEOUT,
			DisconnectReason.MEDIA_FAILURE,
			DisconnectReason.STATE_MISMATCH,
			DisconnectReason.DUPLICATE_IDENTITY,
			DisconnectReason.MIGRATION,
			undefined
		]) {
			assert.equal(mayReconnect(reason), true, String(reason));
		}
	});

	test('leaving, being removed or the call ending is final', () => {
		for (const reason of [
			DisconnectReason.CLIENT_INITIATED,
			DisconnectReason.PARTICIPANT_REMOVED,
			DisconnectReason.ROOM_DELETED,
			DisconnectReason.ROOM_CLOSED
		]) {
			assert.equal(mayReconnect(reason), false, String(reason));
		}
	});
});

describe('ReconnectGrace', () => {
	test('someone who never comes back is gone once the wait ends', () => {
		const fake = fakeTimers();
		const grace = new ReconnectGrace(1000, fake.timers);
		let gone = 0;
		grace.hold('ana', () => gone++);
		assert.equal(grace.isHeld('ana'), true);
		fake.fireAll();
		assert.equal(gone, 1);
		assert.equal(grace.isHeld('ana'), false);
	});

	test('coming back in time cancels the departure', () => {
		const fake = fakeTimers();
		const grace = new ReconnectGrace(1000, fake.timers);
		let gone = 0;
		grace.hold('ana', () => gone++);
		assert.equal(grace.resume('ana'), true);
		fake.fireAll();
		assert.equal(gone, 0);
	});

	test('someone who was never held is a fresh join', () => {
		const grace = new ReconnectGrace(1000, fakeTimers().timers);
		assert.equal(grace.resume('ana'), false);
	});

	test('dropping again restarts the wait rather than stacking it', () => {
		const fake = fakeTimers();
		const grace = new ReconnectGrace(1000, fake.timers);
		let gone = 0;
		grace.hold('ana', () => gone++);
		grace.hold('ana', () => gone++);
		assert.equal(fake.scheduled.size, 1);
		fake.fireAll();
		assert.equal(gone, 1);
	});

	test('clear drops every wait without calling it', () => {
		const fake = fakeTimers();
		const grace = new ReconnectGrace(1000, fake.timers);
		let gone = 0;
		grace.hold('ana', () => gone++);
		grace.hold('ben', () => gone++);
		grace.clear();
		fake.fireAll();
		assert.equal(gone, 0);
		assert.equal(grace.isHeld('ana'), false);
	});
});
