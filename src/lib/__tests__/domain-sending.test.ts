import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendingBlock } from '../domain-sending';

test('a domain that can send has nothing blocking it', () => {
	assert.equal(sendingBlock({ status: 'verified', sending_enabled: true }), null);
});

test('each provider status says what is in the way', () => {
	const block = (status: string) => sendingBlock({ status, sending_enabled: false });
	assert.equal(block('not_started'), 'not_started');
	assert.equal(block('pending'), 'pending');
	assert.equal(block('failed'), 'failed');
	assert.equal(block('temporary_failure'), 'failed');
	assert.equal(block('verified'), 'disabled');
	assert.equal(block('missing'), 'missing');
	assert.equal(block('something_new'), 'pending');
});
