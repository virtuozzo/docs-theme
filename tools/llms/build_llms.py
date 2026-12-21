#!/usr/bin/env python3
"""Agent-readable output from a built Hugo docs site: markdown copies of the pages and llms.txt indexes.

Reads a built site (the Hugo `public/` folder) and writes:
  <out>/<page>.md             one markdown copy per page (page URL without the trailing slash + .md)
  <out>/llms.txt              root index: the guides and top-level pages
  <out>/<guide>/llms.txt      per-guide index: every page in menu order, with its description
  <out>/<section>/llms.txt    per-section index, when a guide index would be larger than --max-index-kb
  <out>/<guide>/llms-full.txt every page of the guide in one file, in menu order (not for a guide
                              larger than --max-bundle-kb, nor with --no-bundles)

Pages come from the rendered HTML, so every shortcode is already expanded.
Titles and descriptions come from index.json, the hierarchy from the sidebar menu.
English pages only: the locale pages have their own index.json and are not read.

Password-protected pages are left out: they get no copy and are not named in any index or
llms-full.txt, which are served without a password. Such a page is one whose URL name starts
with "private-", or one the theme marks with <meta name="private-page"> (private: true).

A site with doc sets (params.docSets, the tabs under the header) has one sidebar menu per set:
the root index then has one heading per set, with the guides of that set under it.

Usage:
  python3 build_llms.py --public <repo>/public --out <repo>/public \
      --base-url https://www.virtuozzo.com/my-docs/ [--report failures.txt] [--hook hook.py]

--hook is for markup that only one site has (a generated API reference, for example): a Python
file with a function prepare(content, doc, key), called for every page before the conversion.
content is the lxml element of the article, to be changed in place into plain HTML (headings,
paragraphs, lists, <pre class="LANG"><code>); doc is the whole page; key is the page path.
The file may also name files for the root index, such as an API contract:
  LINKS = [(heading, title, path under the docs root, description)]
A link goes first under its heading (the name of a doc set, or a heading of its own).

--out can be the public folder itself: the deploy workflows write the copies next to the pages.
Pages that fail to convert are skipped and listed in --report (never written into --out).
Re-run to continue: pages that already have a .md are skipped (use --force to redo).
Requires: python3 with lxml, and pandoc.
"""
import argparse, glob, importlib.util, json, os, re, subprocess, sys, time
from urllib.parse import urljoin, urlsplit
from multiprocessing import Pool
import lxml.html

BR = 'ZZBRZZ'          # line break inside a table cell, replaced by <br> at the end
RAW = 'ZZRAWTABLE%dZZ'  # placeholder for a table kept as HTML (merged cells)
BLOCKS = ('p', 'div', 'dt', 'dd', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li')
CFG = {}
HOOK = []


def by_class(root, name):
    return root.xpath('.//*[contains(concat(" ",normalize-space(@class)," ")," %s ")]' % name)


def replace(old, new):
    new.tail = old.tail
    old.getparent().replace(old, new)


def label(parent, text):
    """Insert a bold one-line label as the first child of parent."""
    p = parent.makeelement('p')
    b = parent.makeelement('strong')
    b.text = text
    p.append(b)
    p.tail, parent.text = parent.text, None
    parent.insert(0, p)


def fix_url(url, page):
    """Build-time URL -> published URL; links to doc pages point to their .md copy."""
    bb = CFG['build_base']
    if not url or url.startswith(('#', 'mailto:', 'data:', 'tel:')):
        return url
    url = urljoin(page, url)
    if not url.startswith(bb):
        return url
    rel, _, frag = url[len(bb):].partition('#')
    frag = '#' + frag if frag else ''
    key = rel.strip('/')
    if key in CFG['pages']:
        return CFG['base'] + key + '.md' + frag
    return CFG['base'] + rel + frag


def flatten_cell(cell):
    """Make a table cell single-line so the table can be a markdown pipe table."""
    for pre in cell.xpath('.//pre'):
        span = cell.makeelement('span')
        span.text = BR
        for line in pre.text_content().strip('\n').split('\n'):
            code = cell.makeelement('code')
            code.text, code.tail = line, BR
            span.append(code)
        replace(pre, span)
    for br in cell.xpath('.//br'):
        span = cell.makeelement('span')
        span.text = BR
        replace(br, span)
    for li in cell.xpath('.//li'):
        par = li.getparent()
        prefix = '%d. ' % (par.xpath('./li').index(li) + 1) if par.tag == 'ol' else '- '
        li.text = prefix + (li.text or '')
    for e in [e for e in cell.iterdescendants() if e.tag in BLOCKS]:
        e.text = BR + (e.text or '')
        e.tail = BR + (e.tail or '')
    for e in [e for e in cell.iterdescendants() if e.tag in BLOCKS + ('ul', 'ol', 'dl')]:
        e.drop_tag()


def raw_table(table):
    for e in table.iter():
        if not isinstance(e.tag, str):
            continue
        for k in list(e.attrib):
            if k not in ('rowspan', 'colspan', 'href', 'src', 'alt'):
                del e.attrib[k]
    html = lxml.html.tostring(table, encoding='unicode', with_tail=False)
    return re.sub(r'\n\s*\n+', '\n', html).strip()


def compact_tables(md):
    """Drop the column padding pandoc adds to pipe tables (outside code blocks and inline code)."""
    out, in_code = [], False
    for line in md.split('\n'):
        if re.match(r'\s*```', line):
            in_code = not in_code
        elif not in_code and line.startswith('|'):
            if re.match(r'^\|[ :|-]+\|$', line):
                line = re.sub(r'-{3,}', '---', line)
            parts = line.split('`')
            parts[::2] = [re.sub(r'[ \t]{2,}', ' ', x) for x in parts[::2]]
            line = '`'.join(parts)
        out.append(line)
    return '\n'.join(out)


def to_markdown(content, title, page_url, build_url):
    for e in content.xpath('.//script|.//style|.//button'):
        e.drop_tree()
    for name in ('tabs-header', 'code-block-toolbar', 'page-feedback'):
        for e in by_class(content, name):
            e.drop_tree()
    # code blocks: take the untouched source the theme keeps for the Copy button
    for blk in by_class(content, 'code-block'):
        src = blk.xpath('.//textarea')
        code = blk.xpath('.//code')
        text = src[0].text_content() if src else (code[0].text_content() if code else '')
        lang = (code[0].get('data-lang') if code else '') or 'text'
        pre = content.makeelement('pre', {'class': lang})
        c = content.makeelement('code')
        c.text = text
        pre.append(c)
        replace(blk, pre)
    for hl in by_class(content, 'highlight'):
        code = hl.xpath('.//code')
        if code:
            pre = content.makeelement('pre', {'class': code[0].get('data-lang') or 'text'})
            c = content.makeelement('code')
            c.text = code[0].text_content()
            pre.append(c)
            replace(hl, pre)
    # tabs: every tab stays, each under its title
    for panel in by_class(content, 'tab-panel'):
        if panel.get('data-tab-title'):
            label(panel, panel.get('data-tab-title'))
    # note / tip
    for name, text in (('warning-block', 'Note'), ('notify-block', 'Tip')):
        for e in by_class(content, name):
            e.tag = 'blockquote'
            e.attrib.clear()
            label(e, text)
    # accordion: title in bold, body always visible
    for e in by_class(content, 'hwrap'):
        e.tag = 'p'
        t = (e.text_content() or '').strip()
        for ch in list(e):
            e.remove(ch)
        e.text = None
        b = content.makeelement('strong')
        b.text = t
        e.append(b)
    for e in by_class(content, 'imagePopup'):
        e.drop_tag()
    for a in content.xpath('.//a[@href]'):
        a.set('href', fix_url(a.get('href'), build_url))
    for img in content.xpath('.//img[@src]'):
        img.set('src', fix_url(img.get('src'), build_url))
        for k in ('width', 'height', 'class', 'loading', 'style'):
            img.attrib.pop(k, None)
    raws = []
    for table in content.xpath('.//table'):
        if table.xpath('ancestor::table'):
            continue
        merged = table.xpath('.//*[(@rowspan and @rowspan!="1") or (@colspan and @colspan!="1")]')
        if merged or table.xpath('.//table'):
            p = content.makeelement('p')
            p.text = RAW % len(raws)
            raws.append(raw_table(table))
            replace(table, p)
        else:
            for cell in table.xpath('.//td|.//th'):
                flatten_cell(cell)
    html = lxml.html.tostring(content, encoding='unicode')
    r = subprocess.run(['pandoc', '-f', 'html', '-t', 'gfm-raw_html', '--wrap=none'],
                       input=html, capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.strip()[:300])
    md = r.stdout
    md = re.sub(r'^((?:>[ \t]?|[ \t])*)``` ?([\w+-]+)[ \t]*$', r'\1```\2', md, flags=re.M)
    md = re.sub(r'^(\s*\d+)\\\. ', r'\1. ', md, flags=re.M)      # "1\. Go to" -> "1. Go to"
    md = md.replace(' \\> ', ' > ')                                # "Compute \> Nodes"
    md = re.sub(r'(?:[ \t]*%s[ \t]*)+' % BR, BR, md)
    md = re.sub(r'\|[ \t]*%s' % BR, '| ', md)
    md = re.sub(r'%s[ \t]*\|' % BR, ' |', md)
    md = re.sub(r'((?:^|%s|\| )(?:- |\d+\. ))%s' % (BR, BR), r'\1', md, flags=re.M)
    md = md.replace(BR, '<br>')
    for i, t in enumerate(raws):
        md = md.replace(RAW % i, t)
    md = '\n'.join(l.rstrip() if not l.endswith('  ') else l for l in md.split('\n'))
    md = compact_tables(md)
    md = re.sub(r'^[ \t]+(!\[)', r'\1', md, flags=re.M)
    md = re.sub(r'\n{3,}', '\n\n', md).strip() + '\n'
    head = '> Source: %s\n> Documentation: %s\n> Documentation index: %sllms.txt\n' % (page_url, CFG['name'], CFG['base'])
    m = re.search(r'^# .*$', md, flags=re.M)
    if m and m.start() < 200:
        md = md[:m.end()] + '\n\n' + head + '\n' + md[m.end():].lstrip('\n')
    else:
        md = '# %s\n\n%s\n%s' % (title, head, md)
    return md


def load_hook(path):
    spec = importlib.util.spec_from_file_location('llms_hook', path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def init_worker(cfg):
    """The settings and the hook of a worker process. They are passed, not inherited: macOS and
    Windows start every worker as a new process, where the globals set in main() do not exist."""
    CFG.update(cfg)
    HOOK[:] = [load_hook(cfg['hook']).prepare] if cfg.get('hook') else []


def content_block(doc):
    """The article: the block with the class "content" (a site layout may add its own classes)."""
    found = doc.xpath('//main//div[contains(concat(" ",normalize-space(@class)," ")," content ")]') \
        or doc.xpath('//div[contains(concat(" ",normalize-space(@class)," ")," content ")]')
    return found[0] if found else None


PRIVATE = 'private page'   # what convert() answers for a page the theme marks as password-protected
EMPTY = 'no text'          # ... and for a page with nothing but its title (a menu entry the web server redirects elsewhere)


def is_private(key):
    """A password-protected page by its URL: the web server asks for a password for /private-*."""
    return bool(key) and key.rsplit('/', 1)[-1].startswith('private-')


def has_text(md):
    """Anything besides the title and the Source/Documentation lines that convert() puts on top."""
    rest = re.sub(r'^# .*$', '', md, count=1, flags=re.M)
    rest = re.sub(r'^> (Source|Documentation|Documentation index): .*$', '', rest, flags=re.M)
    return bool(rest.strip())


def without_empty_sections(lines):
    """The index without "## " headings that have nothing under them (a site with no guides, for example)."""
    out = []
    for line in lines:
        if line.startswith('## ') and out and any(l.startswith('## ') for l in out):
            last = max(i for i, l in enumerate(out) if l.startswith('## '))
            if not any(l.strip() for l in out[last + 1:]):
                del out[last:]
        out.append(line)
    last = max((i for i, l in enumerate(out) if l.startswith('## ')), default=None)
    if last is not None and not any(l.strip() for l in out[last + 1:]):
        del out[last:]
    while out and not out[-1].strip():
        out.pop()
    return out


def without_empty(items, empty):
    """The menu without the entries of pages that have no text and no entries under them."""
    out = []
    for it in items:
        children = without_empty(it['children'], empty)
        if it['key'] in empty and not children:
            continue
        out.append(dict(it, children=children))
    return out


def without_private(items, private):
    """The menu without the entries of private pages; the entries under such a page take its place."""
    out = []
    for it in items:
        children = without_private(it['children'], private)
        if it['key'] in private:
            out += children
        else:
            out.append(dict(it, children=children))
    return out


def convert(key):
    src = os.path.join(CFG['public'], key, 'index.html') if key else os.path.join(CFG['public'], 'index.html')
    dst = os.path.join(CFG['out'], key + '.md')
    try:
        doc = lxml.html.fromstring(open(src, encoding='utf-8').read())
        if doc.xpath('//meta[@name="private-page"]'):
            return key, PRIVATE
        content = content_block(doc)
        if content is None:
            return key, 'no content block'
        for prepare in HOOK:
            prepare(content, doc, key)
        info = CFG['pages'].get(key) or {}
        title = info.get('title') or (doc.findtext('.//title') or key).split(' | ')[0]
        md = to_markdown(content, title, CFG['base'] + key + '/', CFG['build_base'] + key + '/')
        if not has_text(md):
            return key, EMPTY
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        with open(dst, 'w', encoding='utf-8') as f:
            f.write(md)
        return key, None
    except Exception as e:  # keep going, report at the end
        return key, '%s: %s' % (type(e).__name__, e)


def parse_menu(ul, build_base):
    items = []
    for li in ul.xpath('./li'):
        a = li.xpath('./span//a|./a')
        if not a:
            continue
        href = a[0].get('href') or ''
        key = href[len(build_base):].split('#')[0].strip('/') if href.startswith(build_base) else None
        sub = li.xpath('./ul')
        items.append({'title': ' '.join(a[0].text_content().split()), 'key': key,
                      'children': parse_menu(sub[0], build_base) if sub else []})
    return items


def menu_from_json(nodes, build_base):
    """The whole menu tree the theme publishes as menu/<lang>.<hash>.json (t title, h href, k children)."""
    items = []
    for n in nodes:
        href = n.get('h') or ''
        key = href[len(build_base):].split('#')[0].strip('/') if href.startswith(build_base) else None
        title = ' '.join(lxml.html.fromstring('<span>%s</span>' % (n.get('t') or '')).text_content().split())
        items.append({'title': title, 'key': key, 'children': menu_from_json(n.get('k') or [], build_base)})
    return items


def page_key(href, build_base):
    return href[len(build_base):].split('#')[0].strip('/') if (href or '').startswith(build_base) else None


def load_menus(public, home, build_base, lang):
    """The sidebar menus as [(set title or None, set page key or None, items)].
    A site with doc sets has one menu per set (menu/<lang>-<set id>.<hash>.json) and the row of
    tabs that names them; any other site has one menu and the single entry (None, None, items)."""
    def from_file(pattern):
        files = sorted(glob.glob(os.path.join(public, 'menu', pattern)))
        return menu_from_json(json.load(open(files[0], encoding='utf-8')), build_base) if files else None

    sets = []
    tabs = home.xpath('(//nav[contains(concat(" ",normalize-space(@class)," ")," doc-sets ")])[1]//a[@data-doc-set]')
    for a in tabs:
        items = from_file('%s-%s.*.json' % (lang, a.get('data-doc-set')))
        if items is not None:   # a set that only another language has is a tab without a menu here
            sets.append((' '.join(a.text_content().split()), page_key(a.get('href'), build_base), items))
    if sets:
        return sets
    items = from_file('%s.*.json' % lang)   # current theme: the whole tree is in menu/<lang>.<hash>.json
    if items is None:                       # older theme: the whole menu is in every page
        items = parse_menu(home.xpath('//aside//ul[contains(@class,"menu-level-1")]')[0], build_base)
    return [(None, None, items)]


def detect_version(public, pages):
    """Version from a page title such as "Adding compute nodes | Infrastructure Docs 8.0"."""
    for k in sorted(pages):
        p = os.path.join(public, k, 'index.html')
        if os.path.exists(p):
            m = re.search(r'<title>[^<]*?(\d+\.\d+(?:\.\d+)?)\s*</title>', open(p, encoding='utf-8').read(20000))
            return m.group(1) if m else ''
    return ''


def walk(items):
    for it in items:
        yield it
        yield from walk(it['children'])


def bullets(items, pages, base, depth=0, extra=None):
    out = []
    for it in items:
        if it['key'] is not None:
            desc = (pages.get(it['key']) or {}).get('description')
            out.append('%s- [%s](%s%s.md)%s' % ('  ' * depth, it['title'], base, it['key'], ': ' + desc.strip() if desc else ''))
        else:
            out.append('%s- %s' % ('  ' * depth, it['title']))
        for k in (extra or {}).get(it['key'], []):
            out.append('%s- [%s](%s%s.md)' % ('  ' * (depth + 1), pages[k]['title'], base, k))
        out += bullets(it['children'], pages, base, depth + 1, extra)
    return out


def count_pages(items, extra):
    return sum(1 + len(extra.get(it['key'], [])) for it in walk(items) if it['key'])


def section_bullets(items, pages, base, extra, out, name, parent, limit, depth=0):
    """Index lines for items. When they are larger than limit bytes, every item that has
    children of its own gets its own <out>/<key>/llms.txt, and the lines link to it instead
    of listing its pages. parent = (title, llms.txt URL) of the index these lines go into."""
    lines = bullets(items, pages, base, depth, extra)
    if not limit or len('\n'.join(lines).encode('utf-8')) <= limit:
        return lines
    lines = []
    for it in items:
        if not it['key'] or not it['children']:
            lines += bullets([it], pages, base, depth, extra)
            continue
        lines += bullets([dict(it, children=[])], pages, base, depth, {})
        url = '%s%s/llms.txt' % (base, it['key'])
        lines.append('%s- [All pages in %s](%s): %d pages'
                     % ('  ' * (depth + 1), it['title'], url, count_pages([it], extra)))
        desc = (pages.get(it['key']) or {}).get('description')
        sub = ['# %s: %s' % (it['title'], name), '',
               '> %sPart of the [%s](%s).' % ((desc.strip() + ' ') if desc else '', parent[0], parent[1]), '',
               '- [%s](%s%s.md)' % (it['title'], base, it['key'])]
        sub += ['- [%s](%s%s.md)' % (pages[k]['title'], base, k) for k in extra.get(it['key'], [])]
        sub += section_bullets(it['children'], pages, base, extra, out, name, (it['title'], url), limit)
        os.makedirs(os.path.join(out, it['key']), exist_ok=True)
        with open(os.path.join(out, it['key'], 'llms.txt'), 'w', encoding='utf-8') as f:
            f.write('\n'.join(sub) + '\n')
    return lines


def write_bundle(out, base, guide, name, keys, limit):
    """<guide>/llms-full.txt: the markdown copies of the guide's pages, one after another.
    Returns the size in KB, or None for a guide larger than limit bytes: a file that no tool
    can take in at once is not written."""
    keys = list(dict.fromkeys(keys))
    head = ['# %s: %s' % (guide['title'], name), '',
            '> All %d pages of this guide in one file, in menu order. Each page starts with its title and source URL. '
            'Index of the pages: %s%s/llms.txt' % (len(keys), base, guide['key']), '']
    parts = [open(os.path.join(out, k + '.md'), encoding='utf-8').read().strip() for k in keys]
    text = '\n'.join(head) + '\n---\n\n' + '\n\n---\n\n'.join(parts) + '\n'
    target = os.path.join(out, guide['key'], 'llms-full.txt')
    if limit and len(text.encode('utf-8')) > limit:
        if os.path.exists(target):
            os.remove(target)
        return None
    with open(target, 'w', encoding='utf-8') as f:
        f.write(text)
    return max(1, round(len(text.encode('utf-8')) / 1024))


def guide_keys_in_order(guide, extra):
    keys = []
    for it in walk([guide]):
        if it['key']:
            keys.append(it['key'])
            keys += extra.get(it['key'], [])
    return keys


def linked_orphans(menu, pages, in_menu, out, base):
    """Pages that are not in the menu (single release notes, for example) but are linked from a
    menu page: list them under that page, in the order of the links."""
    orphans = {k for k in pages if k not in in_menu}
    extra = {}
    pat = re.compile(r'\]\(' + re.escape(base) + r'([^)#\s]+?)\.md[)#]')
    for it in walk(menu):
        p = os.path.join(out, (it['key'] or '') + '.md')
        if not orphans or not it['key'] or not os.path.exists(p):
            continue
        for o in pat.findall(open(p, encoding='utf-8').read()):
            if o in orphans:
                orphans.discard(o)
                extra.setdefault(it['key'], []).append(o)
    return extra


def other_versions(public, base):
    """llms.txt of the other versions of these docs, from the version switcher of the built home page.
    Only versions that have one: the default version (the site root) and those in params.indexedVersions,
    which the deploy workflows pass to Hugo as HUGO_PARAMS_INDEXEDVERSIONS ("9.0,")."""
    try:
        doc = lxml.html.fromstring(open(os.path.join(public, 'index.html'), encoding='utf-8').read())
    except OSError:
        return []
    indexed = {v.strip() for v in os.environ.get('HUGO_PARAMS_INDEXEDVERSIONS', '').split(',') if v.strip()}
    out, seen = [], set()
    for a in doc.xpath('//div[contains(concat(" ",normalize-space(@class)," ")," versions-list ")]//a[@href]'):
        label, href = a.text_content().strip(), a.get('href')
        href = href if href.endswith('/') else href + '/'
        if not label or href == base or href in seen:   # the switcher is on the page twice (desktop, mobile)
            continue
        seen.add(href)
        is_root = not href.rstrip('/').endswith('/' + label)
        if is_root or label in indexed:
            out.append('- [Version %s%s](%sllms.txt)' % (label, ' (default)' if is_root else '', href))
    return out


def site_description(base):
    """What the docs site is about (descriptions.json next to this script, keyed by the first path segment of base)."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'descriptions.json')
    try:
        with open(path, encoding='utf-8') as f:
            desc = json.load(f).get(urlsplit(base).path.strip('/').split('/')[0], '')
    except (OSError, ValueError):
        return ''
    return desc.strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--public', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--base-url', required=True)
    ap.add_argument('--only', nargs='*', default=[], help='convert only pages whose path starts with one of these')
    ap.add_argument('--budget', type=int, default=0, help='stop converting after this many seconds (re-run to continue)')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--version', default='', help='docs version; default: taken from a page title')
    ap.add_argument('--title', default='', help='site name for the indexes; default: og:site_name of the home page')
    ap.add_argument('--jobs', type=int, default=os.cpu_count() or 2)
    ap.add_argument('--report', default='', help='file to list the pages that failed to convert (outside --out)')
    ap.add_argument('--no-bundles', action='store_true', help='do not write <guide>/llms-full.txt')
    ap.add_argument('--max-bundle-kb', type=int, default=500,
                    help='no llms-full.txt for a guide larger than this; 0 = no limit')
    ap.add_argument('--hook', default='', help='Python file with prepare(content, doc, key) for site-specific markup')
    ap.add_argument('--lang', default='en', help='language code of the menu files; the pages of this language are at the root of --public')
    ap.add_argument('--max-index-kb', type=int, default=50,
                    help='split a guide index into section indexes above this size; 0 = never split')
    a = ap.parse_args()
    t0 = time.time()
    base = a.base_url.rstrip('/') + '/'
    index = json.load(open(os.path.join(a.public, 'index.json'), encoding='utf-8'))
    build_base = os.path.commonprefix([e['permalink'] for e in index])
    build_base = build_base[:build_base.rfind('/') + 1]
    pages = {e['permalink'][len(build_base):].strip('/'): {'title': e['title'], 'description': e.get('description')} for e in index}
    home = lxml.html.fromstring(open(os.path.join(a.public, 'index.html'), encoding='utf-8').read())
    sets = load_menus(a.public, home, build_base, a.lang)
    menu = [it for _, _, items in sets for it in items]
    version = a.version or detect_version(a.public, pages)
    site = a.title or (home.xpath('//meta[@property="og:site_name"]/@content') or ['Documentation'])[0]
    name = ' '.join(('%s %s' % (site, version)).split())
    for it in walk(menu):
        if it['key'] and it['key'] not in pages and os.path.exists(os.path.join(a.public, it['key'], 'index.html')):
            pages[it['key']] = {'title': it['title'], 'description': None}
    pages.pop('', None)
    # private pages are not converted, so that no link leads to a copy of one
    marked = re.compile(r'<meta name="?private-page')
    private = set()
    for k in pages:
        src = os.path.join(a.public, k, 'index.html')
        if is_private(k) or (os.path.exists(src) and marked.search(open(src, encoding='utf-8').read())):
            private.add(k)
    for k in private:
        del pages[k]
    private |= {it['key'] for it in walk(menu) if is_private(it['key'])} | {k for _, k, _ in sets if is_private(k)}
    CFG.update(public=a.public, out=a.out, base=base, build_base=build_base, pages=pages, name=name,
               hook=os.path.abspath(a.hook) if a.hook else '')
    links = {}
    if a.hook:   # loaded here too: a broken hook stops the export now, not once per page
        for heading, title, path, desc in getattr(load_hook(CFG['hook']), 'LINKS', []):
            if os.path.exists(os.path.join(a.public, path)):
                links.setdefault(heading, []).append('- [%s](%s%s)%s' % (title, base, path, ': ' + desc if desc else ''))
            else:
                print('  link skipped, no such file in --public: %s' % path)

    todo = sorted(k for k in pages if (not a.only or any(k.startswith(p) for p in a.only))
                  and os.path.exists(os.path.join(a.public, k, 'index.html'))
                  and (a.force or not os.path.exists(os.path.join(a.out, k + '.md'))))
    os.makedirs(a.out, exist_ok=True)
    done, failed, stopped, empty = 0, [], False, set()
    with Pool(a.jobs, initializer=init_worker, initargs=(dict(CFG),)) as pool:
        for key, err in pool.imap_unordered(convert, todo, chunksize=4):
            done += 1
            if err == PRIVATE:
                private.add(key)
            elif err == EMPTY:
                empty.add(key)
            elif err:
                failed.append((key, err))
            if a.budget and time.time() - t0 > a.budget:
                stopped = True
                pool.terminate()
                break
    if failed and a.report:
        with open(a.report, 'a', encoding='utf-8') as f:
            for key, err in failed:
                f.write('%s\t%s\n' % (key, err))

    # a private page is in no index, not even as a name; a copy of it left by an earlier run is removed
    for k in private:
        pages.pop(k, None)
        if os.path.exists(os.path.join(a.out, k + '.md')):
            os.remove(os.path.join(a.out, k + '.md'))
    # a page without text gets no copy and no entry; an entry with pages under it stays, as plain text
    for k in empty:
        pages.pop(k, None)
        if os.path.exists(os.path.join(a.out, k + '.md')):
            os.remove(os.path.join(a.out, k + '.md'))
    sets = [(t, None if k in private else k, without_empty(without_private(items, private), empty)) for t, k, items in sets]
    menu = [it for _, _, items in sets for it in items]
    # indexes list only pages that have a markdown copy: a failed or missing page stays out,
    # and its menu entry stays as plain text, so that no index links to a missing file
    for k in [k for k in pages if not os.path.exists(os.path.join(a.out, k + '.md'))]:
        del pages[k]
    for it in walk(menu):
        if it['key'] and it['key'] not in pages:
            it['key'] = None
    in_menu = {it['key'] for it in walk(menu) if it['key']}
    # the page a set's tab leads to is listed first under the set's heading, not as a page linked from another
    set_pages = {k for _, k, _ in sets if k in pages and k not in in_menu}
    in_menu |= set_pages
    extra = linked_orphans(menu, pages, in_menu, a.out, base)
    in_menu |= {k for v in extra.values() for k in v}
    root = ['# ' + name, '',
            '> %s Each guide below has its own index of pages. '
            'Every page is also available as markdown: take the page URL without the trailing slash and add `.md`.'
            % (site_description(base) or name + '.')]
    guide_keys = {g['key'] for g in menu if g['key'] and g['children']}
    for set_title, set_key, items in sets:
        root += ['', '## ' + (set_title or 'Guides'), '']
        root += links.pop(set_title or 'Guides', [])
        if set_key in set_pages:   # when it is not a guide itself
            root.append('- [%s](%s%s.md)' % (pages[set_key]['title'], base, set_key))
        singles = []
        for g in items:
            if g['key'] is None:
                continue
            if not g['children']:
                singles.append(g)
                continue
            n = count_pages([g], extra)
            desc = (pages.get(g['key']) or {}).get('description')
            lines = ['# %s: %s' % (g['title'], name), '',
                     '> %sPart of the [%s](%sllms.txt).' % ((desc.strip() + ' ') if desc else '', name, base), '',
                     '- [%s](%s%s.md)' % (g['title'], base, g['key'])]
            lines += ['- [%s](%s%s.md)' % (pages[k]['title'], base, k) for k in extra.get(g['key'], [])]
            lines += section_bullets(g['children'], pages, base, extra, a.out, name,
                                     (g['title'], '%s%s/llms.txt' % (base, g['key'])), a.max_index_kb * 1024)
            more = sorted((k for k in pages if k not in in_menu and k.split('/')[0] == g['key']), reverse=True)
            if more:
                lines += ['', '## More pages', '']
                lines += ['- [%s](%s%s.md)' % (pages[k]['title'], base, k) for k in more]
                n += len(more)
            os.makedirs(os.path.join(a.out, g['key']), exist_ok=True)
            one_file = ''
            kb = None if a.no_bundles else write_bundle(a.out, base, g, name, guide_keys_in_order(g, extra) + more,
                                                        a.max_bundle_kb * 1024)
            if kb:
                url = '%s%s/llms-full.txt' % (base, g['key'])
                lines[2] += ' All pages in one file: %s (%d KB).' % (url, kb)
                one_file = ', or [all in one file](%s) (%d KB)' % (url, kb)
            root.append('- [%s](%s%s/llms.txt): %d pages%s' % (g['title'], base, g['key'], n, one_file))
            with open(os.path.join(a.out, g['key'], 'llms.txt'), 'w', encoding='utf-8') as f:
                f.write('\n'.join(lines) + '\n')
        if set_title is None:
            last_singles = singles          # one menu: its single pages go under "Other pages", as before
        else:
            root += bullets(singles, pages, base, extra=extra)
            last_singles = []
    others = sorted(k for k in pages if k not in in_menu and k.split('/')[0] not in guide_keys)
    if last_singles or others:
        root += ['', '## Other pages', '']
        root += bullets(last_singles, pages, base)
        root += ['- [%s](%s%s.md)' % (pages[k]['title'], base, k) for k in others]
    # back to the site: the sitemap of this build and the llms.txt of the main site
    versions = other_versions(a.public, base)
    if versions:
        links.setdefault('Other versions', []).extend(versions)
    optional = []
    if os.path.exists(os.path.join(a.public, 'sitemap.xml')):
        optional.append('- [Sitemap](%ssitemap.xml): All pages of this documentation.' % base)
    origin = '%s://%s/' % urlsplit(base)[:2]
    optional.append('- [Virtuozzo website llms.txt](%sllms.txt): Products, solutions and other documentation.' % origin)
    links.setdefault('Optional', []).extend(optional)
    for heading, lines in links.items():   # links under a heading that no set has
        root += ['', '## ' + heading, ''] + lines
    root = without_empty_sections(root)
    with open(os.path.join(a.out, 'llms.txt'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(root) + '\n')
    left = len(todo) - done
    print('version %s | pages known %d | converted now %d | without text %d | failed %d | left %d%s | %.0fs'
          % (version, len(pages), done - len(failed) - len(private & set(todo)) - len(empty), len(empty), len(failed), left, ' (budget reached, re-run)' if stopped else '', time.time() - t0))
    gha = os.environ.get('GITHUB_ACTIONS') == 'true'
    for key, err in failed[:10]:
        print(('::warning::Markdown copy not created for %s: %s' if gha else '  FAILED %s %s') % (key, err))
    if len(failed) > 10:
        print('  ... and %d more%s' % (len(failed) - 10, (', see ' + a.report) if a.report else ''))


if __name__ == '__main__':
    main()
