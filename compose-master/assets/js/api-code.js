/*
  The switchers of the example blocks on an API operation page (layouts/partials/api/code-group.html):
  the language of the example request (a drop-down list) and the status of the example response (tabs).

  Every variant is in a <template> after the page content. The chosen language is remembered in localStorage,
  so the next operation page opens in it. Without JavaScript a block shows its first variant.
*/
(function () {
  'use strict';

  var KEY_LANG = 'api-code.lang';
  var store = {
    get: function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };

  function show(block, key) {
    var template = null;
    document.querySelectorAll('template[data-api-code="' + block.dataset.apiCode + '"]').forEach(function (t) {
      if (t.dataset.key === key) template = t;
    });
    if (!template) return false;
    var panel = block.querySelector('.api-code-panel');
    panel.replaceChildren(template.content.cloneNode(true));
    panel.scrollTop = 0;
    // The theme's Copy button copies this field
    var code = panel.querySelector('pre code');
    var text = code ? code.textContent.replace(/\n$/, '') : '';
    block.querySelector('.code-block-source').value = text;
    block.querySelector('.code-copy-btn').hidden = !text;
    return true;
  }

  // The title of the example request is a method and a path. One that does not fit loses the start
  // of the path, not its end, which is what tells the operations of a service apart:
  // "POST …/{client_id}/rotate-secret". The full text stays in the title attribute. What still
  // does not fit is cut at the right by the stylesheet, as it is without JavaScript.
  function fitTitle(label) {
    var full = label.title;
    var space = full.indexOf(' ');
    if (!full || space < 0) return;
    var fits = function (text) {
      label.textContent = text;
      return label.scrollWidth <= label.clientWidth;
    };
    if (fits(full)) return;
    var method = full.slice(0, space);
    var segments = full.slice(space + 1).split('/').filter(Boolean);
    for (var i = 1; i < segments.length; i++) {
      if (fits(method + ' \u2026/' + segments.slice(i).join('/'))) return;
    }
  }

  document.querySelectorAll('.api-code-samples').forEach(function (block) {
    var label = block.querySelector('.code-block-label[title]');
    if (label && typeof ResizeObserver !== 'undefined') {
      // Also runs once now, and again when the language list below takes its place in the bar
      new ResizeObserver(function () { fitTitle(label); }).observe(block);
    }
    var select = block.querySelector('.api-code-select');
    if (!select) return;
    select.hidden = false;
    if (label) fitTitle(label);
    var saved = store.get(KEY_LANG);
    if (saved && saved !== select.value && show(block, saved)) select.value = saved;
    select.addEventListener('change', function () {
      if (show(block, select.value)) store.set(KEY_LANG, select.value);
    });
    languageList(select);
  });

  // The language list as a button and a list with the languages' icons (assets/css/api-reference.css)
  // in place of the browser's own list, which cannot show them. The <select> stays in the page as
  // the value: choosing an item sets it and sends its "change".
  function languageList(select) {
    var options = Array.prototype.slice.call(select.options);
    var wrap = document.createElement('span');
    wrap.className = 'api-lang';
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'api-lang-button';
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-label', select.getAttribute('aria-label') || 'Language');
    var list = document.createElement('ul');
    list.className = 'api-lang-list';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    var items = options.map(function (option) {
      var item = document.createElement('li');
      item.setAttribute('role', 'option');
      item.setAttribute('data-value', option.value);
      item.tabIndex = -1;
      item.innerHTML = '<i class="api-lang-icon" data-lang="' + option.value + '"></i><span></span>';
      item.lastChild.textContent = option.textContent;
      list.appendChild(item);
      return item;
    });
    function sync() {
      var option = select.options[select.selectedIndex];
      button.innerHTML = '<i class="api-lang-icon" data-lang="' + option.value + '"></i><span></span>';
      button.lastChild.textContent = option.textContent;
      items.forEach(function (item) {
        item.setAttribute('aria-selected', item.getAttribute('data-value') === select.value ? 'true' : 'false');
      });
    }
    function place() {
      // Fixed to the window: the code block clips what is outside it
      var r = button.getBoundingClientRect();
      list.style.top = Math.round(r.bottom + 4) + 'px';
      list.style.left = Math.round(Math.max(8, Math.min(r.right - list.offsetWidth, window.innerWidth - list.offsetWidth - 8))) + 'px';
    }
    function close(focus) {
      if (list.hidden) return;
      list.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      if (focus) button.focus();
    }
    function open() {
      list.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      place();
      (list.querySelector('[aria-selected="true"]') || items[0]).focus();
    }
    function choose(item) {
      select.value = item.getAttribute('data-value');
      select.dispatchEvent(new Event('change'));
      sync();
      close(true);
    }
    button.addEventListener('click', function () { if (list.hidden) open(); else close(false); });
    button.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); open(); }
    });
    list.addEventListener('click', function (event) {
      var item = event.target.closest('[role="option"]');
      if (item) choose(item);
    });
    list.addEventListener('keydown', function (event) {
      var at = items.indexOf(document.activeElement);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        items[(at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        items[event.key === 'Home' ? 0 : items.length - 1].focus();
      } else if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (at >= 0) choose(items[at]);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      } else if (event.key === 'Tab') {
        close(false);
      }
    });
    document.addEventListener('click', function (event) { if (!wrap.contains(event.target)) close(false); });
    window.addEventListener('scroll', function () { close(false); }, {passive: true});
    window.addEventListener('resize', function () { close(false); });
    // Another block of the page changed the language
    select.addEventListener('change', sync);
    wrap.appendChild(button);
    wrap.appendChild(list);
    select.parentNode.insertBefore(wrap, select);
    select.hidden = true;
    sync();
  }

  document.querySelectorAll('.api-code-responses').forEach(function (block) {
    var list = block.querySelector('.api-code-tabs');
    if (!list) return;
    var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
    // The tabs name the status: the plain title is for a page without JavaScript
    block.querySelector('.code-block-label').hidden = true;
    list.hidden = false;
    block.querySelector('.code-copy-btn').hidden = !block.querySelector('.code-block-source').value;

    // Tabs that do not fit are scrolled to. The side that hides some fades out (the stylesheet) and
    // gets an arrow for a mouse; the arrow keys reach every tab, so the arrows are not tab stops.
    var wrap = document.createElement('span');
    wrap.className = 'api-code-tabs-wrap';
    list.parentNode.insertBefore(wrap, list);
    wrap.appendChild(list);
    function arrow(side, text, direction) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'api-code-scroll api-code-scroll-' + side;
      button.textContent = text;
      button.tabIndex = -1;
      button.setAttribute('aria-hidden', 'true');
      button.hidden = true;
      button.addEventListener('click', function () {
        list.scrollBy({ left: direction * Math.max(80, list.clientWidth * 0.6), behavior: 'smooth' });
      });
      wrap.appendChild(button);
      return button;
    }
    var toStart = arrow('start', '\u2039', -1);
    var toEnd = arrow('end', '\u203a', 1);
    function cuts() {
      var start = list.scrollLeft > 1;
      var end = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
      list.classList.toggle('is-cut-start', start);
      list.classList.toggle('is-cut-end', end);
      toStart.hidden = !start;
      toEnd.hidden = !end;
    }
    list.addEventListener('scroll', cuts, { passive: true });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(cuts).observe(list);
    cuts();

    function select(tab, focus) {
      if (!show(block, tab.dataset.key)) return;
      tabs.forEach(function (t) {
        t.setAttribute('aria-selected', t === tab ? 'true' : 'false');
        t.tabIndex = t === tab ? 0 : -1;
      });
      if (focus) tab.focus();
      if (tab.scrollIntoView) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    list.addEventListener('click', function (event) {
      var tab = event.target.closest('[role="tab"]');
      if (tab) select(tab, false);
    });
    list.addEventListener('keydown', function (event) {
      var i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      var next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      select(tabs[(next + tabs.length) % tabs.length], true);
    });
  });
})();
