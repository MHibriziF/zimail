import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { startFakeInstance, type CliResult } from './fake-instance';

/**
 * What every command prints, exits with and asks the server, recorded from the
 * CLI before its dispatch was split up. Regenerate only for an intended change:
 * UPDATE_CLI_GOLDEN=1 bun test cli/__tests__/main.test.ts
 */
const GOLDEN = fileURLToPath(new URL('./main.golden.json', import.meta.url));

type Case = { name: string; args: string[]; token?: string };

const CASES: Case[] = [
	{ name: 'no arguments shows help', args: [] },
	{ name: '--help', args: ['--help'] },
	{ name: '-h', args: ['-h'] },
	{ name: 'help command', args: ['help'] },
	{ name: 'unknown command', args: ['nope'] },
	{ name: 'server error', args: ['whoami'], token: 'bad' },
	{ name: 'whoami', args: ['whoami'] },
	{ name: 'whoami --json', args: ['whoami', '--json'] },
	{ name: 'inbox', args: ['inbox'] },
	{ name: 'list alias with filters', args: ['list', '--page', '2', '--unread', '--domain', 'd1'] },
	{ name: 'inbox inline flag value', args: ['inbox', '--page=3'] },
	{ name: 'inbox --json', args: ['inbox', '--json'] },
	{ name: 'search without query', args: ['search'] },
	{ name: 'search with view', args: ['search', 'lunch', '--view', 'sent'] },
	{ name: 'search -q alias', args: ['search', '-q', 'lunch'] },
	{ name: 'search after --', args: ['search', '--', '--literal'] },
	{ name: 'search bad view', args: ['search', 'lunch', '--view', 'spam'] },
	{ name: 'read without id', args: ['read'] },
	{ name: 'read', args: ['read', 't1'] },
	{ name: 'thread alias --json', args: ['thread', 't1', '--json'] },
	{ name: 'send without fields', args: ['send'] },
	{ name: 'send', args: ['send', '-t', 'ben@example.com', '-s', 'Hi', '-b', 'Hello', '--cc', 'cy@example.com', '--from', 'a1'] },
	{ name: 'send --json', args: ['send', '--to', 'ben@example.com', '--subject', 'Hi', '--body', 'Hello', '--json'] },
	{ name: 'reply without body', args: ['reply', 'e1'] },
	{ name: 'reply', args: ['reply', 'e1', '--body', 'Sounds good'] },
	{ name: 'attachments without id', args: ['attachments'] },
	{ name: 'attachments', args: ['attachments', 't1'] },
	{ name: 'attachments none', args: ['attachments', 'empty'] },
	{ name: 'attachments --json', args: ['attachments', 't1', '--json'] },
	{ name: 'download without ids', args: ['download', 'e1'] },
	{ name: 'export without a directory', args: ['export'] },
	{ name: 'users without subcommand', args: ['users'] },
	{ name: 'users list', args: ['users', 'list'] },
	{ name: 'users list --json', args: ['users', 'list', '--json'] },
	{ name: 'users create missing fields', args: ['users', 'create', '--name', 'Cy'] },
	{ name: 'users create', args: ['users', 'create', '--name', 'Cy', '--local', 'cy', '--domain', 'd1', '--password', 'pw12345678'] },
	{ name: 'users delete without id', args: ['users', 'delete'] },
	{ name: 'users delete', args: ['users', 'delete', 'u2'] },
	{ name: 'users passwd by email', args: ['users', 'passwd', 'BEN@example.com', '--password', 'pw12345678'] },
	{ name: 'users password by id', args: ['users', 'password', 'u2', '--password', 'pw12345678'] },
	{ name: 'users passwd unknown email', args: ['users', 'passwd', 'zed@example.com', '--password', 'pw12345678'] },
	{ name: 'users passwd without password', args: ['users', 'passwd', 'u2'] },
	{ name: 'domains list', args: ['domains', 'list'] },
	{ name: 'domains list --json', args: ['domains', 'list', '--json'] },
	{ name: 'domains connect', args: ['domains', 'connect', 'd2'] },
	{ name: 'domains connect without id', args: ['domains', 'connect'] },
	{ name: 'domains disconnect', args: ['domains', 'disconnect', 'd1'] },
	{ name: 'domains disconnect without id', args: ['domains', 'disconnect'] },
	{ name: 'domains unknown', args: ['domains', 'rename'] },
	{ name: 'addresses list', args: ['addresses', 'list'] },
	{ name: 'addresses list --all', args: ['addresses', 'list', '--all'] },
	{ name: 'addresses create', args: ['addresses', 'create', '--local', 'new', '--domain', 'd1', '--user', 'u2'] },
	{ name: 'addresses create --json', args: ['addresses', 'create', '--local', 'new', '--domain', 'd1', '--json'] },
	{ name: 'addresses create missing', args: ['addresses', 'create', '--local', 'new'] },
	{ name: 'addresses unknown', args: ['addresses', 'delete'] },
	{ name: 'unrouted', args: ['unrouted'] },
	{ name: 'unrouted --limit --json', args: ['unrouted', '--limit', '5', '--json'] },
	{ name: 'login without url', args: ['login', '--token', 'good'] }
];

describe('quickinbox CLI', () => {
	let instance: Awaited<ReturnType<typeof startFakeInstance>>;
	let scratch: string;
	const actual: Record<string, CliResult> = {};
	const golden: Record<string, CliResult> = existsSync(GOLDEN) ? JSON.parse(readFileSync(GOLDEN, 'utf8')) : {};
	const updating = process.env.UPDATE_CLI_GOLDEN === '1';

	before(async () => {
		instance = await startFakeInstance();
		scratch = mkdtempSync(join(tmpdir(), 'quickinbox-cli-'));
	});

	after(async () => {
		await instance.close();
		rmSync(scratch, { recursive: true, force: true });
		if (updating) writeFileSync(GOLDEN, `${JSON.stringify(actual, null, '\t')}\n`);
	});

	for (const { name, args, token } of CASES) {
		test(name, async () => {
			const result = await instance.run(args, { token });
			actual[name] = result;
			if (!updating) assert.deepEqual(result, golden[name]);
		});
	}

	test('the installed entry point prints and exits like main()', async () => {
		for (const name of ['whoami', 'unknown command', 'server error']) {
			const { args, token } = CASES.find((entry) => entry.name === name)!;
			assert.deepEqual(await instance.spawnCli(args, { token }), golden[name]);
		}
	});

	test('download writes the attachment', async () => {
		const out = join(scratch, 'menu.pdf');
		const result = await instance.run(['download', 'e1', 'att1', '--out', out]);
		assert.equal(result.code, 0);
		assert.equal(result.stdout.trim(), out);
		assert.equal(readFileSync(out, 'utf8'), 'PDFDATA');
	});

	test('export writes MBOX files and lists them', async () => {
		const out = join(scratch, 'export');
		const result = await instance.run(['export', out]);
		assert.equal(result.code, 0);
		assert.equal(result.stdout, 'Inbox.mbox  1\nLabels/Food.mbox  1\nExported 1 message to ' + out + '\n');
		assert.ok(readFileSync(join(out, 'Inbox.mbox'), 'utf8').includes('filename="menu.pdf"'));

		const again = await instance.run(['export', join(scratch, 'export-json'), '--json']);
		assert.deepEqual(JSON.parse(again.stdout).files, { 'Inbox.mbox': 1, 'Labels/Food.mbox': 1 });
	});

	test('login saves the config and logout removes it', async () => {
		const config = join(scratch, 'config.json');
		const env = { QUICKINBOX_CONFIG: config, QUICKINBOX_URL: '', QUICKINBOX_TOKEN: '' };
		const login = await instance.run(['login', '--url', instance.url, '--token', 'good'], { env });
		assert.equal(login.code, 0);
		assert.equal(login.stdout.trim(), `Logged in as ana@example.com (${config})`);
		assert.deepEqual(JSON.parse(readFileSync(config, 'utf8')), { url: instance.url, token: 'good' });

		const whoami = await instance.run(['whoami'], { env });
		assert.equal(whoami.stdout.trim(), 'Ana <ana@example.com>  admin');

		const logout = await instance.run(['logout'], { env });
		assert.equal(logout.stdout.trim(), 'Logged out.');
		assert.equal(existsSync(config), false);
	});
});
