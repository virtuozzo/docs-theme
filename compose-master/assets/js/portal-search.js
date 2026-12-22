/*
 * The search of the portal layout (layouts/partials/portal/search.html): a dialog over the page.
 * It opens by the search buttons (.portal-search-open) and by Ctrl+K, or Cmd+K on a Mac. While a
 * query is typed, from two characters, it suggests pages by their titles, at most five per doc
 * set (ten when one set is chosen); the titles are one small file, fetched when the dialog is first opened. Up and Down choose
 * a suggestion and Enter opens it; Enter with none chosen sends the query to the search page,
 * which searches the text of the pages (search.js). A browser without <dialog> follows the
 * button's link to the search page.
 */
(function () {
    var dialog = document.getElementById('portal-search');
    if (!dialog || typeof dialog.showModal !== 'function') { return; }
    var form = dialog.querySelector('form');
    var input = dialog.querySelector('input[name="s"]');
    var list = dialog.querySelector('.portal-search-list');
    var all = dialog.querySelector('.portal-search-all');
    var hint = dialog.querySelector('.portal-search-hint');
    var perSet = 5, minLength = 2, delay = 200;
    var pages = null, loading = false, failed = false, timer = 0, options = [], selected = -1;

    // The doc sets, in the order of the tabs, the set of the page first
    var sets = [];
    dialog.querySelectorAll('input[name="set"]').forEach(function (radio) {
        if (radio.value) { sets.push({id: radio.value, title: radio.parentNode.textContent.trim()}); }
    });
    var own = dialog.getAttribute('data-own') || '';
    sets.sort(function (a, b) { return (b.id === own) - (a.id === own); });

    // On the search page the choice follows the set the results are narrowed to
    var narrowed = /[?&]set=([^&#]*)/.exec(location.search);
    if (narrowed && document.getElementById('search-results')) {
        dialog.querySelectorAll('input[name="set"]').forEach(function (radio) {
            radio.checked = radio.value === decodeURIComponent(narrowed[1]);
        });
    }

    function text(attr, value) {
        return (dialog.getAttribute(attr) || '%s').replace('%s', value);
    }

    function load() {
        if (pages || loading || failed) { return; }
        loading = true;
        fetch(dialog.getAttribute('data-titles'), {credentials: 'same-origin'})
            .then(function (response) {
                if (!response.ok) { throw new Error(response.status); }
                return response.json();
            })
            .then(function (data) {
                pages = data.map(function (page) {
                    page.title = String(page.t || '').toLowerCase();
                    page.crumb = String(page.c || '').toLowerCase();
                    return page;
                });
                render();
            })
            // No suggestions then, and no word about them; Enter still searches
            .catch(function () { pages = null; failed = true; });
    }

    // Every word of the query is in the title. First the titles that start with the query, then
    // those with the query at the start of a word, anywhere, and with its words apart; last the
    // pages that have a word only in the names of their ancestors. A shorter title before a longer.
    function find(query, set) {
        var words = query.split(' ');
        // A word of two or three letters is looked for at the start of a word: "cli" is not in "decline"
        function has(text, word) {
            var at = text.indexOf(word);
            while (at > 0 && word.length < 4 && /[a-z0-9]/.test(text.charAt(at - 1))) {
                at = text.indexOf(word, at + 1);
            }
            return at !== -1;
        }
        var found = [];
        pages.forEach(function (page) {
            if (set && page.s !== set) { return; }
            var rank;
            if (words.every(function (word) { return has(page.title, word); })) {
                var at = page.title.indexOf(query);
                rank = at === 0 ? 0 : at === -1 ? 3 : /[^a-z0-9]/.test(page.title.charAt(at - 1)) ? 1 : 2;
            } else if (words.every(function (word) { return has(page.title + ' ' + page.crumb, word); })) {
                rank = 4;
            } else {
                return;
            }
            found.push({page: page, rank: rank});
        });
        found.sort(function (a, b) {
            return a.rank - b.rank || a.page.title.length - b.page.title.length || (a.page.title < b.page.title ? -1 : 1);
        });
        return found.map(function (item) { return item.page; });
    }

    function select(index) {
        selected = index;
        options.forEach(function (option, i) {
            option.setAttribute('aria-selected', i === index ? 'true' : 'false');
        });
        if (index >= 0) {
            input.setAttribute('aria-activedescendant', options[index].id);
            options[index].scrollIntoView({block: 'nearest'});
        } else {
            input.removeAttribute('aria-activedescendant');
        }
    }

    function option(page) {
        var link = document.createElement('a');
        link.id = 'portal-search-option-' + options.length;
        link.href = page.u;
        link.setAttribute('role', 'option');
        var title = document.createElement('span');
        title.textContent = page.t;
        link.appendChild(title);
        if (page.c) {
            var crumb = document.createElement('small');
            crumb.textContent = page.c;
            link.appendChild(crumb);
        }
        options.push(link);
        return link;
    }

    function render() {
        var query = input.value.trim().toLowerCase().replace(/\s+/g, ' ');
        var raw = input.value.trim();
        list.replaceChildren();
        options = [];
        selected = -1;
        input.removeAttribute('aria-activedescendant');
        all.hidden = !raw;
        all.textContent = raw ? text('data-all-for', raw) + ' \u2014 Enter' : '';
        if (!pages || query.length < minLength) {
            input.setAttribute('aria-expanded', 'false');
            hint.hidden = true;
            return;
        }
        var checked = form.querySelector('input[name="set"]:checked');
        var set = checked ? checked.value : '';
        var groups = sets.length && !set ? sets : [{id: set, title: ''}];
        groups.forEach(function (group) {
            var found = find(query, group.id).slice(0, sets.length && !set ? perSet : perSet * 2);
            if (!found.length) { return; }
            if (group.title) {
                var name = document.createElement('p');
                name.textContent = text('data-in', group.title);
                list.appendChild(name);
            }
            found.forEach(function (page) { list.appendChild(option(page)); });
        });
        // (pages of no set, when every set is searched: a site's home or a page outside the menu)
        if (sets.length && !set) {
            find(query, '').filter(function (page) { return !page.s; }).slice(0, perSet).forEach(function (page) {
                list.appendChild(option(page));
            });
        }
        if (!options.length) {
            var none = document.createElement('p');
            none.className = 'portal-search-none';
            none.textContent = dialog.getAttribute('data-none') || '';
            list.appendChild(none);
        }
        input.setAttribute('aria-expanded', options.length ? 'true' : 'false');
        hint.hidden = !options.length;
    }

    function open() {
        if (dialog.open) { return; }
        dialog.showModal();
        input.focus();
        input.select();
        load();
        render();
    }

    input.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(render, delay);
    });
    form.addEventListener('change', function (event) {
        if (event.target.name === 'set') { render(); }
    });
    input.addEventListener('keydown', function (event) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            if (!options.length) { return; }
            event.preventDefault();
            var step = event.key === 'ArrowDown' ? 1 : -1;
            // (past the last suggestion and before the first is the field's own query; then round)
            var next = selected + step;
            select(next >= options.length ? -1 : next < -1 ? options.length - 1 : next);
        } else if (event.key === 'Enter' && selected >= 0) {
            event.preventDefault();
            location.href = options[selected].href;
        }
    });
    list.addEventListener('mousemove', function (event) {
        var link = event.target.closest('a[role="option"]');
        var index = options.indexOf(link);
        if (link && index !== selected) { select(index); }
    });
    // The typed query is searched at once: a suggestion made for an earlier state of the field is not opened
    form.addEventListener('submit', function () { clearTimeout(timer); });

    dialog.querySelector('.portal-search-close').addEventListener('click', function () { dialog.close(); });
    // A click beside the dialog's box (on its backdrop) closes it
    dialog.addEventListener('click', function (event) {
        if (event.target === dialog) { dialog.close(); }
    });

    document.addEventListener('click', function (event) {
        var button = event.target.closest && event.target.closest('.portal-search-open');
        if (!button || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { return; }
        event.preventDefault();
        open();
    });
    var mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    document.querySelectorAll('.portal-search-open').forEach(function (button) {
        button.setAttribute('aria-keyshortcuts', mac ? 'Meta+K' : 'Control+K');
        button.setAttribute('title', (button.getAttribute('aria-label') || '') + ' (' + (mac ? '\u2318K' : 'Ctrl+K') + ')');
        button.addEventListener('keydown', function (event) {
            if (event.key === ' ') { event.preventDefault(); open(); }
        });
    });
    document.addEventListener('keydown', function (event) {
        if ((event.key === 'k' || event.key === 'K') && (mac ? event.metaKey : event.ctrlKey) && !event.altKey && !event.shiftKey) {
            event.preventDefault();
            if (dialog.open) { dialog.close(); } else { open(); }
        }
    });
}());
