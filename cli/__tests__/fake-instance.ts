import { spawn } from 'node:child_process';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { main } from '../main.ts';

const MAIN = fileURLToPath(new URL('../main.ts', import.meta.url));

export type RecordedRequest = { method: string; url: string; body?: unknown };
export type CliResult = { code: number; stdout: string; stderr: string; requests: RecordedRequest[] };

const user = { id: 'u1', name: 'Ana', email: 'ana@example.com', is_admin: true };
const address = { id: 'a1', address: 'ana@example.com', user_id: 'u1', is_default: true };
const threadPage = {
	threads: [
		{
			thread_id: 't1',
			subject: 'Lunch',
			preview: 'Are we still on?',
			is_read: false,
			participants: [
				{ self: true, label: 'Ana', address: 'ana@example.com' },
				{ self: false, label: '', address: 'ben@example.com' }
			]
		}
	],
	total: 1,
	page: 1,
	pageCount: 1
};
const thread = {
	threadId: 't1',
	subject: 'Lunch',
	messages: [
		{
			id: 'e1',
			from_addr: 'ben@example.com',
			to_addr: 'ana@example.com',
			created_at: '2026-12-01 10:00:00',
			body_text: ' Are we still on? \n',
			attachments: [{ id: 'att1', filename: 'menu.pdf', size_bytes: 1200 }]
		},
		{ id: 'e2', from_addr: 'ana@example.com', to_addr: 'ben@example.com', created_at: '2026-12-01 11:00:00', body_text: null, attachments: [] }
	]
};

type Answer = { status?: number; json?: unknown; raw?: { body: string; headers: Record<string, string> } };

const routes = new Map<string, Answer>(Object.entries({
	'GET /api/auth/me': { json: { user } },
	'GET /api/mail': { json: threadPage },
	'GET /api/mail/t1': { json: thread },
	'GET /api/mail/empty': { json: { threadId: 'empty', subject: 'Quiet', messages: [] } },
	'GET /api/mail/export': {
		json: {
			messages: [
				{
					...thread.messages[0],
					conversation_id: 't1',
					direction: 'inbound',
					from_name: 'Ben',
					cc_addr: null,
					bcc_addr: null,
					subject: 'Lunch',
					body_html: null,
					message_id: 'lunch@example.com',
					in_reply_to: null,
					references_header: null,
					status: null,
					is_read: false,
					is_starred: false,
					archived_at: null,
					deleted_at: null,
					spam_at: null,
					labels: ['Food'],
					attachments: [{ id: 'att1', filename: 'menu.pdf', content_type: 'application/pdf', size_bytes: 7, content_disposition: 'attachment', content_id: null }]
				}
			],
			next: null
		}
	},
	'POST /api/mail': { json: { id: 'sent1' } },
	'POST /api/mail/e1': { json: { id: 'reply1' } },
	'GET /api/mail/e1/attachments/att1': {
		raw: { body: 'PDFDATA', headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="menu.pdf"' } }
	},
	'GET /api/admin/users': { json: { users: [user, { ...user, id: 'u2', name: 'Ben', email: 'ben@example.com', is_admin: false }], addresses: [address] } },
	'POST /api/admin/users': { json: { user: { ...user, id: 'u3', email: 'cy@example.com' }, address } },
	'DELETE /api/admin/users/u2': { status: 204 },
	'PATCH /api/admin/users/u2': { status: 204 },
	'GET /api/domains': {
		json: {
			connected: [{ id: 'd1', name: 'example.com', status: 'verified', sending_enabled: true, receiving_enabled: false }],
			available: [
				{ id: 'd1', name: 'example.com', connected: true },
				{ id: 'd2', name: 'example.org', connected: false }
			]
		}
	},
	'POST /api/domains': { status: 204 },
	'DELETE /api/domains/d1': { status: 204 },
	'GET /api/addresses': { json: { addresses: [address, { ...address, id: 'a2', address: 'hi@example.com', is_default: false }] } },
	'POST /api/addresses': { json: { address: { ...address, id: 'a3', address: 'new@example.com' } } },
	'GET /api/admin/unrouted': {
		json: {
			unrouted: [{ created_at: '2026-12-01 09:00:00', from_addr: 'x@spam.test', to_addr: 'nobody@example.com', subject: null, reason: 'no address' }]
		}
	}
}));

async function readJson(req: IncomingMessage): Promise<unknown> {
	const chunks: Buffer[] = [];
	for await (const chunk of req) chunks.push(chunk as Buffer);
	const text = Buffer.concat(chunks).toString('utf8');
	return text ? JSON.parse(text) : undefined;
}

/** A stand-in for a Quickinbox instance: canned answers, and a log of every request. */
export async function startFakeInstance() {
	let requests: RecordedRequest[] = [];
	const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
		const url = req.url ?? '/';
		const body = await readJson(req);
		requests.push(body === undefined ? { method: req.method ?? '', url } : { method: req.method ?? '', url, body });
		if (req.headers.authorization !== 'Bearer good') {
			res.writeHead(401, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'Invalid API key' }));
			return;
		}
		const answer = routes.get(`${req.method} ${url.split('?')[0]}`);
		if (!answer) {
			res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'Not found' }));
			return;
		}
		if (answer.raw) {
			res.writeHead(200, answer.raw.headers).end(answer.raw.body);
		} else if (answer.json === undefined) {
			res.writeHead(answer.status ?? 204).end();
		} else {
			res.writeHead(answer.status ?? 200, { 'content-type': 'application/json' }).end(JSON.stringify(answer.json));
		}
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

	type RunOptions = { token?: string; env?: Record<string, string> };

	function cliEnv(options: RunOptions): Record<string, string> {
		return {
			QUICKINBOX_URL: url,
			QUICKINBOX_TOKEN: options.token ?? 'good',
			QUICKMAIL_URL: '',
			QUICKMAIL_TOKEN: '',
			...options.env
		};
	}

	/** Runs the CLI in this process, so coverage sees it, with its output captured. */
	async function run(args: string[], options: RunOptions = {}): Promise<CliResult> {
		requests = [];
		const env = cliEnv(options);
		const saved = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
		const { log, error } = console;
		let stdout = '';
		let stderr = '';
		Object.assign(process.env, env);
		console.log = (...parts: unknown[]) => (stdout += `${parts.join(' ')}\n`);
		console.error = (...parts: unknown[]) => (stderr += `${parts.join(' ')}\n`);
		try {
			const code = await main(args, Readable.from([]));
			return { code, stdout, stderr, requests };
		} finally {
			console.log = log;
			console.error = error;
			for (const [key, value] of Object.entries(saved)) {
				if (value === undefined) delete process.env[key];
				else process.env[key] = value;
			}
		}
	}

	/** Runs the real entry point as its own process, as the installed command does. */
	async function spawnCli(args: string[], options: RunOptions = {}): Promise<CliResult> {
		requests = [];
		const child = spawn(process.execPath, [MAIN, ...args], {
			env: { ...process.env, ...cliEnv(options) },
			stdio: ['pipe', 'pipe', 'pipe']
		});
		child.stdin.end();
		let stdout = '';
		let stderr = '';
		child.stdout.on('data', (chunk) => (stdout += chunk));
		child.stderr.on('data', (chunk) => (stderr += chunk));
		const code = await new Promise<number>((resolve) => child.on('close', (exit) => resolve(exit ?? -1)));
		return { code, stdout: stdout.replaceAll('\r\n', '\n'), stderr: stderr.replaceAll('\r\n', '\n'), requests };
	}

	return { url, run, spawnCli, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}
