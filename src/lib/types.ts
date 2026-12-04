import type { Label } from './mail/labels';
import type { MailCategory } from './mail/categories';

export type User = {
	id: string;
	email: string;
	name: string;
	is_admin: boolean;
	/** Admin-created logins start on a temporary password they must replace. */
	must_change_password: boolean;
	created_at: string;
	/** Account sign-off. Loaded with the session so the composer can show it; absent for API tokens. */
	email_signature?: string;
};

export type ApiScope = 'mail:send' | 'mail:read' | 'admin';

export type ApiTokenSummary = {
	id: string;
	name: string;
	preview: string;
	scopes: ApiScope[];
	created_at: string;
	last_used_at: string | null;
};

export type DeliveryStatus =
	| 'queued'
	| 'sent'
	| 'delivered'
	| 'delayed'
	| 'bounced'
	| 'complained'
	| 'failed';

/**
 * What the `emails.status` column can hold: a delivery state, an unsent draft,
 * or a message waiting in our own outbox until its `scheduled_at`.
 */
export type MailStatus = DeliveryStatus | 'draft' | 'scheduled';

export type Domain = {
	id: string;
	/** The mail provider's id for this domain; changes when the domain moves to another provider (#309). */
	provider_domain_id: string;
	name: string;
	status: string;
	region: string | null;
	sending_enabled: boolean;
	receiving_enabled: boolean;
	catchall_user_id: string | null;
	created_at: string;
	synced_at: string | null;
};

/** Which mail backend this deploy is configured to use. */
export type EmailProviderKind = 'resend' | 'cloudflare' | 'smtp';

/** A domain as reported by the active provider, flagged with local connection state. */
export type AvailableDomain = {
	id: string;
	name: string;
	status: string;
	region: string | null;
	can_send: boolean;
	can_receive: boolean;
	connected: boolean;
};

export type MailAddress = {
	id: string;
	user_id: string;
	domain_id: string;
	domain_name: string;
	address: string;
	/** From display name on outbound mail. Falls back to the account name. */
	label: string | null;
	is_default: boolean;
	/** Sign-off for this mailbox. Falls back to the account signature when empty. */
	signature: string | null;
	/** Where replies to mail from this address go; `null` sends no Reply-To header. */
	reply_to: string | null;
	created_at: string;
};

/** The mailboxes the sidebar can show. Drafts/Trash are flags, not folders. */
export type MailboxView = 'inbox' | 'archive' | 'starred' | 'drafts' | 'sent' | 'trash' | 'all' | 'spam';

export type MailboxCounts = {
	inbox: number;
	inbox_unread: number;
	archive: number;
	starred: number;
	drafts: number;
	sent: number;
	trash: number;
	spam: number;
};

export type EmailRow = {
	id: string;
	user_id: string;
	direction: 'inbound' | 'outbound';
	from_addr: string;
	/** Display name the message arrived under, when it had one. */
	from_name: string | null;
	to_addr: string;
	cc_addr: string | null;
	bcc_addr: string | null;
	subject: string;
	body_text: string | null;
	body_html: string | null;
	message_id: string | null;
	in_reply_to: string | null;
	references_header: string | null;
	reply_to_email_id: string | null;
	/** Conversation this message belongs to; the id of its oldest message. */
	thread_id: string | null;
	/** Subject with Re:/Fwd: stripped — backs subject-based thread matching. */
	thread_key: string | null;
	domain_id: string | null;
	/** The registered address that received the message; null for catch-all. */
	address_id: string | null;
	provider_id: string | null;
	status: MailStatus | null;
	status_at: string | null;
	scheduled_at: string | null;
	/** How many times the scheduled sweep has tried to deliver this. */
	send_attempts: number;
	status_detail: string | null;
	is_read: number;
	is_starred: number;
	deleted_at: string | null;
	archived_at: string | null;
	/** Set when the conversation is in Spam. */
	spam_at: string | null;
	/** Inbox tab; null reads as Primary. */
	category: MailCategory | null;
	created_at: string;
};

export type EmailSummary = {
	id: string;
	direction: 'inbound' | 'outbound';
	from_addr: string;
	to_addr: string;
	subject: string;
	/** First line of the body, shown next to the subject in the list. */
	preview: string;
	is_read: boolean;
	is_starred: boolean;
	is_draft: boolean;
	is_archived: boolean;
	has_attachments: boolean;
	domain_id: string | null;
	address_id: string | null;
	status: MailStatus | null;
	created_at: string;
};

/** Who took part in a conversation, in the order they first appear. */
export type ThreadParticipant = {
	label: string;
	address: string;
	/** True for messages this user sent — rendered as "me". */
	self: boolean;
};

/** One row in a mailbox list: a whole conversation, not a single message. */
export type ThreadSummary = {
	thread_id: string;
	/** Newest message in the conversation — what the row opens. */
	latest_id: string;
	/** The original subject, without the accumulated Re: prefixes. */
	subject: string;
	preview: string;
	participants: ThreadParticipant[];
	message_count: number;
	/** False when any message in the conversation is unread. */
	is_read: boolean;
	is_starred: boolean;
	is_draft: boolean;
	is_archived: boolean;
	has_attachments: boolean;
	domain_id: string | null;
	/** Which registered address the newest message arrived on, when known. */
	address_id: string | null;
	/** Delivery state of the newest message, when we sent it. */
	status: MailStatus | null;
	/** User labels on the conversation. */
	labels: Label[];
	created_at: string;
};

export type MailboxFilters = {
	q: string;
	unreadOnly: boolean;
	starredOnly: boolean;
	attachmentsOnly: boolean;
	/** Registered address to narrow the list to; empty for all addresses. */
	addressId: string;
	/** Label to narrow the list to; empty for all. */
	labelId: string;
	/** The inbox tab being shown; empty when tabs are off or don't apply (search, labels). */
	tab: MailCategory | '';
};

export type MailboxPage = {
	threads: ThreadSummary[];
	total: number;
	page: number;
	pageCount: number;
	pageSize: number;
};

/** A single message inside an open conversation. */
export type ThreadMessage = {
	id: string;
	direction: 'inbound' | 'outbound';
	from_addr: string;
	from_name: string | null;
	to_addr: string;
	cc_addr: string | null;
	subject: string;
	body_text: string | null;
	body_html: string | null;
	message_id: string | null;
	references_header: string | null;
	status: MailStatus | null;
	status_detail: string | null;
	scheduled_at: string | null;
	is_read: boolean;
	is_starred: boolean;
	deleted_at: string | null;
	archived_at: string | null;
	created_at: string;
	attachments: EmailAttachmentMeta[];
};

/** One message with everything an MBOX export needs to rebuild it and file it in a folder. */
export type ExportMessage = {
	id: string;
	conversation_id: string;
	direction: 'inbound' | 'outbound';
	from_addr: string;
	from_name: string | null;
	to_addr: string;
	cc_addr: string | null;
	bcc_addr: string | null;
	subject: string;
	body_text: string | null;
	body_html: string | null;
	message_id: string | null;
	in_reply_to: string | null;
	references_header: string | null;
	status: MailStatus | null;
	is_read: boolean;
	is_starred: boolean;
	archived_at: string | null;
	deleted_at: string | null;
	spam_at: string | null;
	created_at: string;
	labels: string[];
	attachments: EmailAttachmentMeta[];
};

export type ExportPage = {
	messages: ExportMessage[];
	/** Pass back as `?cursor=` for the next page; `null` once every message has been read. */
	next: string | null;
};

export type AttachmentDisposition = 'attachment' | 'inline';

export type EmailAttachmentMeta = {
	id: string;
	email_id: string;
	filename: string;
	content_type: string;
	size_bytes: number;
	content_disposition: AttachmentDisposition | null;
	created_at: string;
	/** MIME Content-ID, set when the part was referenced inline by the body. */
	content_id: string | null;
};

export type OutboundAttachmentInput = {
	filename: string;
	type: string;
	content: string;
	disposition?: AttachmentDisposition;
	contentId?: string;
};
