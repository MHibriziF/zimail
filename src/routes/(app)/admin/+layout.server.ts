import { error } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => {
	if (!locals.user?.is_admin) {
		throw error(403, 'Forbidden');
	}
	return {};
};
