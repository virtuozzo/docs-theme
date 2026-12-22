// Runs fn when the document is parsed (the bundle is async, so it may already be).
function onReady(fn) {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', fn);
    } else {
        fn();
    }
}

onReady(function () {
    // Accordion and FAQ shortcodes: the heading opens and closes the body
    document.addEventListener('click', function (event) {
        var head = event.target.closest ? event.target.closest('.collapsible .hwrap') : null;
        if (!head) return;
        Array.prototype.forEach.call(head.parentNode.children, function (body) {
            if (body === head || !body.classList.contains('bwrap')) return;
            var closed = window.getComputedStyle(body).display === 'none';
            body.style.display = closed ? 'block' : 'none';
            if (closed && body.animate) {
                body.animate([{opacity: 0}, {opacity: 1}], {duration: 200});
            }
        });
    });

    // Version and language switchers, menu, mobile panel: assets/js/sidebar.js

    document.querySelectorAll('iframe[src*="youtube"]').forEach(function (frame) {
        var wrapper = document.createElement('div');
        wrapper.className = 'youtube-responsive';
        frame.parentNode.insertBefore(wrapper, frame);
        wrapper.appendChild(frame);
    });
});


function isObj(obj) {
    return (obj && typeof obj === 'object' && obj !== null) ? true : false;
}

function createEl(element = 'div') {
    return document.createElement(element);
}

function emptyEl(el) {
    while (el.firstChild)
        el.removeChild(el.firstChild);
}

function elem(selector, parent = document) {
    let elem = isObj(parent) ? parent.querySelector(selector) : false;
    return elem ? elem : false;
}

function elems(selector, parent = document) {
    let elems = isObj(parent) ? parent.querySelectorAll(selector) : [];
    return elems.length ? elems : false;
}

function pushClass(el, targetClass) {
    if (isObj(el) && targetClass) {
        let elClass = el.classList;
        elClass.contains(targetClass) ? false : elClass.add(targetClass);
    }
}

function deleteClass(el, targetClass) {
    if (isObj(el) && targetClass) {
        let elClass = el.classList;
        elClass.contains(targetClass) ? elClass.remove(targetClass) : false;
    }
}

function modifyClass(el, targetClass) {
    if (isObj(el) && targetClass) {
        const elClass = el.classList;
        elClass.contains(targetClass) ? elClass.remove(targetClass) : elClass.add(targetClass);
    }
}

function containsClass(el, targetClass) {
    if (isObj(el) && targetClass && el !== document) {
        return el.classList.contains(targetClass) ? true : false;
    }
}

function isChild(node, parentClass) {
    let objectsAreValid = isObj(node) && parentClass && typeof parentClass == 'string';
    return (objectsAreValid && node.closest(parentClass)) ? true : false;
}

function elemAttribute(elem, attr, value = null) {
    if (value) {
        elem.setAttribute(attr, value);
    } else {
        value = elem.getAttribute(attr);
        return value ? value : false;
    }
}

function deleteChars(str, subs) {
    let newStr = str;
    if (Array.isArray(subs)) {
        for (let i = 0; i < subs.length; i++) {
            newStr = newStr.replace(subs[i], '');
        }
    } else {
        newStr = newStr.replace(subs, '');
    }
    return newStr;
}

function isBlank(str) {
    return (!str || str.trim().length === 0);
}

function isMatch(element, selectors) {
    if (isObj(element)) {
        if (selectors.isArray) {
            let matching = selectors.map(function (selector) {
                return element.matches(selector)
            })
            return matching.includes(true);
        }
        return element.matches(selectors)
    }
}

function closestInt(goal, collection) {
    const closest = collection.reduce(function (prev, curr) {
        return (Math.abs(curr - goal) < Math.abs(prev - goal) ? curr : prev);
    });
    return closest;
}

function hasClasses(el) {
    if (isObj(el)) {
        const classes = el.classList;
        return classes.length
    }
}

(function calcNavHeight() {
    const nav = elem('.nav_header');
    const navHeight = nav.offsetHeight + 25;
    const docContent = elem('main');
    docContent.style.paddingTop = `${navHeight}px`;
    return navHeight;
})();

// "Copy as Markdown" (layouts/partials/page-actions.html): the page's markdown copy, fetched and
// put on the clipboard.
(function initCopyMarkdown() {
    const button = document.querySelector('.page-copy-md');
    if (!button) {
        return;
    }
    const label = button.textContent;
    let timer;

    function show(text, copied) {
        button.textContent = text;
        button.classList.toggle('copied', copied);
        window.clearTimeout(timer);
        timer = window.setTimeout(function () {
            button.textContent = label;
            button.classList.remove('copied');
        }, 2000);
    }

    function load() {
        return fetch(button.dataset.md).then(function (response) {
            const type = response.headers.get('Content-Type') || '';
            // A server that answers a missing file with a page (a 404 page with status 200) is not a copy
            if (!response.ok || type.indexOf('html') !== -1) {
                throw new Error('No markdown copy');
            }
            return response.text();
        });
    }

    button.addEventListener('click', function () {
        const text = load();
        let done;
        if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
            // Safari allows the clipboard only inside the click: it gets a promise of the text now
            const blob = text.then(function (value) {
                return new Blob([value], {type: 'text/plain'});
            });
            done = navigator.clipboard.write([new ClipboardItem({'text/plain': blob})]);
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
            done = text.then(function (value) {
                return navigator.clipboard.writeText(value);
            });
        } else {
            done = Promise.reject(new Error('No clipboard'));
        }
        done.then(function () {
            show(button.dataset.copied || 'Copied', true);
        }).catch(function () {
            show(button.dataset.failed || 'Could not copy', false);
        });
    });
})();

(function initCodeCopyButtons() {
    document.addEventListener('click', function (event) {
        const button = event.target.closest('.code-copy-btn');
        if (!button) {
            return;
        }

        // The button of a code-only tab group (initializeTabs) copies the active tab's block.
        let block = button.closest('.code-block');
        if (!block) {
            const tabs = button.closest('.tabs-container');
            block = tabs && tabs.querySelector('.tab-panel.active > .code-block');
        }
        if (!block) {
            return;
        }

        const source = block.querySelector('.code-block-source');
        let text;
        if (source) {
            text = source.value;
        } else {
            const code = block.querySelector('.lntable .lntd:last-child pre code')
                || block.querySelector('pre code[data-lang]')
                || block.querySelector('pre code');
            if (!code) {
                return;
            }
            text = code.innerText.replace(/\n$/, '');
        }
        const copiedLabel = button.dataset.copied || 'Copied';
        const defaultLabel = button.dataset.defaultLabel || button.textContent;

        function showCopied() {
            button.textContent = copiedLabel;
            button.classList.add('copied');
            window.setTimeout(function () {
                button.textContent = defaultLabel;
                button.classList.remove('copied');
            }, 2000);
        }

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(showCopied).catch(function () {
                fallbackCopy(text);
                showCopied();
            });
            return;
        }

        fallbackCopy(text);
        showCopied();
    });

    function fallbackCopy(text) {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'absolute';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
    }

    const copyButtons = elems('.code-copy-btn');
    if (copyButtons) {
        copyButtons.forEach(function (button) {
            if (!button.dataset.defaultLabel) {
                button.dataset.defaultLabel = button.textContent;
            }
        });
    }
})();

function activeHeading(position, listLinks) {
    let active = 'active';

    let linksToModify = Object.create(null);
    linksToModify.active = listLinks.filter(function (link) {
        return containsClass(link, active);
    })[0];

    // activeTocLink ? deleteClass

    linksToModify.new = listLinks.filter(function (link) {
        return parseInt(link.dataset.position) === position
    })[0];

    if (linksToModify.active != linksToModify.new) {
        linksToModify.active ? deleteClass(linksToModify.active, active) : false;
        pushClass(linksToModify.new, active);
    }
};

function loadActions() {

    const parentURL = '{{ absURL "" }}';
    const doc = document.documentElement;

    (function updateDate() {
        const date = new Date();
        const year = date.getFullYear();
        const yearEl = elem('.year');
        yearEl ? year.innerHTML = year : false;
    })();

    (function customizeSidebar() {
        const tocActive = 'toc_active';
        const aside = elem('aside');
        const tocs = elems('nav', aside);
        if (tocs) {
            tocs.forEach(function (toc) {
                toc.id = "";
                pushClass(toc, 'toc');
                if (toc.children.length >= 1) {
                    const tocItems = Array.from(toc.children[0].children);

                    const previousHeading = toc.previousElementSibling;
                    previousHeading.matches('.active') ? pushClass(toc, tocActive) : false;

                    tocItems.forEach(function (item) {
                        pushClass(item, 'toc_item');
                        pushClass(item.firstElementChild, 'toc_link');
                    })
                }
            });

            const currentToc = elem(`.${tocActive}`);

            if (currentToc) {
                const pageInternalLinks = Array.from(elems('a', currentToc));

                const pageIds = pageInternalLinks.map(function (link) {
                    return link.hash;
                });

                const linkPositions = pageIds.map(function (id) {
                    const heading = elem(id);
                    const position = heading.offsetTop;
                    return position;
                });

                pageInternalLinks.forEach(function (link, index) {
                    link.dataset.position = linkPositions[index]
                });

                window.addEventListener('scroll', function (e) {
                    // this.setTimeout(function(){
                    let position = window.scrollY;
                    let active = closestInt(position, linkPositions);
                    activeHeading(active, pageInternalLinks);
                    // }, 1500)
                });
            }
        }
    })();

    function searchResults(results = [], order = []) {
        let resultsFragment = new DocumentFragment();
        let showResults = elem('.search_results');
        emptyEl(showResults);
        let index = 0
        results.forEach(function (result) {
            let item = createEl('a');
            item.href = result.link;
            item.className = 'search_result';
            item.textContent = result.title;
            item.style.order = order[index];
            resultsFragment.appendChild(item);
            index += 1
        });

        showResults.appendChild(resultsFragment);
    }

    (function search() {
        const searchField = elem('.search_field');

        if (searchField) {
            searchField.addEventListener('input', function () {
                let rawResults = idx.search(`${ this.value }`).slice(0, 6);
                let refs = rawResults.map(function (ref) {
                    // return id and score in a single string
                    return `${ref.ref}:${ref.score}`;
                });

                let ids = refs.map(function (id) {
                    let positionOfSeparator = id.indexOf(":");
                    id = id.substring(0, positionOfSeparator)
                    return Number(id);
                });

                let scores = refs.map(function (score) {
                    let positionOfSeparator = score.indexOf(":");
                    score = score.substring((positionOfSeparator + 1), (score.length - 1));
                    return (parseFloat(score) * 50).toFixed(0);
                });

                let matchedDocuments = simpleIndex.filter(function (doc) {
                    return ids.includes(doc.id);
                });

                matchedDocuments.length >= 1 ? searchResults(matchedDocuments, scores) : false;
            });
        }

    })();

    let headingNodes = [], results, link, icon, current, id, content,
        tags = ['h2', 'h3', 'h4', 'h5', 'h6'];

    content = document.querySelectorAll('main.main')[0];
    current = document.URL;

    tags.forEach(function (tag) {
        results = content.getElementsByTagName(tag);
        Array.prototype.push.apply(headingNodes, results);
    });

    function sanitizeURL(url) {
        // removes any existing id on url
        const hash = '#';
        const positionOfHash = url.indexOf(hash);
        if (positionOfHash > -1) {
            const id = url.substr(positionOfHash, url.length - 1);
            url = url.replace(id, '');
        }
        return url
    }

    headingNodes.forEach(function (node) {
        link = createEl('a');
        icon = createEl('img');
        icon.src = '{{ print .Site.BaseURL "icons/link.svg" }}';
        link.className = 'link icon';
        link.appendChild(icon);
        id = node.getAttribute('id');
        if (id) {
            link.href = `${sanitizeURL(current)}#${id}`;
            node.appendChild(link);
            pushClass(node, 'link_owner');
        }
    });

    const copyToClipboard = str => {
        let copy, selection, selected;
        copy = createEl('textarea');
        copy.value = str;
        copy.setAttribute('readonly', '');
        copy.style.position = 'absolute';
        copy.style.left = '-9999px';
        selection = document.getSelection();
        doc.appendChild(copy);
        // check if there is any selected content
        selected = selection.rangeCount > 0 ? selection.getRangeAt(0) : false;
        copy.select();
        document.execCommand('copy');
        doc.removeChild(copy);
        if (selected) { // if a selection existed before copying
            selection.removeAllRanges(); // unselect existing selection
            selection.addRange(selected); // restore the original selection
        }
    }


    function copyFeedback(parent) {
        const copyText = document.createElement('span');
        const yanked = 'link_yanked';
        copyText.classList.add(yanked);
        copyText.innerText = 'Link Copied';
        if (!elem(`.${yanked}`, parent)) {
            parent.appendChild(copyText);
            setTimeout(function () {
                // parent.removeChild(copyText)
            }, 3000);
        }
    }

    (function copyHeadingLink() {
        let deeplink, deeplinks, newLink, parent, target;
        deeplink = 'link';
        deeplinks = elems(`.${deeplink}`);
        if (deeplinks) {
            document.addEventListener('click', function (event) {
                target = event.target;
                parent = target.parentNode;
                if (target && containsClass(target, deeplink) || containsClass(parent, deeplink)) {
                    // event.preventDefault();
                    newLink = target.href != undefined ? target.href : target.parentNode.href;
                    copyToClipboard(newLink);
                    target.href != undefined ? copyFeedback(target) : copyFeedback(target.parentNode);
                }
            });
        }
    })();

    document.addEventListener('mouseout', function (event) {
        target = event.target;
        parent = target.parentNode;
        if (target && containsClass(target, 'link_owner') || containsClass(parent, 'link_owner')) {
            link_yanked = parent.getElementsByClassName('link_yanked');
            if (link_yanked.length) {
                link_yanked[0].remove();
            }
        }
    });
}

onReady(function () {
    loadActions();

    let content = document.querySelectorAll('main.main')[0];
    // A table marked "wrapped" scrolls sideways in a box of its own (.table-default, _tables.sass).
    // In the portal layout every table of the article does: a wide one does not push the page
    // sideways on a narrow screen. Not a table inside another, nor the two cells of a code block.
    let portal = document.body.classList.contains('portal-layout');
    let tables = content.querySelectorAll(portal ? '.content table:not(.lntable)' : 'table.wrapped');
    tables.forEach(function(table) {
        if (table.parentElement && table.parentElement.classList.contains('table-default')) {
            return;
        }
        if (portal && !table.classList.contains('wrapped') && table.parentElement.closest('table')) {
            return;
        }
        let wrapper = document.createElement('div');
        wrapper.className = 'table-default';
        table.parentNode.insertBefore(wrapper, table);
        wrapper.appendChild(table);
    });

    // After the content has settled (tables wrapped, images sized) the page jumps to the heading
    // again; scrollIntoView keeps the heading's scroll-margin-top (_base.sass) clear of the header.
    if (window.location.hash) {
        let target = null;
        try {
            target = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
        } catch (e) {}
        if (target) {
            target.scrollIntoView();
        }
    }


    // ImagePopup
    var modal = document.getElementById("imgPopupModal");
    var modalImg = modal.querySelector(".imgPopupInner");
    var modalClose = modal.querySelector(".close");
    var enlargeLabel = modal.getAttribute("data-enlarge-label") || "Enlarge image";
    var popupTrigger = null;
    // Thumbnails are <span>s: make them buttons for keyboard and screen reader users
    var thumbs = document.querySelectorAll('.imagePopup');
    function thumbAlt(el) {
        var img = el.querySelector('img');
        return (img && img.getAttribute('alt')) || '';
    }
    thumbs.forEach(function (el) {
        var alt = thumbAlt(el);
        if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
        if (!el.hasAttribute('aria-haspopup')) el.setAttribute('aria-haspopup', 'dialog');
        if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', alt ? enlargeLabel + ': ' + alt : enlargeLabel);
    });
    function openImagePopup(el) {
        modalImg.src = el.getAttribute('data-image');
        modalImg.alt = thumbAlt(el);
        popupTrigger = el;
        modal.style.display = "block";
        modalClose.focus();
    }
    function closeImagePopup() {
        if (modal.style.display !== "block") return;
        modal.style.display = "none";
        if (popupTrigger) {
            popupTrigger.focus();
            popupTrigger = null;
        }
    }
    thumbs.forEach(function (el) {
        el.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            openImagePopup(el);
        });
        el.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
                event.preventDefault();
                openImagePopup(el);
            }
        });
    });
    modal.addEventListener('click', function (event) {
        if (event.target === modal) {
            closeImagePopup();
        }
    });
    modalClose.addEventListener('click', closeImagePopup);
    document.addEventListener('keydown', function (event) {
        if (modal.style.display !== "block") return;
        if (event.key === 'Escape' || event.key === 'Esc') {
            closeImagePopup();
        } else if (event.key === 'Tab') {
            // the close button is the only control in the dialog: keep focus inside
            event.preventDefault();
            modalClose.focus();
        }
    });
    // ImagePopup END
});


// Tabs functionality
function switchTab(containerId, tabIndex) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    // Update buttons
    const buttons = container.querySelectorAll('.tab-button');
    buttons.forEach((btn, index) => {
        if (index === tabIndex) {
            btn.classList.add('active');
            btn.setAttribute('aria-selected', 'true');
        } else {
            btn.classList.remove('active');
            btn.setAttribute('aria-selected', 'false');
        }
    });
    
    // Update panels
    const panels = container.querySelectorAll('.tab-panel');
    panels.forEach((panel, index) => {
        if (index === tabIndex) {
            panel.classList.add('active');
        } else {
            panel.classList.remove('active');
        }
    });
}

// Initialize tabs
function initializeTabs() {
    const tabContainers = document.querySelectorAll('[data-tabs-init]');
    
    tabContainers.forEach(function(container) {
        const header = container.querySelector('[data-tabs-header]');
        const panels = container.querySelectorAll('.tab-panel');
        const containerId = container.id;
        
        // Skip if already initialized
        if (header.querySelector('.tab-button')) {
            return;
        }
        
        panels.forEach(function(panel, index) {
            const title = panel.getAttribute('data-tab-title');
            const button = document.createElement('button');
            button.className = 'tab-button' + (index === 0 ? ' active' : '');
            button.setAttribute('data-tab', index);
            button.setAttribute('role', 'tab');
            button.setAttribute('aria-selected', index === 0 ? 'true' : 'false');
            button.textContent = title;
            button.onclick = function() {
                switchTab(containerId, index);
            };
            
            header.appendChild(button);
        });

        // A group whose every tab holds one code block only is shown as one code block with language
        // tabs (sass: .tabs-code): the titles and one copy button in the header, the blocks' own
        // toolbars hidden.
        const codeOnly = panels.length > 0 && Array.prototype.every.call(panels, function (panel) {
            return panel.children.length === 1 && panel.firstElementChild.classList.contains('code-block');
        });
        if (codeOnly) {
            container.classList.add('tabs-code');
            const copy = document.createElement('button');
            copy.type = 'button';
            copy.className = 'code-copy-btn';
            copy.setAttribute('aria-label', 'Copy code to clipboard');
            copy.textContent = 'Copy';
            copy.dataset.defaultLabel = 'Copy';
            header.appendChild(copy);
        }
    });
}

// Initialize tabs when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeTabs);
} else {
    // DOM is already loaded
    initializeTabs();
}

// "Back to top" button (layouts/_default/baseof.html): shown once the page is scrolled, a click scrolls
// smoothly to the top (instantly with prefers-reduced-motion or params.smoothScroll: false).
(function initToTop() {
    var button = document.getElementById('to-top');
    if (!button) {
        return;
    }
    function update() {
        button.classList.toggle('active', window.pageYOffset > 0);
    }
    window.addEventListener('scroll', update, {passive: true});
    update();
    button.addEventListener('click', function () {
        var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
            document.documentElement.classList.contains('no-smooth-scroll');
        window.scrollTo({top: 0, behavior: reduce ? 'auto' : 'smooth'});
    });
}());

// Light/dark switch (layouts/partials/nav.html, params.darkMode). The choice is kept in localStorage
// and applied before the first paint by head.html; a choice equal to the system preference is
// dropped again, so the page keeps following the system.
(function initThemeToggle() {
    // (the portal layout has two: in its top bar and in the menu it opens on a narrow screen)
    var buttons = document.querySelectorAll('.theme-toggle');
    if (!buttons.length) {
        return;
    }
    var root = document.documentElement;
    var media = window.matchMedia('(prefers-color-scheme: dark)');
    function current() {
        var set = root.getAttribute('data-theme');
        return set === 'dark' || set === 'light' ? set : (media.matches ? 'dark' : 'light');
    }
    function label() {
        var next = current() === 'dark' ? 'light' : 'dark';
        buttons.forEach(function (button) {
            button.setAttribute('aria-label', button.dataset['label' + next.charAt(0).toUpperCase() + next.slice(1)]);
            button.title = button.getAttribute('aria-label');
        });
    }
    function toggle() {
        var next = current() === 'dark' ? 'light' : 'dark';
        var system = media.matches ? 'dark' : 'light';
        try {
            if (next === system) {
                root.removeAttribute('data-theme');
                localStorage.removeItem('docs-theme');
            } else {
                root.setAttribute('data-theme', next);
                localStorage.setItem('docs-theme', next);
            }
        } catch (e) {
            root.setAttribute('data-theme', next);
        }
        label();
    }
    buttons.forEach(function (button) {
        button.addEventListener('click', toggle);
    });
    if (media.addEventListener) {
        media.addEventListener('change', label);
    }
    label();
}());

// Breadcrumbs (layouts/partials/breadcrumbs.html, params.breadcrumbs) stay on one line: when the path
// is too long for it, the names in the middle give way to "…", from the top of the path down, so
// that the set and the nearest parents stay. A path that still does not fit shrinks its names (.tight).
(function initBreadcrumbs() {
    var nav = document.querySelector('.breadcrumbs');
    var list = nav && nav.querySelector('ol');
    if (!list) { return; }
    var crumbs = Array.prototype.slice.call(list.children);
    // "…" for the names left out: a button, so that they are a click or a key press away for everyone
    var more = document.createElement('li');
    more.className = 'breadcrumbs-more';
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = '\u2026';
    button.setAttribute('aria-expanded', 'false');
    more.appendChild(button);
    var expanded = false;
    button.addEventListener('click', function () {
        expanded = true;
        nav.classList.add('expanded');
        nav.classList.remove('tight');
        crumbs.forEach(function (li) { li.classList.remove('collapsed'); });
        list.removeChild(more);
        var first = crumbs[1] && crumbs[1].querySelector('a');
        if (first) { first.focus(); }
    });
    function fit() {
        if (expanded) { return; }
        nav.classList.add('fitted');
        nav.classList.remove('tight');
        crumbs.forEach(function (li) { li.classList.remove('collapsed'); });
        if (more.parentNode) { list.removeChild(more); }
        var hidden = [];
        for (var i = 1; i < crumbs.length - 1 && list.scrollWidth > list.clientWidth; i++) {
            crumbs[i].classList.add('collapsed');
            hidden.push(crumbs[i].textContent.trim());
            var label = (nav.getAttribute('data-more') || 'Show the full path') + ': ' + hidden.join(' / ');
            button.title = label;
            button.setAttribute('aria-label', label);
            if (!more.parentNode) { list.insertBefore(more, crumbs[1]); }
        }
        if (list.scrollWidth > list.clientWidth) { nav.classList.add('tight'); }
    }
    fit();
    if (document.fonts && document.fonts.ready) { document.fonts.ready.then(fit); }
    var timer;
    window.addEventListener('resize', function () {
        clearTimeout(timer);
        timer = setTimeout(fit, 100);
    });
})();

// Portal layout: where "On this page" has no room as a column (below 1280px; below 1440px on a page
// with columns of its own, _portal.sass), the same list is under the page's title, closed, behind a
// button with the column's name. A copy of the column's list: the column itself stays where it is
// for the widths that show it.
(function initInlinePageToc() {
    var toc = document.querySelector('.portal-layout .main > .page-toc');
    var title = document.querySelector('.portal-layout .main h1');
    var list = toc && toc.querySelector('ul');
    if (!toc || !title || !list) {
        return;
    }
    var box = document.createElement('details');
    box.className = 'page-toc-inline' + (toc.classList.contains('page-toc--late') ? ' page-toc-inline--late' : '');
    var name = document.createElement('summary');
    name.textContent = (toc.querySelector('.page-toc-title') || toc).textContent.trim() || toc.getAttribute('aria-label');
    var nav = document.createElement('nav');
    nav.setAttribute('aria-label', toc.getAttribute('aria-label') || name.textContent);
    nav.appendChild(list.cloneNode(true));
    // (the column marks the heading being read; the copy is a plain list)
    nav.querySelectorAll('.current, .active').forEach(function (el) { el.classList.remove('current', 'active'); });
    box.appendChild(name);
    box.appendChild(nav);
    title.insertAdjacentElement('afterend', box);
    // A heading chosen, the list is out of the way
    nav.addEventListener('click', function (event) {
        if (event.target.closest('a')) { box.open = false; }
    });
    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && box.open && box.contains(document.activeElement)) {
            box.open = false;
            name.focus();
        }
    });
}());

// "On this page" (layouts/partials/page-toc.html: the wide layout with pageToc, or the portal layout): the heading being read is
// highlighted while the page scrolls: the last one that has reached the top of the page, under the
// header; at the very end of the page, the last one, which may never get that far up.
(function initPageToc() {
    var toc = document.querySelector('.page-toc');
    if (!toc) { return; }
    var links = [], heads = [];
    toc.querySelectorAll('a[href^="#"]').forEach(function (link) {
        var id = link.getAttribute('href').slice(1);
        try { id = decodeURIComponent(id); } catch (e) {}
        var head = document.getElementById(id);
        if (head) { links.push(link); heads.push(head); }
    });
    if (!heads.length) { return; }
    var active = -1;
    function update() {
        // Not shown on this screen (_wide.sass)
        if (!toc.offsetParent) { return; }
        var line = (parseFloat(getComputedStyle(heads[0]).scrollMarginTop) || 0) + 10;
        var current = -1;
        for (var i = 0; i < heads.length; i++) {
            if (heads[i].getBoundingClientRect().top > line) { break; }
            current = i;
        }
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
            current = heads.length - 1;
        }
        if (current === active) { return; }
        if (active > -1) {
            links[active].classList.remove('active');
            links[active].removeAttribute('aria-current');
        }
        active = current;
        if (active > -1) {
            var link = links[active];
            link.classList.add('active');
            link.setAttribute('aria-current', 'location');
            // A long list scrolls by itself to keep the highlighted heading in view
            var box = toc.getBoundingClientRect(), r = link.getBoundingClientRect();
            if (r.top < box.top + 30) { toc.scrollTop -= box.top + 30 - r.top; }
            else if (r.bottom > box.bottom - 10) { toc.scrollTop += r.bottom - box.bottom + 10; }
        }
    }
    var queued = false;
    function schedule() {
        if (queued) { return; }
        queued = true;
        window.requestAnimationFrame(function () { queued = false; update(); });
    }
    window.addEventListener('scroll', schedule, {passive: true});
    window.addEventListener('resize', schedule);
    update();
})();
