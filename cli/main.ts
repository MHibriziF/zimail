import { writeFile } from 'node:fs/promises';
import { stdin as processStdin } from 'node:process';
import {
	QuickInboxClient,
	QuickInboxError,
	safeDownloadName,
	type MailboxView,
	type ThreadSummary
} from './client.ts';
import { clearConfig, envFlag, loadConfig, saveConfig } from './config.ts';
import { exportMailbox } from './export.ts';

const HELP = `quickinbox — operate a Quickinbox instance from the terminal

Usage:
  quickinbox login --url <https://mail.example.com> --token <qi_live_…>
  quickinbox logout
  quickinbox whoami

Mail:
  quickinbox inbox [--page N] [--unread] [--domain ID]
  quickinbox search <query> [--view inbox|sent|drafts|starred|trash]
  quickinbox read <thread-or-message-id>
  quickinbox send --to <addr> --subject <text> [--body <text>] [--from <address-id>]
  quickinbox reply <id> [--body <text>]
  quickinbox attachments <id>
  quickinbox download <email-id> <attachment-id> [--out file]
  quickinbox export <dir>        every folder and label as MBOX files, for other mail apps

Admin:
  quickinbox users list
  quickinbox users create --name <name> --local <part> --domain <id> --password <pw>
  quickinbox users delete <id>
  quickinbox users passwd <id-or-email> --password <pw>
  quickinbox domains list
  quickinbox domains connect <id>
  quickinbox domains disconnect <id>
  quickinbox addresses list [--all]
  quickinbox addresses create --local <part> --domain <id> [--user <id>]
  quickinbox unrouted

MCP:
  quickinbox mcp

Auth is a Settings → API keys bearer token. QUICKINBOX_URL and QUICKINBOX_TOKEN
override the saved config (QUICKMAIL_URL / QUICKMAIL_TOKEN still work).
The quickmail command is an alias for quickinbox. Use --json on mail/admin
commands for raw output.
`;

type Flags = Record<string, string | boolean>;

/** Where a message body comes from when there is no --body: piped input, unless it is a terminal. */
type Input = AsyncIterable<Uint8Array | string> & { isTTY?: boolean };

/** What a command gets: the words after its name, the flags, whether to print raw JSON, and stdin. */
type Context = { sub: string | undefined; rest: string[]; flags: Flags; json: boolean; stdin: Input };
type Command = (context: Context) => Promise<number>;

function parseArgv(argv: string[]): { command: string[]; flags: Flags } {
	const command: string[] = [];
	const flags: Flags = {};

	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === '--') {
			command.push(...argv.slice(i + 1));
			break;
		}
		const flag = readFlag(arg, argv[i + 1]);
		if (!flag) {
			command.push(arg);
			continue;
		}
		flags[flag.key] = flag.value;
		if (flag.takesNext) i += 1;
	}

	return { command, flags };
}

/** `--key=value`, `--key value`, `-k value`, or a bare switch; `null` when `arg` is not a flag. */
function readFlag(arg: string, next: string | undefined): { key: string; value: string | boolean; takesNext: boolean } | null {
	let name: string;
	if (arg.startsWith('--')) {
		const [rawKey, inline] = arg.slice(2).split('=', 2);
		if (inline !== undefined) return { key: alias(rawKey), value: inline, takesNext: false };
		name = rawKey;
	} else if (arg.startsWith('-') && arg.length === 2) {
		name = arg.slice(1);
	} else {
		return null;
	}
	const takesNext = next !== undefined && next !== '' && !next.startsWith('-');
	return { key: alias(name), value: takesNext ? next : true, takesNext };
}

function alias(key: string): string {
	switch (key) {
		case 't':
			return 'to';
		case 's':
			return 'subject';
		case 'b':
			return 'body';
		case 'q':
			return 'query';
		case 'h':
			return 'help';
		case 'u':
			return 'url';
		default:
			return key;
	}
}

function flagString(flags: Flags, key: string): string | undefined {
	const value = flags[key];
	return typeof value === 'string' ? value : undefined;
}

function flagBool(flags: Flags, key: string): boolean {
	return flags[key] === true || flags[key] === '1' || flags[key] === 'true';
}

async function readBody(flags: Flags, stdin: Input): Promise<string> {
	const inline = flagString(flags, 'body');
	if (inline) return inline;
	if (!stdin.isTTY) {
		const chunks: Buffer[] = [];
		for await (const chunk of stdin) chunks.push(Buffer.from(chunk));
		return Buffer.concat(chunks).toString('utf8').trim();
	}
	return '';
}

function printJson(value: unknown): void {
	console.log(JSON.stringify(value, null, 2));
}

/** Prints `value` as JSON with `--json`, or hands it to `print` for people. */
function output<T>(json: boolean, value: T, print: (value: T) => void): number {
	if (json) printJson(value);
	else print(value);
	return 0;
}

function printThreads(page: { threads: ThreadSummary[]; total: number; page: number; pageCount: number }): void {
	if (page.threads.length === 0) {
		console.log('No conversations.');
		return;
	}

	for (const thread of page.threads) {
		const who = thread.participants
			.map((participant) => (participant.self ? 'me' : participant.label || participant.address))
			.join(', ');
		const unread = thread.is_read ? ' ' : '*';
		console.log(`${unread} ${thread.thread_id}  ${who}`);
		console.log(`  ${thread.subject || '(no subject)'}  — ${thread.preview}`);
	}
	console.log(`\n${page.total} conversation${page.total === 1 ? '' : 's'}  page ${page.page}/${page.pageCount}`);
}

async function clientFromConfig(): Promise<QuickInboxClient> {
	const config = await loadConfig();
	return new QuickInboxClient(config.url, config.token);
}

async function resolveUserId(client: QuickInboxClient, idOrEmail: string): Promise<string> {
	if (!idOrEmail.includes('@')) return idOrEmail;
	const { users } = await client.listUsers();
	const user = users.find((entry) => entry.email.toLowerCase() === idOrEmail.toLowerCase());
	if (!user) throw new Error(`No user with email ${idOrEmail}`);
	return user.id;
}

function mailboxView(value: string | undefined): MailboxView {
	switch (value) {
		case 'inbox':
		case 'starred':
		case 'drafts':
		case 'sent':
		case 'trash':
			return value;
		case undefined:
			return 'inbox';
		default:
			throw new Error('view must be inbox, sent, drafts, starred, or trash');
	}
}

function pageFlag(flags: Flags): number {
	return Number(flagString(flags, 'page')) || 1;
}

async function login({ flags }: Context): Promise<number> {
	const url = flagString(flags, 'url');
	const token = flagString(flags, 'token') ?? envFlag('QUICKINBOX_TOKEN', 'QUICKMAIL_TOKEN');
	if (!url) {
		throw new Error('login requires --url');
	}
	if (!token) {
		throw new Error('login requires --token or QUICKINBOX_TOKEN (create a key in Settings → API keys)');
	}
	const client = new QuickInboxClient(url, token);
	const user = await client.whoami();
	const path = await saveConfig({ url, token });
	console.log(`Logged in as ${user.email} (${path})`);
	return 0;
}

async function logout(): Promise<number> {
	await clearConfig();
	console.log('Logged out.');
	return 0;
}

async function whoami({ json }: Context): Promise<number> {
	const user = await (await clientFromConfig()).whoami();
	return output(json, user, () => console.log(`${user.name} <${user.email}>${user.is_admin ? '  admin' : ''}`));
}

async function inbox({ flags, json }: Context): Promise<number> {
	const page = await (await clientFromConfig()).listThreads({
		view: 'inbox',
		page: pageFlag(flags),
		unread: flagBool(flags, 'unread'),
		domain: flagString(flags, 'domain')
	});
	return output(json, page, printThreads);
}

async function search({ sub, rest, flags, json }: Context): Promise<number> {
	const q = rest[0] ?? sub ?? flagString(flags, 'query');
	if (!q) throw new Error('search requires a query');
	const client = await clientFromConfig();
	const page = await client.listThreads({ q, view: mailboxView(flagString(flags, 'view')), page: pageFlag(flags) });
	return output(json, page, printThreads);
}

async function read({ sub: id, json }: Context): Promise<number> {
	if (!id) throw new Error('read requires a thread or message id');
	const thread = await (await clientFromConfig()).getThread(id);
	return output(json, thread, () => {
		console.log(thread.subject);
		for (const message of thread.messages) {
			console.log(`\n--- ${message.from_addr} → ${message.to_addr}  ${message.created_at}`);
			console.log(message.body_text?.trim() || '(no text body)');
			if (message.attachments.length > 0) {
				console.log(
					message.attachments.map((attachment) => `  attachment ${attachment.id}  ${attachment.filename}`).join('\n')
				);
			}
		}
	});
}

async function send({ flags, json, stdin }: Context): Promise<number> {
	const to = flagString(flags, 'to');
	const subject = flagString(flags, 'subject');
	const text = await readBody(flags, stdin);
	if (!to || !subject || !text) {
		throw new Error('send requires --to, --subject, and --body (or stdin)');
	}
	const result = await (await clientFromConfig()).sendMessage({
		to,
		subject,
		text,
		cc: flagString(flags, 'cc'),
		bcc: flagString(flags, 'bcc'),
		fromAddressId: flagString(flags, 'from')
	});
	return output(json, result, () => console.log(`Sent ${result.id}`));
}

async function reply({ sub: id, flags, json, stdin }: Context): Promise<number> {
	const text = await readBody(flags, stdin);
	if (!id || !text) throw new Error('reply requires an id and --body (or stdin)');
	const result = await (await clientFromConfig()).reply(id, { text });
	return output(json, result, () => console.log(`Sent ${result.id}`));
}

async function attachments({ sub: id, json }: Context): Promise<number> {
	if (!id) throw new Error('attachments requires a thread or message id');
	const thread = await (await clientFromConfig()).getThread(id);
	const rows = thread.messages.flatMap((message) =>
		message.attachments.map((attachment) => ({ email_id: message.id, ...attachment }))
	);
	return output(json, rows, () => {
		if (rows.length === 0) console.log('No attachments.');
		for (const row of rows) console.log(`${row.email_id}  ${row.id}  ${row.filename}  ${row.size_bytes}B`);
	});
}

async function download({ sub: emailId, rest, flags }: Context): Promise<number> {
	const attachmentId = rest[0];
	if (!emailId || !attachmentId) throw new Error('download requires <email-id> <attachment-id>');
	const file = await (await clientFromConfig()).downloadAttachment(emailId, attachmentId);
	const out = flagString(flags, 'out') ?? safeDownloadName(file.filename);
	await writeFile(out, file.bytes);
	console.log(out);
	return 0;
}

async function exportMail({ sub: dir, json }: Context): Promise<number> {
	if (!dir) throw new Error('export requires a directory to write to');
	const summary = await exportMailbox(await clientFromConfig(), dir, (count) => {
		if (!json) process.stderr.write(`\r${count} message${count === 1 ? '' : 's'}`);
	});
	if (!json) process.stderr.write('\n');
	return output(json, summary, () => {
		for (const [name, count] of Object.entries(summary.files)) console.log(`${name}  ${count}`);
		console.log(`Exported ${summary.messages} message${summary.messages === 1 ? '' : 's'} to ${summary.dir}`);
	});
}

async function unrouted({ flags, json }: Context): Promise<number> {
	const items = await (await clientFromConfig()).listUnrouted(Number(flagString(flags, 'limit')) || 50);
	return output(json, items, () => {
		if (items.length === 0) console.log('No unrouted mail.');
		for (const item of items) {
			console.log(`${item.created_at}  ${item.from_addr} → ${item.to_addr}`);
			console.log(`  ${item.subject ?? '(no subject)'}  — ${item.reason}`);
		}
	});
}

function isMissingMcp(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	const { message } = error;
	return message.includes('Cannot find') && (message.includes('mcp') || message.includes('@modelcontextprotocol/sdk'));
}

async function mcp(): Promise<number> {
	// Lazy-load MCP so mail commands never import @modelcontextprotocol/sdk.
	let startMcpServer: typeof import('./mcp.ts').startMcpServer;
	try {
		({ startMcpServer } = await import('./mcp.ts'));
	} catch (error) {
		if (isMissingMcp(error)) {
			throw new Error(
				'MCP is not installed. Re-run: curl -fsSL https://raw.githubusercontent.com/MHibriziF/zimail/main/scripts/install.sh | sh'
			);
		}
		throw error;
	}
	await startMcpServer();
	return 0;
}

async function listUsers({ json }: Context): Promise<number> {
	const data = await (await clientFromConfig()).listUsers();
	return output(json, data, () => {
		for (const user of data.users) {
			const addrs = data.addresses
				.filter((address) => address.user_id === user.id)
				.map((address) => address.address)
				.join(', ');
			console.log(`${user.id}  ${user.name}  ${user.email}${user.is_admin ? '  admin' : ''}`);
			if (addrs) console.log(`  ${addrs}`);
		}
	});
}

async function createUser({ flags, json }: Context): Promise<number> {
	const name = flagString(flags, 'name');
	const localPart = flagString(flags, 'local');
	const domainId = flagString(flags, 'domain');
	const password = flagString(flags, 'password');
	if (!name || !localPart || !domainId || !password) {
		throw new Error('users create requires --name, --local, --domain, and --password');
	}
	const created = await (await clientFromConfig()).createUser({ name, localPart, domainId, password });
	return output(json, created, () => console.log(`Created ${created.user.email} (${created.user.id})`));
}

async function deleteUser({ rest }: Context): Promise<number> {
	const id = rest[0];
	if (!id) throw new Error('users delete requires a user id');
	await (await clientFromConfig()).deleteUser(id);
	console.log(`Deleted ${id}`);
	return 0;
}

async function resetPassword({ rest, flags }: Context): Promise<number> {
	const idOrEmail = rest[0];
	const password = flagString(flags, 'password');
	if (!idOrEmail || !password) throw new Error('users passwd requires <id-or-email> and --password');
	const client = await clientFromConfig();
	await client.resetPassword(await resolveUserId(client, idOrEmail), password);
	console.log(`Password reset for ${idOrEmail}`);
	return 0;
}

async function listDomains({ json }: Context): Promise<number> {
	const data = await (await clientFromConfig()).listDomains();
	return output(json, data, () => {
		console.log('Connected');
		for (const domain of data.connected) {
			console.log(
				`  ${domain.id}  ${domain.name}  ${domain.status}  send=${domain.sending_enabled} receive=${domain.receiving_enabled}`
			);
		}
		if (data.available.length === 0) return;
		console.log('Available');
		for (const domain of data.available) {
			console.log(`  ${domain.id}  ${domain.name}${domain.connected ? '  connected' : ''}`);
		}
	});
}

async function connectDomain({ rest }: Context): Promise<number> {
	const id = rest[0];
	if (!id) throw new Error('domains connect requires a domain id');
	await (await clientFromConfig()).connectDomain(id);
	console.log(`Connected ${id}`);
	return 0;
}

async function disconnectDomain({ rest }: Context): Promise<number> {
	const id = rest[0];
	if (!id) throw new Error('domains disconnect requires a domain id');
	await (await clientFromConfig()).disconnectDomain(id);
	console.log(`Disconnected ${id}`);
	return 0;
}

async function listAddresses({ flags, json }: Context): Promise<number> {
	const addresses = await (await clientFromConfig()).listAddresses(flagBool(flags, 'all'));
	return output(json, addresses, () => {
		for (const address of addresses) {
			console.log(`${address.id}  ${address.address}${address.is_default ? '  default' : ''}  ${address.user_id}`);
		}
	});
}

async function createAddress({ flags, json }: Context): Promise<number> {
	const localPart = flagString(flags, 'local');
	const domainId = flagString(flags, 'domain');
	if (!localPart || !domainId) throw new Error('addresses create requires --local and --domain');
	const address = await (await clientFromConfig()).createAddress({
		localPart,
		domainId,
		userId: flagString(flags, 'user')
	});
	return output(json, address, () => console.log(`Created ${address.address}`));
}

/** Looks `name` up as the table's own key, so `toString` and friends are not commands. */
function lookup(table: Record<string, Command>, name: string | undefined): Command | undefined {
	return name !== undefined && Object.hasOwn(table, name) ? table[name] : undefined;
}

/** A command made of subcommands, which answers anything else with `usage`. */
function group(table: Record<string, Command>, usage: string): Command {
	return (context) => {
		const command = lookup(table, context.sub);
		if (!command) throw new Error(usage);
		return command(context);
	};
}

const COMMANDS: Record<string, Command> = {
	login,
	logout,
	whoami,
	inbox,
	list: inbox,
	search,
	read,
	thread: read,
	send,
	reply,
	attachments,
	download,
	export: exportMail,
	users: group(
		{ list: listUsers, create: createUser, delete: deleteUser, passwd: resetPassword, password: resetPassword },
		'users commands: list, create, delete, passwd'
	),
	domains: group(
		{ list: listDomains, connect: connectDomain, disconnect: disconnectDomain },
		'domains commands: list, connect, disconnect'
	),
	addresses: group({ list: listAddresses, create: createAddress }, 'addresses commands: list, create'),
	unrouted,
	mcp
};

async function run(argv: string[], stdin: Input): Promise<number> {
	const { command, flags } = parseArgv(argv);
	if (flagBool(flags, 'help') || command[0] === 'help' || command.length === 0) {
		console.log(HELP);
		return 0;
	}

	const [head, sub, ...rest] = command;
	const handler = lookup(COMMANDS, head);
	if (!handler) throw new Error(`Unknown command "${head}". Run quickinbox --help.`);
	return handler({ sub, rest, flags, json: flagBool(flags, 'json'), stdin });
}

/** Runs one command line and returns its exit code; failures are printed, not thrown. */
export async function main(argv: string[], stdin: Input = processStdin): Promise<number> {
	try {
		return await run(argv, stdin);
	} catch (error) {
		const message = error instanceof QuickInboxError ? `${error.status} ${error.message}` : (error as Error).message;
		console.error(message);
		return 1;
	}
}

if (import.meta.main) {
	const code = await main(process.argv.slice(2));
	if (code !== 0) process.exit(code);
}
