// Pages link to each other with root paths (`](/guides/terminal/)`). When the site
// is served under a sub-path (GitHub Pages: /leaktrail/), those paths need the base
// in front. Astro adds it to the links it makes, not to links written in Markdown.
// Components (Terminal, Story, PageTitle) add the base themselves, so only Markdown
// links and plain `<a href>` in MDX are changed here.

/** @param {string} base e.g. '/leaktrail' (no trailing slash); '' changes nothing */
export function baseLinks(base) {
  /** @param {unknown} url */
  const fix = (url) => (typeof url === 'string' && url.startsWith('/') && !url.startsWith('//') && !url.startsWith(base + '/') ? base + url : url);
  /** @param {any} node @param {any} ctx */
  const jsx = (node, ctx) => {
    if (node.name !== 'a') return;
    for (const a of node.attributes ?? []) {
      if (a.type === 'mdxJsxAttribute' && a.name === 'href' && fix(a.value) !== a.value) ctx.setAttribute(node, 'href', fix(a.value));
    }
  };
  return {
    name: 'base-links',
    /** @param {any} node @param {any} ctx */
    link(node, ctx) { if (fix(node.url) !== node.url) ctx.setProperty(node, 'url', fix(node.url)); },
    /** @param {any} node @param {any} ctx */
    definition(node, ctx) { if (fix(node.url) !== node.url) ctx.setProperty(node, 'url', fix(node.url)); },
    mdxJsxFlowElement: jsx,
    mdxJsxTextElement: jsx,
  };
}
