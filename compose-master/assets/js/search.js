var Docs = window.Docs || {};

Docs.Search = (function (that) {
    that.summaryInclude = 130;

    // Fields of index.json that are searched, in order of importance.
    that.fields = ["title", "description", "contents"];

    // Fuzzy search. Used only as a last resort, when neither the phrase nor the
    // tokens are found and the query contains no quoted phrase, so that a typo
    // such as "kubernetess cluster" still returns the Kubernetes topics.
    // These options are Fuse.js 3.2.0 (compose-master/assets/js/fuse.min.js):
    // tokenize + matchAllTokens give per-word fuzzy matching with an AND between
    // words; a large distance keeps a match far from the start of a page from
    // being penalised out of the threshold.
    that.fuseOptions = {
        shouldSort: true,
        includeMatches: true,
        threshold: 0.3,
        tokenize: true,
        matchAllTokens: true,
        location: 0,
        distance: 10000000,
        maxPatternLength: 32,
        minMatchCharLength: 3,
        keys: [
            {name: "title", weight: 0.8},
            {name: "description", weight: 0.6},
            {name: "contents", weight: 0.4}
        ]
    };
    that.search = $("#docs-search");
    that.searchResults = $("#search-results");

    // UI strings come from the page (search.html, i18n), so they follow the page language.
    that.text = function (attr, fallback) {
        return that.searchResults.attr(attr) || fallback;
    };
    that.message = function (attr, fallback) {
        that.searchResults.removeClass('loading').append($('<p>').text(that.text(attr, fallback)));
    };
    that.noResults = function () {
        that.message('data-no-results', 'No matches found');
    };

    // Each language publishes its own index.json. The page language is used, unless ?lang= names
    // another language: a language without its own search page sends its searches here with it.
    that.indexUrl = function () {
        var indexes = {};
        try {
            indexes = JSON.parse(that.searchResults.attr('data-indexes') || '{}');
        } catch (e) {
            indexes = {};
        }
        var lang = that.lang.toLowerCase();
        if (lang && indexes[lang]) {
            return indexes[lang];
        }
        return that.searchResults.attr('data-index') || "{{ .Site.BaseURL }}index.json";
    };

    // Splits a query into quoted phrases and single words:
    // backup "management node" old -> {phrases: ["management node"], words: ["backup", "old"]}
    that.parseQuery = function (query) {
        var phrases = [];
        var rest = query.replace(/[“”]/g, '"').replace(/"([^"]*)"/g, function (match, phrase) {
            phrase = $.trim(phrase);
            if (phrase) {
                phrases.push(phrase);
            }
            return ' ';
        });
        var words = $.trim(rest.replace(/"/g, ' ')).split(/\s+/);
        words = $.grep(words, function (word) {
            return word.length > 0;
        });
        return {
            phrases: phrases,
            words: words,
            terms: phrases.concat(words),
            // The query as one string, used for the whole-phrase tiers below.
            whole: $.trim(query.replace(/["“”]/g, ' ').replace(/\s+/g, ' '))
        };
    };

    that.fieldText = function (page, field) {
        return typeof page[field] === 'string' ? page[field] : '';
    };

    // Literal, case-insensitive search. A page qualifies only if every quoted
    // phrase and every word occurs in it verbatim; it is then placed into a tier:
    //
    //   0 .. n-1    the whole query occurs as one uninterrupted string, in
    //               title / description / contents respectively
    //   n .. 2n-1   all tokens occur, and all of them inside a single field
    //   2n          all tokens occur, but scattered across different fields
    //
    // So "management node" ranks a page saying "the management node" above a page
    // that only happens to contain both "management" and "node" far apart.
    that.literalSearch = function (pages, parsed) {
        var fields = that.fields;
        var count = fields.length;

        var terms = $.map(parsed.terms, function (term) {
            return term.toLowerCase();
        });

        // A query made of quote characters alone parses to no terms at all.
        if (!terms.length) {
            return [];
        }

        // The whole-phrase tiers only make sense for a multi-word query; for a
        // single word they would duplicate the token tiers. A quoted phrase is
        // one term but several words, so the test is on the text, not the count.
        var whole = /\s/.test(parsed.whole) ? parsed.whole.toLowerCase() : '';
        var results = [];

        $.each(pages, function (pageKey, page) {
            var haystack = $.map(fields, function (field) {
                return that.fieldText(page, field).toLowerCase();
            });
            var anchor = null;
            var f;

            // Every term must occur somewhere, otherwise the page is rejected.
            // The anchor remembers the most important field that produced a hit,
            // together with the term that hit, so that the snippet can use it.
            for (var t = 0; t < terms.length; t++) {
                var found = false;
                for (f = 0; f < count; f++) {
                    var position = haystack[f].indexOf(terms[t]);
                    if (position !== -1) {
                        if (!anchor || f < anchor.field) {
                            anchor = {field: f, position: position, term: parsed.terms[t]};
                        }
                        found = true;
                        break;
                    }
                }
                if (!found) {
                    return;
                }
            }

            // Tier 1: the query as one uninterrupted string.
            var tier = -1;
            if (whole) {
                for (f = 0; f < count; f++) {
                    var wholeAt = haystack[f].indexOf(whole);
                    if (wholeAt !== -1) {
                        tier = f;
                        // The phrase itself is the best possible snippet anchor.
                        anchor = {field: f, position: wholeAt, term: parsed.whole};
                        break;
                    }
                }
            }

            // Tier 2: all tokens, all of them inside one field. The anchor moves
            // to that field too, at its earliest token, so that the snippet is
            // taken where the query actually came together.
            if (tier === -1) {
                for (f = 0; f < count; f++) {
                    var complete = true;
                    var earliest = -1;
                    var earliestTerm = null;
                    for (var i = 0; i < terms.length; i++) {
                        var at = haystack[f].indexOf(terms[i]);
                        if (at === -1) {
                            complete = false;
                            break;
                        }
                        if (earliest === -1 || at < earliest) {
                            earliest = at;
                            earliestTerm = parsed.terms[i];
                        }
                    }
                    if (complete) {
                        tier = count + f;
                        anchor = {field: f, position: earliest, term: earliestTerm};
                        break;
                    }
                }
            }

            // Tier 3: all tokens, scattered across fields.
            if (tier === -1) {
                tier = count * 2;
            }

            results.push({
                item: page,
                highlights: parsed.terms,
                anchor: {field: fields[anchor.field], position: anchor.position, term: anchor.term},
                score: tier,
                titleLength: that.fieldText(page, 'title').length
            });
        });

        results.sort(function (a, b) {
            return a.score - b.score
                || a.anchor.position - b.anchor.position
                || a.titleLength - b.titleLength;
        });
        return results;
    };

    // Fuse is asked for matches (includeMatches) so that a fuzzy hit can be shown
    // in context too: the raw query is by definition not in the text verbatim.
    that.fuzzySearch = function (pages, query) {
        var fuse = new Fuse(pages, that.fuseOptions);
        return $.map(fuse.search(query), function (result) {
            var anchor = null;
            var highlights = [];

            $.each(result.matches || [], function (i, match) {
                if (typeof match.value !== 'string' || !match.indices || !match.indices.length) {
                    return;
                }
                var from = match.indices[0][0];
                var text = match.value.substring(from, match.indices[0][1] + 1);
                if (!text) {
                    return;
                }
                highlights.push(text);
                if (!anchor && match.key === 'contents') {
                    anchor = {field: 'contents', position: from, term: text};
                }
            });

            return {
                item: result.item,
                highlights: highlights.length ? highlights : [query],
                anchor: anchor
            };
        });
    };

    // Doc sets (params.docSets, search.html data-sets): every result names its set, and the links
    // above the results narrow them to one set (?set=<id>). Without doc sets nothing changes.
    that.sets = (function () {
        try {
            return JSON.parse(that.searchResults.attr('data-sets') || '[]');
        } catch (e) {
            return [];
        }
    }());
    that.setTitle = function (id) {
        for (var i = 0; i < that.sets.length; i++) {
            if (that.sets[i].id === id) {
                return that.sets[i].title;
            }
        }
        return '';
    };
    that.filterBySet = function (result) {
        if (!that.sets.length || !result.length) {
            return result;
        }
        var current = that.setTitle(that.set) ? that.set : '';
        var counts = {};
        $.each(result, function (i, value) {
            counts[value.item.set] = (counts[value.item.set] || 0) + 1;
        });
        var link = function (id, title, count) {
            var url = that.replaceUrlParam(that.replaceUrlParam(window.location.href, 'paged', 1), 'set', encodeURIComponent(id));
            return $('<a>').attr('href', url).toggleClass('current', id === current)
                .attr('aria-current', id === current ? 'true' : null)
                .text(title).append($('<span>').text(count));
        };
        var nav = $('<div class="search-sets">')
            .append(link('', that.text('data-all-sets', 'All'), result.length));
        $.each(that.sets, function (i, set) {
            nav.append(link(set.id, set.title, counts[set.id] || 0));
        });
        that.searchResults.append(nav);
        if (!current) {
            return result;
        }
        return $.grep(result, function (value) {
            return value.item.set === current;
        });
    };

    that.executeSearch = function () {
        var parsed = that.parseQuery(that.searchQuery);

        if (!parsed.terms.length) {
            that.noResults();
            return;
        }

        $.getJSON(that.indexUrl(), function (data) {
            var pages = data;
            var result = that.literalSearch(pages, parsed);

            // A quoted phrase is a request for that exact wording: if it is not
            // in the docs, say so rather than offering approximate matches.
            if (!result.length && !parsed.phrases.length) {
                result = that.fuzzySearch(pages, that.searchQuery);
            }

            result = that.filterBySet(result);

            if (result.length > 0) {

                that.pag_pages = Math.ceil(result.length / that.per_page);

                if (that.paged > 1) {
                    that.offset = that.per_page * (that.paged - 1);
                }

                for (var i = that.offset; i < that.offset + that.per_page; i++) {
                    if (result[i]) {
                        that.to_render.push(result[i]);
                    }
                }

                if (!that.to_render.length) {
                    that.noResults();
                } else {
                    that.populateResults(that.to_render);
                }

            } else {
                that.noResults();
            }
        });
    };

    // index.json already holds plain, entity-decoded text (layouts/_default/index.json
    // pipes .Plain through htmlUnescape), so values are escaped once here and never
    // decoded in the browser: jQuery .html() would execute a <script> from a page.
    that.escapeHtml = function (text) {
        return $('<div>').text(text).html();
    };

    that.escapeAttr = function (text) {
        return that.escapeHtml(text).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    };

    // Excerpt taken around the match, so that a result shows the text that was
    // searched for. Falls back to the page description.
    that.buildSnippet = function (value) {
        var page = value.item;
        var anchor = value.anchor;
        var contents = that.fieldText(page, 'contents');
        var term = (anchor && anchor.term) || (value.highlights || [])[0] || '';
        var position = -1;

        // An excerpt from the page text is preferred even when the hit itself was
        // in the title: the title is already shown above the snippet. The index is
        // not decoded at runtime, so a recorded position is still valid.
        if (contents) {
            if (anchor && anchor.field === 'contents' && typeof anchor.position === 'number') {
                position = anchor.position;
            } else if (term) {
                position = contents.toLowerCase().indexOf(String(term).toLowerCase());
            }
        }

        var source = contents;
        if (position < 0) {
            source = that.fieldText(page, 'description') || contents;
        }
        if (!source) {
            return '';
        }

        if (position < 0) {
            return that.escapeHtml(source.substring(0, that.summaryInclude * 2))
                + (source.length > that.summaryInclude * 2 ? '...' : '');
        }

        var start = Math.max(position - that.summaryInclude, 0);
        var end = Math.min(position + that.summaryInclude * 2, source.length);
        return (start > 0 ? '...' : '')
            + that.escapeHtml(source.substring(start, end))
            + (end < source.length ? '...' : '');
    };


    that.populateResults = function (result) {
        $.each(result, function (key, value) {
            var snippet = that.buildSnippet(value);
            var hasPath = typeof value.item.path === 'string';
            var place = $.grep([that.setTitle(value.item.set), value.item.path], function (part) { return !!part; }).join(' / ');
            var snippetHighlights = value.highlights || [];

            //pull template from hugo templarte definition
            var templateDefinition = $('#search-result-template').html();
            //replace values
            var output = that.render(templateDefinition, {
                key: key,
                title: that.escapeHtml(value.item.title || ''),
                link: that.escapeAttr(value.item.permalink || ''),
                tags: value.item.tags,
                categories: value.item.categories,
                // Portal layout (index.json has "path"): the set and the place of the page in its menu,
                // on a line above the title
                path: hasPath && place ? '<p class="search-path">' + that.escapeHtml(place) + '</p>' : '',
                // Shown when all sets are listed together; within one set it would repeat on every result
                set: !hasPath && !that.setTitle(that.set) && that.setTitle(value.item.set)
                    ? '<span class="search-set">' + that.escapeHtml(that.setTitle(value.item.set)) + '</span>' : '',
                snippet: snippet
            });

            that.searchResults.removeClass('loading').append(output);

            $.each(snippetHighlights, function (snipkey, snipvalue) {
                $("#summary-" + key).mark(snipvalue);
            });

        });


        if (that.pag_pages > 1) {
            var pagination = '<div class="pagination">';

            for (var i = 1; i <= that.pag_pages; i++) {
                if (that.paged == i) {
                    pagination += '<span>' + i + '</span>';
                } else {
                    pagination += '<a href="' + that.replaceUrlParam(window.location.href, 'paged', i) + '">' + i + '</a>';
                }
            }

            pagination += '</div>';

            that.searchResults.append(pagination);
        }

    };

    // Exact parameter name only ("s" must not match the end of "versions="); "+" is a space in a
    // form-encoded query and is turned into one before decoding, so that "%2B" stays a plus.
    that.param = function (name) {
        var pairs = location.search.replace(/^\?/, '').split('&');
        for (var i = 0; i < pairs.length; i++) {
            var at = pairs[i].indexOf('=');
            var key = at === -1 ? pairs[i] : pairs[i].substring(0, at);
            if (key === name) {
                var value = at === -1 ? '' : pairs[i].substring(at + 1).replace(/\+/g, ' ');
                try {
                    return decodeURIComponent(value);
                } catch (e) {
                    return value;
                }
            }
        }
        return '';
    };

    that.replaceUrlParam = function (url, paramName, paramValue) {
        if (paramValue == null) {
            paramValue = '';
        }
        var pattern = new RegExp('\\b(' + paramName + '=).*?(&|#|$)');
        if (url.search(pattern) >= 0) {
            return url.replace(pattern, '$1' + paramValue + '$2');
        }
        url = url.replace(/[?#]$/, '');
        return url + (url.indexOf('?') > 0 ? '&' : '?') + paramName + '=' + paramValue;
    };

    that.render = function (templateString, data) {
        var conditionalMatches, conditionalPattern, copy;
        conditionalPattern = /\$\{\s*isset ([a-zA-Z]*) \s*\}(.*)\$\{\s*end\s*}/g;
        //since loop below depends on re.lastInxdex, we use a copy to capture any manipulations whilst inside the loop
        copy = templateString;
        while ((conditionalMatches = conditionalPattern.exec(templateString)) !== null) {
            if (data[conditionalMatches[1]]) {
                //valid key, remove conditionals, leave contents.
                copy = copy.replace(conditionalMatches[0], conditionalMatches[2]);
            } else {
                //not valid, remove entire section
                copy = copy.replace(conditionalMatches[0], '');
            }
        }

        // One pass with a callback, so that a substituted value is never rescanned
        // by a later key and never interpreted as a $& / $` / $' replacement
        // pattern. Unknown placeholders are left untouched.
        return copy.replace(/\$\{\s*([a-zA-Z0-9_]+)\s*\}/g, function (match, key) {
            if (!Object.prototype.hasOwnProperty.call(data, key)) {
                return match;
            }
            return data[key] == null ? '' : String(data[key]);
        });
    };

    that.lang = that.param("lang").trim();
    // A new search from this page stays in the language of the results.
    if (that.lang) {
        $('.search-box-side form, .search-page-form').each(function () {
            var form = $(this);
            if (!form.find('input[name="lang"]').length) {
                form.append($('<input type="hidden" name="lang">').val(that.lang));
            }
        });
    }

    // Portal layout: the button in the field of the search page empties it
    $('.search-page-clear').on('click', function () {
        $(this).closest('form').find('[name="s"]').val('').trigger('focus');
    });

    that.set = that.param("set").trim();
    // A new search from this page stays in the set the results are narrowed to.
    if (that.setTitle(that.set)) {
        $('.search-box-side form, .search-page-form').each(function () {
            var form = $(this);
            if (!form.find('input[name="set"]').length) {
                form.append($('<input type="hidden" name="set">').val(that.set));
            }
        });
    }
    // The tabs and the menu follow the set the results are narrowed to. With every set searched no
    // tab is the current one: the page is of no set, and the first tab would claim it.
    if (that.sets.length) {
        var shownSet = that.setTitle(that.set) ? that.set : '';
        $('.doc-sets a[data-doc-set]').each(function () {
            var on = $(this).attr('data-doc-set') === shownSet;
            $(this).attr('aria-current', on ? 'true' : null).parent().toggleClass('current', on);
        });
        $.each(that.sets, function (i, set) {
            if (set.id === shownSet && set.menu && window.docsSidebar) {
                window.docsSidebar.showMenu(set.menu);
            }
        });
    }
    that.searchQuery = that.param("s").trim();
    if (that.searchQuery) {
        that.search.val(that.searchQuery).closest('form').addClass('active');
        that.paged = that.param("paged") || 1;
        that.per_page = 10;
        that.pag_pages = 0;
        that.offset = 0;
        that.to_render = [];
        // Set before the search runs: executeSearch may finish synchronously.
        that.searchResults.addClass('loading');
        that.executeSearch();
    } else {
        that.message('data-enter-query', 'Please enter search query...');
    }

}(Docs.Search || {}));