/**
 * The Admin page's sections (#300), each at `/admin/<section>`. Shared by the
 * route that checks the URL and the sub-navigation that links to them.
 */
export const ADMIN_SECTIONS = ['domains', 'users', 'unrouted', 'activity'] as const;

export type AdminSection = (typeof ADMIN_SECTIONS)[number];

export function isAdminSection(value: string | undefined): value is AdminSection {
	return (ADMIN_SECTIONS as readonly string[]).includes(value ?? '');
}
