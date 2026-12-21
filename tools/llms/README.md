# Markdown copies and llms.txt

Makes a built docs site readable for AI tools. `build_llms.py` reads the Hugo `public/` folder and writes next to the pages:

- `<page>.md`: a markdown copy of every English page (the page URL without the trailing slash, plus `.md`). It holds only the article, and its links point to the markdown copies of other pages.
- `llms.txt`: the root index, which lists the guides.
- `<guide>/llms.txt`: the pages of a guide in menu order, with their descriptions. An index larger than 50 KB is split into section indexes.
- `<guide>/llms-full.txt`: every page of the guide in one file, in menu order. Not written for a guide larger than 500 KB (`--max-bundle-kb`).

Every copy starts with its title, the source URL, the name of the documentation with its version, and a link to the root index.

Password-protected pages are left out: a page whose URL name starts with `private-`, or one with `private: true` in its front matter, gets no copy and is not named in any index or `llms-full.txt`. Those files are served without a password.

On a site with doc sets (`params.docSets`), the root index has one heading per set.

## Serving

The theme's `index.htaccess` serves `.md` and `.txt` files as `text/plain; charset=utf-8`, and sends `X-Robots-Tag: noindex` for the `.md` copies and `llms-full.txt`: they duplicate the HTML pages, so search engines must not index them. The `llms.txt` indexes stay indexable.

## In a deploy workflow

After the Hugo build and before the site is packed:

```yaml
- name: Markdown copies and llms.txt
  continue-on-error: true
  uses: ./themes/tools/llms
  with:
    base-url: ${{ env.BASE_URL }}${{ env.REPO_NAME }}/
```

The action needs a Linux amd64 runner: it downloads pandoc and installs lxml into its own Python environment. If it fails, the workflow shows a warning and the docs are deployed without the markdown copies.

| Input | Default | Meaning |
|---|---|---|
| `base-url` | empty | Published URL of the build, with the docs path. Empty: only set up the `llms-export` command. |
| `public` | `public` | Folder of the built site. |
| `hook` | empty | Python file for markup that only this site has. See below. |
| `pandoc-version` | `3.6.4` | pandoc release to download. |
| `pandoc-sha256` | checksum of 3.6.4 | SHA-256 of the pandoc archive; the download is refused on a mismatch. Change it together with `pandoc-version`. |

A workflow that builds several versions in one step calls the action without `base-url` before that step, and then runs the command after each Hugo build:

```bash
llms-export "https://www.virtuozzo.com/my-docs/8.1/"          # public/
llms-export "https://www.virtuozzo.com/my-docs/" some/folder
```

Export only the versions that search engines may index (the default version on production): the copies of old versions would compete with the current ones.

## Site description

The quote under the title of the root `llms.txt` says what the docs site is about. It comes from `descriptions.json` in this folder, keyed by the first path segment of the site URL (`infrastructure-docs`, `cdn-docs`, ...). A new docs site gets a line there; without one the quote only repeats the site name.

## Other versions

The root `llms.txt` of a versioned site links to the `llms.txt` of its other versions (section "Other versions"). The list comes from the version switcher of the built home page; only versions that have an `llms.txt` are linked: the default version (the site root) and the versions in `params.indexedVersions`, which the deploy workflows pass to Hugo as `HUGO_PARAMS_INDEXEDVERSIONS`. Run `llms-export` in the same step where that variable is exported.

## Locally

Requires Python 3 with lxml, and pandoc.

```bash
hugo -d /tmp/site
python3 themes/tools/llms/build_llms.py --public /tmp/site --out /tmp/site-md \
    --base-url https://www.virtuozzo.com/my-docs/ --report /tmp/failures.txt
```

A page that fails to convert is skipped, listed in the report, and left out of the indexes. Run the script with `--help` for the other options.

## Site-specific markup: the hook

The script knows the theme's markup: code blocks, tabs, notes, accordions, tables, image pop-ups. A site whose layouts add markup of their own (a generated API reference, for example) passes a hook: a Python file with one function, called for every page before the conversion.

```python
def prepare(content, doc, key):
    """content: the lxml element of the article, to be changed in place into plain HTML
    (headings, paragraphs, lists, <pre class="LANG"><code>); doc: the whole page; key: the page path."""
```

The same file can name files for the root index, such as an API contract. A link goes first under its heading, which is the name of a doc set or a heading of its own. A path that is not in the built site is skipped.

```python
LINKS = [
    # heading, title, path under the docs root, description
    ('API', 'OpenAPI document', 'api/openapi.json', 'The API contract as one OpenAPI 3.1 document'),
]
```
