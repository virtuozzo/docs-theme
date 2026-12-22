# Virtuozzo Documentation Common Themes

This repository contains the common [Hugo](https://gohugo.io/) themes for Virtuozzo documentation.

## Opt-in options

Everything below is off unless a site turns it on in its `config.yaml` under `params`. A site that
sets none of them is built as before. The details of each option are in the comment at the top of
the partial named in the last column (under `compose-master/layouts/partials/`).

| Option | What it does | Settings | Details |
|---|---|---|---|
| `docSets` | Splits the docs into sets (for example Guides, API, Release Notes), each with its own sidebar menu and a tab; a search starts in the page's set. | A list of `id`, `title`, `url`, `sections`, `hoist`. | `docsets/list.html` |
| `breadcrumbs` | The path to the page on one line above its title, ending with the page itself (not a link). | `true`. | `breadcrumbs.html` |
| `wideLayout` | On a wide screen the page grows from 1280px to 1680px. | `true`, or `pageToc: true` for the "On this page" column from 1660px. | `wide/settings.html` |
| `portalLayout` | Another shell: a full-height sidebar with the logo, one list of the products and the versions, the search button and the menu; a top bar with the doc set tabs, the links to the site, the language list and the theme switch; no header and no banner. The search is a dialog (Ctrl+K) that suggests pages by title while a query is typed; Enter opens the search page. "On this page" from 1280px (API pages: 1440px). Below 900px the sidebar opens over the page. | `true`, or `product` (the name under the logo), `docs` (the list of all documentations: `true` for `data/docs_list.yaml`, or a list of `title`, `url`). | `portal/settings.html` |
| `markdownCopies` | "Copy as Markdown" and "View as Markdown" at the top right of a page, on the line of the breadcrumbs. Turn it on only for a site whose deploy runs `tools/llms`, which makes the copies. | `true` | `page-actions.html`, `markdown-copy.html` |
| `sidebarLinks` | Fixed entries under the sidebar menu. | A list of `title`, `url`, `id`, `sets`, `external`. | `sidebar/links.html` |
| `releaseNotes` | Shows the release notes section in the sidebar as two rows: the newest release, and "All releases". | The section's menu identifier, or `section`, `title`, `latestIcon`, `allIcon`. | `sidebar/release-notes.html` |
| `sidebarHeadings` | The current page's headings under its item in the sidebar. | `true`; with `sidebarHeadingsDepth`, `sidebarHeadingsSkip`. | `sidebar/headings.html` |
| `apiReference` | Settings of API reference pages. The pages opt in one by one with `layout: api` in their front matter; a site generates them from its OpenAPI schema. | `tryIt`, `languages` (`curl`, `python`, `javascript`, `typescript`, `php`, `go`, `java`, `ruby`, `rust`). | `_default/api.html` (under `layouts/`), `api/settings.html` |

How an option is written and turned off is the same for all of them (`option.html`):

```yaml
params:
  wideLayout: true        # on, with the defaults
  wideLayout:             # on, with settings
    pageToc: true
    enabled: false        # ...or off, with the settings kept
```

For one build, from the environment: `HUGO_PARAMS_BREADCRUMBS=false` for an option written as a
value, `HUGO_PARAMS_WIDELAYOUT_ENABLED=false` for one written with settings, and
`HUGO_PARAMS_APIREFERENCE_TRYIT=false` for one setting.

A page can also set, in its front matter: `pageToc: false` (no "On this page" column),
`sidebarHeadings: false`, and in its menu entry `params.img` (icon of a top-level entry),
`params.expanded: true` (always open), `params.class` (a class on the entry), `params.latest: true`
(the newest release, for `releaseNotes`).

Texts of the theme are translated in `compose-master/i18n/<language>.yaml`; `en.yaml` lists the keys.
