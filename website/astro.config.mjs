// leaktrail documentation site (Astro + Starlight). `npm run dev` to preview,
// `npm run build` writes a static site to dist/.
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightLlmsTxt from 'starlight-llms-txt';
import { satteri } from '@astrojs/markdown-satteri';
import { baseLinks } from './base-links.mjs';

// Where the site lives: GitHub Pages, https://dev-eyoungmin.github.io/leaktrail/.
// LEAKTRAIL_SITE and LEAKTRAIL_BASE override it (a custom domain: LEAKTRAIL_BASE=/).
const site = process.env.LEAKTRAIL_SITE || 'https://dev-eyoungmin.github.io';
const base = (process.env.LEAKTRAIL_BASE ?? '/leaktrail').replace(/\/$/, '');

export default defineConfig({
  // `## 제목 {#english-id}`: translated pages keep the English heading ids, so
  // anchor links (/ko/e2e/overview/#baselines) work in every language.
  markdown: { processor: satteri({ features: { headingAttributes: true }, mdastPlugins: [baseLinks(base)] }) },
  site,
  base: base || '/',
  integrations: [
    starlight({
      title: 'leaktrail',
      description: 'Memory leak detection for React Native development builds.',
      logo: { light: './src/assets/leaktrail-logo-black.svg', dark: './src/assets/leaktrail-logo-white.svg', replacesTitle: true },
      favicon: '/favicon.svg',
      social: [
        { icon: 'github', label: 'GitHub', href: 'https://github.com/dev-eyoungmin/leaktrail' },
        { icon: 'npm', label: 'npm', href: 'https://www.npmjs.com/package/leaktrail' },
      ],
      // English is the source; translations live in src/content/docs/<locale>/ with the
      // same file names (scripts/check-i18n.mjs checks that every page has them).
      defaultLocale: 'root',
      locales: {
        root: { label: 'English', lang: 'en' },
        ko: { label: '한국어', lang: 'ko' },
        ja: { label: '日本語', lang: 'ja' },
        'zh-cn': { label: '简体中文', lang: 'zh-CN' },
      },
      customCss: ['./src/styles/site.css'],
      components: { PageTitle: './src/components/PageTitle.astro', Footer: './src/components/Footer.astro', Hero: './src/components/Hero.astro' },
      // Page changes: keep the old page until the new one is read to the end, then swap at once
      // (no half-drawn page). The swap itself has no animation; see site.css.
      head: [
        { tag: 'link', attrs: { rel: 'expect', href: '#lt-page-end', blocking: 'render' } },
        // Pretendard (OFL-1.1), self-hosted dynamic subset: only the pieces a page's characters need are downloaded
        { tag: 'link', attrs: { rel: 'stylesheet', href: base + '/fonts/pretendard/pretendardvariable-dynamic-subset.css' } },
        { tag: 'link', attrs: { rel: 'stylesheet', href: base + '/fonts/pretendard/latin.css' } },
        // share card (X, Slack, Discord, ...): an absolute URL; made from brand/og/og.html by brand/og/render.sh
        { tag: 'meta', attrs: { property: 'og:image', content: `${site}${base}/og.png` } },
        { tag: 'meta', attrs: { property: 'og:image:width', content: '1200' } },
        { tag: 'meta', attrs: { property: 'og:image:height', content: '630' } },
        { tag: 'meta', attrs: { property: 'og:image:alt', content: 'leaktrail: find the line that keeps your screen alive. A leak path from the GC roots to App.tsx:66.' } },
        { tag: 'meta', attrs: { name: 'twitter:image', content: `${site}${base}/og.png` } },
      ],
      plugins: [starlightLlmsTxt({ projectName: 'leaktrail', description: 'Memory leak detection for React Native development builds (Hermes, Metro). A CLI with a live dashboard, heap-snapshot confirmation with file:line, an E2E wrapper and an MCP server. Install: npm i -D leaktrail.' })],
      expressiveCode: { defaultProps: { frame: 'none' } },
      lastUpdated: false,
      pagination: true,
      sidebar: [
        { label: 'Getting started', translations: { ko: '시작하기', ja: 'はじめに', 'zh-CN': '入门' }, items: [{ autogenerate: { directory: 'getting-started' } }] },
        { label: 'Guides', translations: { ko: '가이드', ja: 'ガイド', 'zh-CN': '指南' }, items: [{ autogenerate: { directory: 'guides' } }] },
        { label: 'E2E tests', translations: { ko: 'E2E 테스트', ja: 'E2E テスト', 'zh-CN': 'E2E 测试' }, items: [{ autogenerate: { directory: 'e2e' } }] },
        { label: 'Reference', translations: { ko: '레퍼런스', ja: 'リファレンス', 'zh-CN': '参考' }, items: [{ autogenerate: { directory: 'reference' } }] },
        { label: 'Concepts', translations: { ko: '개념', ja: 'コンセプト', 'zh-CN': '概念' }, items: [{ autogenerate: { directory: 'concepts' } }] },
        { label: 'Help', translations: { ko: '도움말', ja: 'ヘルプ', 'zh-CN': '帮助' }, items: [{ autogenerate: { directory: 'help' } }] },
        { label: 'Contributing', translations: { ko: '기여하기', ja: 'コントリビュート', 'zh-CN': '参与贡献' }, items: [{ autogenerate: { directory: 'contributing' } }] },
      ],
    }),
  ],
});
