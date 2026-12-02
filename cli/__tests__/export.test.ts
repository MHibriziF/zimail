import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import PostalMime from 'postal-mime';
import type { ExportMessage, QuickInboxClient } from '../client.ts';
import { exportMailbox, folderOf, labelFileName, mboxEntry, messageSource, storedTime } from '../export.ts';

function message(overrides: Partial<ExportMessage> = {}): ExportMessage {
	return {
		id: 'm1',
		conversation_id: 'm1',
		direction: 'inbound',
		from_addr: 'priya@example.com',
		from_name: 'Priya Raman',
		to_addr: 'sam@example.test',
		cc_addr: null,
		bcc_addr: null,
		subject: 'Logo directions',
		body_text: 'Three routes attached.',
		body_html: null,
		message_id: 'abc@example.com',
		in_reply_to: null,
		references_header: null,
		status: null,
		is_read: true,
		is_starred: false,
		archived_at: null,
		deleted_at: null,
		spam_at: null,
		created_at: '2026-09-29 15:06:00',
		labels: [],
		attachments: [],
		...overrides
	};
}

describe('folders', () => {
	test('files each message where the mailbox pages show it', () => {
		assert.equal(folderOf(message()), 'Inbox');
		assert.equal(folderOf(message({ archived_at: 't' })), 'Archive');
		assert.equal(folderOf(message({ direction: 'outbound' })), 'Sent');
		assert.equal(folderOf(message({ direction: 'outbound', archived_at: 't' })), 'Sent');
		assert.equal(folderOf(message({ spam_at: 't', archived_at: 't' })), 'Spam');
		assert.equal(folderOf(message({ direction: 'outbound', status: 'draft' })), 'Drafts');
		assert.equal(folderOf(message({ direction: 'outbound', status: 'scheduled' })), 'Drafts');
		assert.equal(folderOf(message({ deleted_at: 't', spam_at: 't' })), 'Trash');
	});

	test('names label files safely', () => {
		assert.equal(labelFileName('Receipts'), 'Receipts.mbox');
		assert.equal(labelFileName('Work/Clients: 2026?'), 'Work_Clients_ 2026_.mbox');
		assert.equal(labelFileName('..'), 'label.mbox');
		assert.equal(labelFileName('trailing. '), 'trailing.mbox');
	});
});

describe('messages', () => {
	test('reads stored UTC times without shifting them to local time', () => {
		assert.equal(storedTime('2026-09-29 15:06:00').toISOString(), '2026-09-29T15:06:00.000Z');
		assert.equal(storedTime('2026-01-01T00:00:00.000Z').toISOString(), '2026-01-01T00:00:00.000Z');
		assert.equal(storedTime('garbage').getTime(), 0);
	});

	test('rebuilds a message that parses back to the same content', async () => {
		const source = messageSource(
			message({
				to_addr: 'sam@example.test, lee@example.test',
				cc_addr: 'ops@example.test',
				body_html: '<p>Three routes attached.</p>',
				in_reply_to: 'parent@example.com',
				references_header: '<root@example.com> parent@example.com',
				labels: ['Clients', 'Design']
			}),
			[{ filename: 'routes.pdf', type: 'application/pdf', content: Buffer.from('%PDF').toString('base64'), disposition: 'attachment' }]
		);
		const parsed = await PostalMime.parse(source);

		assert.deepEqual(parsed.from, { address: 'priya@example.com', name: 'Priya Raman' });
		assert.deepEqual(parsed.to?.map((to) => to.address), ['sam@example.test', 'lee@example.test']);
		assert.deepEqual(parsed.cc?.map((cc) => cc.address), ['ops@example.test']);
		assert.equal(parsed.subject, 'Logo directions');
		assert.equal(parsed.messageId, '<abc@example.com>');
		assert.equal(parsed.inReplyTo, '<parent@example.com>');
		assert.equal(parsed.references, '<root@example.com> <parent@example.com>');
		assert.equal(parsed.date, '2026-09-29T15:06:00.000Z');
		assert.equal(parsed.text?.trim(), 'Three routes attached.');
		assert.equal(parsed.html?.trim(), '<p>Three routes attached.</p>');
		assert.equal(parsed.attachments[0].filename, 'routes.pdf');
		const header = (name: string) => parsed.headers.find((entry) => entry.key === name)?.value;
		assert.equal(header('x-zimail-labels'), 'Clients, Design');
		assert.equal(header('status'), 'RO');
		assert.equal(header('x-mozilla-status'), '0001');
	});

	test('keeps unread, starred and our own Bcc, and invents an id only when there is none', async () => {
		const unread = await PostalMime.parse(messageSource(message({ is_read: false, is_starred: true, message_id: null })));
		const header = (name: string) => unread.headers.find((entry) => entry.key === name)?.value;
		assert.equal(header('status'), 'O');
		assert.equal(header('x-status'), 'F');
		assert.equal(header('x-mozilla-status'), '0004');
		assert.equal(unread.messageId, '<m1@zimail.export>');

		const sent = await PostalMime.parse(messageSource(message({ direction: 'outbound', bcc_addr: 'boss@example.test' })));
		assert.deepEqual(sent.bcc?.map((bcc) => bcc.address), ['boss@example.test']);
		const received = await PostalMime.parse(messageSource(message({ bcc_addr: 'someone@example.test' })));
		assert.equal(received.bcc, undefined);
	});

	test('writes mboxrd: a From line, LF endings, quoted From lines, a blank line between', () => {
		const entry = mboxEntry(message(), 'Subject: x\r\n\r\nFrom here on\r\n>From quoted\r\nFromage\r\n\r\n');
		assert.equal(entry, 'From priya@example.com Tue Sep 29 15:06:00 2026\nSubject: x\n\n>From here on\n>>From quoted\nFromage\n\n');
		assert.ok(mboxEntry(message({ created_at: '2026-12-02 09:05:00' }), 'x').startsWith('From priya@example.com Wed Dec  2 09:05:00 2026\n'));
	});
});

describe('exportMailbox', () => {
	function fakeClient(pages: ExportMessage[][]): QuickInboxClient {
		return {
			async exportPage(cursor: string | null) {
				const index = cursor ? Number(cursor) : 0;
				return { messages: pages[index], next: index + 1 < pages.length ? String(index + 1) : null };
			},
			async downloadAttachment() {
				return { bytes: new TextEncoder().encode('%PDF'), filename: 'x', type: 'application/pdf' };
			}
		} as unknown as QuickInboxClient;
	}

	test('writes a file per folder and per label across pages, and refuses a non-empty directory', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'zimail-export-'));
		try {
			const client = fakeClient([
				[message({ id: 'a', labels: ['Clients'] }), message({ id: 'b', direction: 'outbound' })],
				[
					message({
						id: 'c',
						labels: ['Clients', 'Work/2026'],
						attachments: [{ id: 'f1', filename: 'r.pdf', content_type: 'application/pdf', size_bytes: 4, content_disposition: 'attachment', content_id: null }]
					})
				]
			]);
			const progress: number[] = [];
			const summary = await exportMailbox(client, join(dir, 'out'), (count) => progress.push(count));

			assert.equal(summary.messages, 3);
			assert.deepEqual(progress, [2, 3]);
			assert.deepEqual(summary.files, { 'Inbox.mbox': 2, 'Labels/Clients.mbox': 2, 'Sent.mbox': 1, 'Labels/Work_2026.mbox': 1 });
			assert.deepEqual((await readdir(join(dir, 'out', 'Labels'))).sort(), ['Clients.mbox', 'Work_2026.mbox']);

			const inbox = await readFile(join(dir, 'out', 'Inbox.mbox'), 'utf8');
			assert.equal(inbox.match(/^From /gm)?.length, 2);
			assert.ok(inbox.includes('filename="r.pdf"'));

			await writeFile(join(dir, 'busy.txt'), 'x');
			await assert.rejects(exportMailbox(client, dir), /is not empty/);
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});
});
