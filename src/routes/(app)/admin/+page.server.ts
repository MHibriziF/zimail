import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { ADMIN_SECTIONS } from '$lib/admin-section';

/** `/admin` was one page; it now opens the first section, so old links keep working. */
export const load: PageServerLoad = () => {
	throw redirect(307, `/admin/${ADMIN_SECTIONS[0]}`);
};
