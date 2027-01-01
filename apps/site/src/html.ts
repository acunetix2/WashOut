/** Text from car washes is escaped unless it has already been made into HTML here. */
export class Html { readonly text: string; constructor(text: string) { this.text = text; } }
type Value = Html | string | number | false | null | undefined | Value[];
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (v: Value): string => (v === false || v === null || v === undefined ? '' : Array.isArray(v) ? v.map(show).join('') : v instanceof Html ? v.text : escape(String(v)));
export const html = (parts: TemplateStringsArray, ...values: Value[]) => new Html(parts.reduce((out, p, i) => out + show(values[i - 1]) + p));
/** JSON for search engines. A "<" in a name must not be able to close the script. */
export const data = (o: unknown) => new Html(`<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`);
