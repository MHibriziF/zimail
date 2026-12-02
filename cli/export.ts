import { mkdir, open, readdir, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { buildMime, formatAddress } from '../src/lib/server/providers/smtp/mime.ts';
import type { ExportMessage, QuickInboxClient } from './client.ts';

/**
 * Mail out as MBOX (#292), one file per folder and one per label, built on
 * this machine from the export API's pages so the Worker never holds a whole
 * mailbox. Zimail keeps a message's parts, not the message as it arrived, so
 * each one is rebuilt: `Received` and DKIM headers are gone, and `Date` is
 * when Zimail stored it.
 */

export type Folder = 'Inbox' | 'Sent' | 'Archive' | 'Spam' | 'Trash' | 'Drafts';

type Attachment = { filename: string; type: string; content: string; disposition?: 'attachment' | 'inline'; contentId?: string };

/** The one folder a message is filed in, the way the mailbox pages decide it. */
export function folderOf(message: ExportMessage): Folder {
	if (message.deleted_at) return 'Trash';
	if (message.status === 'draft' || message.status === 'scheduled') return 'Drafts';
	if (message.spam_at) return 'Spam';
	if (message.direction === 'outbound') return 'Sent';
	if (message.archived_at) return 'Archive';
	return 'Inbox';
}

/** Stored times are UTC without a zone (`2026-09-29 15:06:00`), which `Date` would read as local. */
export function storedTime(value: string): Date {
	const iso = value.trim().replace(' ', 'T');
	const date = new Date(/(?:z|[+-]\d\d:?\d\d)$/i.test(iso) ? iso : `${iso}Z`);
	return Number.isNaN(date.getTime()) ? new Date(0) : date;
}

function addresses(value: string | null): string[] {
	return (value ?? '')
		.split(',')
		.map((address) => address.trim())
		.filter(Boolean);
}

function bracketed(id: string): string {
	return `<${id.trim().replaceAll(/[<>]/g, '')}>`;
}

/** The message as RFC 5322, with the read and starred state mail apps take from an MBOX. */
export function messageSource(message: ExportMessage, attachments: Attachment[] = []): string {
	const headers: Record<string, string> = {};
	if (message.in_reply_to) headers['In-Reply-To'] = bracketed(message.in_reply_to);
	if (message.references_header) {
		headers.References = message.references_header.split(/[\s,]+/).filter(Boolean).map(bracketed).join(' ');
	}
	if (message.labels.length > 0) headers['X-Zimail-Labels'] = message.labels.join(', ');

	const mime = buildMime({
		from: { address: message.from_addr, name: message.from_name ?? undefined },
		to: addresses(message.to_addr),
		cc: addresses(message.cc_addr),
		subject: message.subject,
		text: message.body_text ?? '',
		html: message.body_html ?? undefined,
		headers,
		attachments,
		messageId: message.message_id || `${message.id}@zimail.export`,
		date: storedTime(message.created_at)
	});

	return `${stateHeaders(message).join('\r\n')}\r\n${mime}`;
}

/** `Status`/`X-Status` for most readers, `X-Mozilla-Status` for Thunderbird; Bcc only on mail we sent. */
function stateHeaders(message: ExportMessage): string[] {
	const lines = [
		`Status: ${message.is_read ? 'RO' : 'O'}`,
		`X-Status: ${message.is_starred ? 'F' : ''}`.trimEnd(),
		`X-Mozilla-Status: ${((message.is_read ? 0x1 : 0) | (message.is_starred ? 0x4 : 0)).toString(16).padStart(4, '0')}`
	];
	const bcc = addresses(message.bcc_addr);
	if (message.direction === 'outbound' && bcc.length > 0) {
		lines.push(`Bcc: ${bcc.map((address) => formatAddress(address)).join(', ')}`);
	}
	return lines;
}

/** asctime() in UTC, as an MBOX `From ` line wants it: `Wed Dec  2 09:05:00 2026`. */
function asctime(date: Date): string {
	// toUTCString(): `Wed, 02 Dec 2026 09:05:00 GMT`
	const [weekday, , month, , time] = date.toUTCString().split(' ');
	const day = String(date.getUTCDate()).padStart(2, ' ');
	return `${weekday.replace(',', '')} ${month} ${day} ${time} ${date.getUTCFullYear()}`;
}

/** One MBOX entry in the mboxrd flavour: LF lines, and `From ` lines in the body quoted with `>`. */
export function mboxEntry(message: ExportMessage, source: string): string {
	const sender = message.from_addr.replaceAll(/\s/g, '') || 'MAILER-DAEMON';
	const body = source
		.replaceAll('\r\n', '\n')
		.split('\n')
		.map((line) => (/^>*From /.test(line) ? `>${line}` : line));
	while (body.at(-1) === '') body.pop();
	return `From ${sender} ${asctime(storedTime(message.created_at))}\n${body.join('\n')}\n\n`;
}

/** A label name as a file name that every filesystem accepts. */
export function labelFileName(label: string): string {
	const clean = label
		.replaceAll(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
		.trim()
		.replace(/^\.+/, '');
	// Windows drops trailing dots and spaces from a name, so the file would land under another one.
	let end = clean.length;
	while (end > 0 && (clean[end - 1] === '.' || clean[end - 1] === ' ')) end -= 1;
	return `${clean.slice(0, end) || 'label'}.mbox`;
}

export type ExportSummary = { dir: string; messages: number; files: Record<string, number> };

/** Writes the whole mailbox under `dir`, which must not exist yet or be empty. */
export async function exportMailbox(
	client: QuickInboxClient,
	dir: string,
	onProgress: (count: number) => void = () => {}
): Promise<ExportSummary> {
	await mkdir(dir, { recursive: true });
	if ((await readdir(dir)).length > 0) throw new Error(`${dir} is not empty`);

	const files = new Map<string, { handle: FileHandle; count: number }>();
	async function append(name: string, entry: string): Promise<void> {
		let file = files.get(name);
		if (!file) {
			if (name.includes('/')) await mkdir(join(dir, 'Labels'), { recursive: true });
			file = { handle: await open(join(dir, name), 'wx'), count: 0 };
			files.set(name, file);
		}
		await file.handle.write(entry);
		file.count += 1;
	}

	let messages = 0;
	try {
		let cursor: string | null = null;
		do {
			const page = await client.exportPage(cursor);
			for (const message of page.messages) {
				const entry = mboxEntry(message, messageSource(message, await download(client, message)));
				await append(`${folderOf(message)}.mbox`, entry);
				for (const label of message.labels) await append(`Labels/${labelFileName(label)}`, entry);
				messages += 1;
			}
			onProgress(messages);
			cursor = page.next;
		} while (cursor);
	} finally {
		await Promise.all([...files.values()].map((file) => file.handle.close()));
	}

	return { dir, messages, files: Object.fromEntries([...files].map(([name, file]) => [name, file.count])) };
}

async function download(client: QuickInboxClient, message: ExportMessage): Promise<Attachment[]> {
	const parts: Attachment[] = [];
	for (const meta of message.attachments) {
		const file = await client.downloadAttachment(message.id, meta.id);
		parts.push({
			filename: meta.filename,
			type: meta.content_type,
			content: Buffer.from(file.bytes).toString('base64'),
			disposition: meta.content_disposition ?? undefined,
			contentId: meta.content_id ?? undefined
		});
	}
	return parts;
}
