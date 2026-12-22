/*
 * Docs sidebar: menu, version and language switchers, mobile panel. No jQuery.
 *
 * The page holds the top level of the menu and the branch of the current page
 * (layouts/partials/sidebar/branch.html). The whole tree is in menu.json
 * (data-menu of .aside-menu-wrapp); an item whose children are not in the page has
 * data-id ("3.1.4": positions from the top), and its children are rendered from
 * menu.json when it is opened. renderItem() builds the same markup as
 * layouts/partials/sidebar/item.html.
 */
// Leading semicolon: this file is concatenated after others in js/bundle.js.
;(function () {
    'use strict';

    var SLIDE_MS = 200;

    function ready(fn) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', fn);
        } else {
            fn();
        }
    }

    // ---- menu.json -------------------------------------------------------

    var menuPromise = null;

    function loadMenu(wrap) {
        if (!menuPromise) {
            var url = wrap.getAttribute('data-menu');
            menuPromise = url
                ? fetch(url, {credentials: 'same-origin'}).then(function (response) {
                    if (!response.ok) {
                        throw new Error('menu.json: HTTP ' + response.status);
                    }
                    return response.json();
                })
                : Promise.reject(new Error('menu.json: no data-menu'));
            // A failed load may be retried on the next click.
            menuPromise.catch(function () {
                menuPromise = null;
            });
        }
        return menuPromise;
    }

    // "3.1.4" -> tree[3].k[1].k[4]
    function findNode(tree, id) {
        var node = null;
        var level = tree;
        var parts = id.split('.');
        for (var i = 0; i < parts.length; i++) {
            node = level && level[Number(parts[i])];
            if (!node) {
                return null;
            }
            level = node.k;
        }
        return node;
    }

    // ---- rendering (same markup as sidebar/item.html and sidebar/branch.html) ----

    function isCurrent(href) {
        try {
            var url = new URL(href, window.location.href);
            return url.origin === window.location.origin && url.pathname === window.location.pathname;
        } catch (e) {
            return false;
        }
    }

    function renderItem(node, id, level) {
        var li = document.createElement('li');
        if (node.c) {
            li.className = node.c;
        }
        if (node.k && node.k.length) {
            li.setAttribute('data-id', id);
        }
        // A page listed in the menu more than once is marked in every place, as in the page.
        if (node.h && isCurrent(node.h)) {
            li.classList.add('current-page');
        }

        var item = document.createElement('span');
        item.className = 'aside-menu-item';

        if (node.i) {
            var img = document.createElement('img');
            img.src = node.i.s;
            img.width = node.i.w;
            img.height = node.i.h;
            img.alt = '';
            img.loading = 'lazy';
            item.appendChild(img);
        }

        if (node.h) {
            var a = document.createElement('a');
            a.href = node.h;
            if (node.x) {
                a.target = '_blank';
            }
            if (node.r) {
                a.rel = 'noopener';
            }
            // Titles come from this site's own front matter and may hold markup, as in the page.
            a.innerHTML = node.t;
            item.appendChild(a);
            if (node.p) {
                var pdf = document.createElement('a');
                pdf.href = node.p;
                pdf.className = 'menu-pdf';
                item.appendChild(pdf);
            }
        } else {
            var label = document.createElement('span');
            label.textContent = node.t;
            item.appendChild(label);
        }

        li.appendChild(item);
        return li;
    }

    function renderList(nodes, parentId, level) {
        var ul = document.createElement('ul');
        ul.className = 'menu-level-' + level;
        nodes.forEach(function (node, index) {
            ul.appendChild(renderItem(node, parentId + '.' + index, level));
        });
        return ul;
    }

    // Another menu in the place of the page's own: the search page, which belongs to no doc set,
    // shows the menu of the set its results are narrowed to (search.js).
    window.docsSidebar = {
        showMenu: function (url) {
            var wrap = document.querySelector('.aside-menu-wrapp');
            if (!wrap || !url || wrap.getAttribute('data-menu') === url) {
                return;
            }
            wrap.setAttribute('data-menu', url);
            menuPromise = null;
            loadMenu(wrap).then(function (tree) {
                var ul = document.createElement('ul');
                ul.className = 'menu-level-1';
                tree.forEach(function (node, index) {
                    ul.appendChild(renderItem(node, String(index), 1));
                });
                var old = wrap.querySelector(':scope > ul');
                if (old) {
                    wrap.replaceChild(ul, old);
                } else {
                    wrap.appendChild(ul);
                }
                wrap.scrollTop = 0;
            }).catch(function () {});
        }
    };

    function levelOf(li) {
        var ul = li.parentElement;
        var match = ul && /(?:^|\s)menu-level-(\d+)(?:\s|$)/.exec(ul.className);
        return match ? Number(match[1]) : 1;
    }

    function childList(li) {
        for (var el = li.firstElementChild; el; el = el.nextElementSibling) {
            if (el.tagName === 'UL') {
                return el;
            }
        }
        return null;
    }

    // ---- opening and closing ---------------------------------------------

    function animateHeight(el, from, to, done) {
        if (!el.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            done();
            return;
        }
        el.style.overflow = 'hidden';
        var animation = el.animate([{height: from + 'px'}, {height: to + 'px'}], {duration: SLIDE_MS, easing: 'ease'});
        animation.onfinish = animation.oncancel = function () {
            el.style.overflow = '';
            done();
        };
    }

    function open(li, ul) {
        li.classList.add('expanded');
        animateHeight(ul, 0, ul.scrollHeight, function () {});
    }

    function close(li, ul) {
        animateHeight(ul, ul.offsetHeight, 0, function () {
            li.classList.remove('expanded');
        });
    }

    // An item opened at the bottom of a list is scrolled into view, as the jQuery version did.
    function revealIfLast(wrap, li) {
        if (li !== li.parentElement.lastElementChild) {
            return;
        }
        setTimeout(function () {
            var overflow = li.getBoundingClientRect().bottom - wrap.getBoundingClientRect().bottom;
            if (overflow > 0) {
                wrap.scrollTo({top: wrap.scrollTop + overflow, behavior: 'smooth'});
            }
        }, SLIDE_MS + 100);
    }

    function toggle(wrap, li) {
        var ul = childList(li);
        if (ul) {
            if (li.classList.contains('expanded')) {
                close(li, ul);
            } else {
                open(li, ul);
                revealIfLast(wrap, li);
            }
            return;
        }

        var id = li.getAttribute('data-id');
        if (!id) {
            // No children: nothing to open (the jQuery version only toggled the class).
            li.classList.toggle('expanded');
            return;
        }

        li.classList.add('loading');
        loadMenu(wrap).then(function (tree) {
            li.classList.remove('loading');
            var node = findNode(tree, id);
            if (!node || !node.k || !node.k.length || childList(li)) {
                return;
            }
            ul = renderList(node.k, id, levelOf(li) + 1);
            li.appendChild(ul);
            open(li, ul);
            revealIfLast(wrap, li);
        }).catch(function () {
            li.classList.remove('loading');
            // Without menu.json the item's own page still leads to its children.
            var link = li.querySelector(':scope > .aside-menu-item > a[href]');
            if (link) {
                window.location.href = link.href;
            }
        });
    }

    function initMenu() {
        var wrap = document.querySelector('.aside-menu-wrapp');
        if (!wrap) {
            return;
        }

        wrap.addEventListener('click', function (event) {
            var item = event.target.closest('.aside-menu-item');
            if (!item || !wrap.contains(item) || event.target.closest('a')) {
                return;
            }
            toggle(wrap, item.parentElement);
        });

        // Load menu.json ahead of the first click, once the visitor turns to the menu.
        var prefetch = function () {
            loadMenu(wrap).catch(function () {});
            wrap.removeEventListener('pointerenter', prefetch);
            wrap.removeEventListener('focusin', prefetch);
            wrap.removeEventListener('touchstart', prefetch);
        };
        wrap.addEventListener('pointerenter', prefetch);
        wrap.addEventListener('focusin', prefetch);
        wrap.addEventListener('touchstart', prefetch, {passive: true});

        // The initial menu scroll is set by an inline script in sidebar.html, before the first paint.
        // The scroll is kept for the next page of the same menu (language and version).
        window.addEventListener('pagehide', function () {
            try {
                sessionStorage.setItem('docs-menu-scroll:' + (wrap.getAttribute('data-menu') || '').replace(/\.[0-9a-f]{32}\.json$/, ''), String(wrap.scrollTop));
            } catch (e) {}
        });
    }

    // ---- version and language switchers --------------------------------

    function initSwitchers() {
        var selectors = ['.versions', '.langs', '.portal-switch'];

        function setOpen(box, open) {
            box.classList.toggle('active', open);
            var current = box.querySelector('.current');
            if (current) { current.setAttribute('aria-expanded', open ? 'true' : 'false'); }
            // The product list of the portal layout opens with the whole list and the cursor in its filter
            var filter = box.querySelector('.portal-switch-filter');
            if (filter && open) {
                filter.value = '';
                filterProducts(filter);
                // (not on a phone, where the list is a sheet: the on-screen keyboard would cover it)
                if (window.innerWidth >= 600) { filter.focus({preventScroll: true}); }
            }
        }

        // The field above the product list (portal/brand.html) leaves the products that have its
        // text in their names; Enter opens the first of them.
        function filterProducts(filter) {
            var text = filter.value.trim().toLowerCase();
            var first = null;
            filter.parentNode.querySelectorAll('.portal-switch-products a').forEach(function (link) {
                var show = link.textContent.toLowerCase().indexOf(text) !== -1;
                link.hidden = !show;
                if (show && !first) { first = link; }
            });
            return first;
        }
        document.querySelectorAll('.portal-switch-filter').forEach(function (filter) {
            filter.addEventListener('input', function () { filterProducts(filter); });
            filter.addEventListener('keydown', function (event) {
                if (event.key !== 'Enter') { return; }
                event.preventDefault();
                var first = filterProducts(filter);
                if (first && filter.value.trim()) { first.click(); }
            });
        });

        selectors.forEach(function (selector) {
            document.querySelectorAll(selector + ' span').forEach(function (span) {
                var box = span.closest(selector);
                // The name that opens the list is a button for the keyboard and for assistive technology too
                if (span.classList.contains('current')) {
                    span.setAttribute('role', 'button');
                    span.setAttribute('tabindex', '0');
                    span.setAttribute('aria-haspopup', 'true');
                    span.setAttribute('aria-expanded', 'false');
                    span.addEventListener('keydown', function (event) {
                        if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setOpen(box, !box.classList.contains('active'));
                        }
                    });
                }
                span.addEventListener('click', function () {
                    setOpen(box, !box.classList.contains('active'));
                });
            });
            document.querySelectorAll(selector).forEach(function (box) {
                // On a phone the list of the portal layout is a sheet at the bottom of the window, over a
                // dimmed page (_portal.sass). The dimmed page is the box's own: a click on it closes the list.
                box.addEventListener('click', function (event) {
                    if (event.target === box) { setOpen(box, false); }
                });
                // The sheet is also closed by dragging it down: from its top, or from its list when
                // the list is at its start (otherwise the drag scrolls the list)
                var list = box.querySelector('.portal-switch-list, .langs-list');
                if (list && document.body.classList.contains('portal-layout')) {
                    dragToClose(list, 'y', function (event) {
                        if (window.innerWidth >= 600) { return false; }
                        var scrolled = event.target.closest('.portal-switch-products');
                        return !scrolled || scrolled.scrollTop <= 0;
                    }, function () { setOpen(box, false); });
                }
                box.addEventListener('keydown', function (event) {
                    if (event.key === 'Escape' && box.classList.contains('active')) {
                        setOpen(box, false);
                        var current = box.querySelector('.current');
                        if (current) { current.focus(); }
                    }
                });
            });
        });

        // The groups of links in the portal layout's top bar (portal/bar.html) open under the pointer
        // (_portal.sass); from the keyboard or by a tap, with their button, the same way as the lists above.
        document.querySelectorAll('.portal-links-group').forEach(function (group) {
            var button = group.querySelector('button');
            if (!button) { return; }
            group.classList.add('js');
            function set(open) {
                group.classList.toggle('open', open);
                button.setAttribute('aria-expanded', open ? 'true' : 'false');
            }
            set(false);
            button.addEventListener('click', function () { set(!group.classList.contains('open')); });
            group.addEventListener('focusout', function (event) {
                if (!group.contains(event.relatedTarget)) { set(false); }
            });
            group.addEventListener('keydown', function (event) {
                if (event.key === 'Escape' && group.classList.contains('open')) {
                    set(false);
                    button.focus();
                }
            });
        });

        // A click anywhere else closes them.
        document.addEventListener('click', function (event) {
            selectors.forEach(function (selector) {
                if (!event.target.closest(selector)) {
                    document.querySelectorAll(selector + '.active').forEach(function (el) {
                        setOpen(el, false);
                    });
                }
            });
        });
    }

    // ---- dragging a panel away ----------------------------------------------

    // A panel that a finger drags off the screen: the open menu to the left ('x'), a sheet at the
    // bottom of the window down ('y'). The panel follows the finger once the drag is clearly along
    // its axis; let go past a third of its size or 80px, or in a quick flick, it closes; otherwise
    // it returns. may(event) says whether a touch may start a drag.
    function dragToClose(panel, axis, may, close) {
        var start = null, moved = 0, dragging = false;
        function reset(animate) {
            panel.style.transition = animate ? 'transform .2s' : '';
            panel.style.transform = '';
            if (animate) { setTimeout(function () { panel.style.transition = ''; }, 220); }
        }
        panel.addEventListener('touchstart', function (event) {
            start = null;
            if (event.touches.length !== 1 || !may(event)) { return; }
            start = {x: event.touches[0].clientX, y: event.touches[0].clientY, time: Date.now()};
            moved = 0;
            dragging = false;
        }, {passive: true});
        panel.addEventListener('touchmove', function (event) {
            if (!start) { return; }
            var dx = event.touches[0].clientX - start.x, dy = event.touches[0].clientY - start.y;
            var along = axis === 'x' ? -dx : dy, across = axis === 'x' ? dy : dx;
            if (!dragging) {
                // Not yet a drag; a move across the axis is a scroll, and is left to the browser
                if (Math.abs(across) > 10 && Math.abs(across) > Math.abs(along)) { start = null; return; }
                if (along < 10) { return; }
                dragging = true;
            }
            moved = Math.max(0, along);
            panel.style.transition = 'none';
            panel.style.transform = axis === 'x' ? 'translateX(' + (-moved) + 'px)' : 'translateY(' + moved + 'px)';
        }, {passive: true});
        function end() {
            if (!start || !dragging) { start = null; return; }
            var size = axis === 'x' ? panel.offsetWidth : panel.offsetHeight;
            var quick = Date.now() - start.time < 300 && moved > 30;
            start = null;
            dragging = false;
            if (quick || moved > Math.min(80, size / 3)) {
                close();
                reset(false);
            } else {
                reset(true);
            }
        }
        panel.addEventListener('touchend', end);
        panel.addEventListener('touchcancel', end);
    }

    // ---- mobile panel ----------------------------------------------------

    var panelButton = null;

    function closePanel(refocus) {
        var wasOpen = document.body.classList.contains('menu-open');
        document.body.classList.remove('menu-open');
        document.querySelectorAll('.aside-mob').forEach(function (el) {
            el.classList.remove('aside-mob');
        });
        document.querySelectorAll('.sidebar-menu').forEach(function (el) {
            el.setAttribute('aria-expanded', 'false');
        });
        // Closed from the keyboard, the focus returns to the button that opened the menu
        if (wasOpen && refocus && panelButton) { panelButton.focus(); }
    }

    function initMobile() {
        document.querySelectorAll('.sidebar-menu').forEach(function (el) {
            el.setAttribute('aria-expanded', 'false');
        });

        document.addEventListener('click', function (event) {
            var button = event.target.closest('.sidebar-menu');
            if (button) {
                panelButton = button;
                button.setAttribute('aria-expanded', 'true');
                document.body.classList.add('menu-open');
                document.querySelectorAll('.aside').forEach(function (el) {
                    el.classList.add('aside-mob');
                });
                // The focus goes into the menu, which now covers the button
                var first = document.querySelector('.aside.aside-mob a[href], .aside.aside-mob button, .aside.aside-mob input:not([type="hidden"])');
                if (first) { first.focus({preventScroll: true}); }
                // The menu has a size only now: the inline script of sidebar.html scrolls it to the current page
                document.querySelectorAll('.aside-menu-wrapp').forEach(function (wrap) {
                    wrap.dispatchEvent(new Event('docs-menu-shown'));
                });
                return;
            }
            // Only a click on the backdrop itself, not on the menu inside it.
            var target = event.target;
            if (target.classList && (target.classList.contains('aside-mob') || target.classList.contains('hide-sidebar-menu'))) {
                closePanel();
            }
        });

        // The open menu is dragged away to the left (not while a list in it is open as a sheet)
        document.querySelectorAll('.aside .menu-items-wrap').forEach(function (panel) {
            dragToClose(panel, 'x', function (event) {
                return document.body.classList.contains('menu-open') && !event.target.closest('.portal-switch.active, .langs.active');
            }, function () { closePanel(); });
        });

        document.addEventListener('keydown', function (event) {
            if (!document.body.classList.contains('menu-open')) { return; }
            if (event.key === 'Escape') {
                closePanel(true);
            } else if ((event.key === 'Enter' || event.key === ' ') && event.target.classList &&
                       event.target.classList.contains('hide-sidebar-menu')) {
                event.preventDefault();
                closePanel(true);
            }
        });

        // Wider than the layout's phone menu, the panel has no reason to stay open. Only when the
        // width changes: an on-screen keyboard changes the height.
        // (the portal layout: $portal-drawer in _portal.sass)
        var limit = document.body.classList.contains('portal-layout') ? 899 : 900;
        var width = window.innerWidth;
        window.addEventListener('resize', function () {
            if (window.innerWidth !== width && window.innerWidth > limit) {
                closePanel();
            }
            width = window.innerWidth;
        });
    }

    // ---- the top bar of the portal layout on a narrow screen (portal/bar.html) ----

    function initPortalBar() {
        var bar = document.querySelector('.portal-bar');
        if (!bar) { return; }

        // The row of tabs scrolls sideways when it does not fit: the current tab is in view
        var row = bar.querySelector('.doc-sets ul');
        function showCurrentTab() {
            var tab = row && row.querySelector('.current, [aria-current]');
            if (!tab || row.scrollWidth <= row.clientWidth) { return; }
            var li = tab.closest('li') || tab;
            row.scrollLeft = li.offsetLeft - row.offsetLeft - (row.clientWidth - li.offsetWidth) / 2;
        }
        showCurrentTab();
        window.addEventListener('resize', showCurrentTab);
        // (search.js moves the current tab to the set whose results are shown)
        if (row && window.MutationObserver) {
            new MutationObserver(showCurrentTab).observe(row, {subtree: true, attributes: true, attributeFilter: ['class', 'aria-current']});
        }

        // Below 900px the bar leaves the window while the page is scrolled down, and is back as soon
        // as it is scrolled up (_portal.sass keeps the row of tabs in view). Not while the menu is open.
        var last = window.pageYOffset, queued = false;
        function update() {
            queued = false;
            var y = window.pageYOffset, body = document.body;
            if (window.innerWidth >= 900 || body.classList.contains('menu-open') || y < bar.offsetHeight) {
                body.classList.remove('portal-bar-away');
            } else if (Math.abs(y - last) > 6) {
                body.classList.toggle('portal-bar-away', y > last);
            } else {
                return;
            }
            last = y;
        }
        window.addEventListener('scroll', function () {
            if (!queued) { queued = true; requestAnimationFrame(update); }
        }, {passive: true});
        window.addEventListener('resize', update);
    }

    // ---- the footer of the portal layout on a phone (footer.html, _portal.sass) ----

    // Below 600px each column of the footer is a section that its name opens. The names are made
    // buttons at any width, so the footer is ready when the window gets narrow; wider, they have
    // nothing to open and are plain text again.
    function initPortalFooter() {
        var footer = document.getElementById('static-footer');
        if (!footer || !document.body.classList.contains('portal-layout')) { return; }
        var names = footer.querySelectorAll('.static-footer-menu > p');
        var phone = window.matchMedia('(max-width: 599.98px)');
        footer.classList.add('js');

        function toggle(name) {
            if (!phone.matches) { return; }
            var open = name.parentNode.classList.toggle('open');
            name.setAttribute('aria-expanded', open ? 'true' : 'false');
        }
        function setRole() {
            names.forEach(function (name) {
                if (phone.matches) {
                    name.setAttribute('role', 'button');
                    name.setAttribute('tabindex', '0');
                    name.setAttribute('aria-expanded', name.parentNode.classList.contains('open') ? 'true' : 'false');
                } else {
                    name.removeAttribute('role');
                    name.removeAttribute('tabindex');
                    name.removeAttribute('aria-expanded');
                }
            });
        }
        names.forEach(function (name) {
            name.addEventListener('click', function () { toggle(name); });
            name.addEventListener('keydown', function (event) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    toggle(name);
                }
            });
        });
        setRole();
        if (phone.addEventListener) { phone.addEventListener('change', setRole); }
    }

    ready(function () {
        initMenu();
        initSwitchers();
        initMobile();
        initPortalBar();
        initPortalFooter();
    });
}());
