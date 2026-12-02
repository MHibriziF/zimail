import { json, type RequestHandler } from '@sveltejs/kit';
import { getMailStoreService } from '$lib/server/mail-store';

/**
 * Every message the user has, in every folder and on every domain, a page at a
 * time: what `quickinbox export` turns into MBOX files (#292). Unlike opening a
 * conversation, reading it here marks nothing as read.
 */
export const GET: RequestHandler = async ({ locals, platform, url }) => {
	if (!platform?.env.DB || !locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const page = await getMailStoreService(platform).exportPage(
		locals.user.id,
		url.searchParams.get('cursor'),
		Number(url.searchParams.get('limit')) || undefined
	);
	if (page === 'invalid_cursor') {
		return json({ error: 'Invalid cursor' }, { status: 400 });
	}

	return json(page, { headers: { 'Cache-Control': 'private, no-store' } });
};
