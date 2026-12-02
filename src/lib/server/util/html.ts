import { removeElements, stripTags } from '../../utils/text';

/**
 * Server-side HTML → plain text, for text bodies — never inserted as HTML. The
 * browser helper in $lib/utils/html.ts uses DOMParser, which does not exist in
 * the Workers runtime.
 */
export function stripHtml(html: string): string {
	const withBreaks = removeElements(removeElements(html, 'style'), 'script')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n');
	return (
		stripTags(withBreaks)
			.replaceAll('&nbsp;', ' ')
			.replaceAll('&lt;', '<')
			.replaceAll('&gt;', '>')
			.replaceAll('&quot;', '"')
			.replaceAll('&#39;', "'")
			// Last, so `&amp;lt;` becomes the text `&lt;` rather than `<`.
			.replaceAll('&amp;', '&')
			.replace(/\n{3,}/g, '\n\n')
			.trim()
	);
}

/** A message's plain-text body, falling back to its HTML stripped to text. */
export function plainBody(text: string | null | undefined, html: string | null | undefined): string | null {
	return text ?? (html ? stripHtml(html) : null);
}
