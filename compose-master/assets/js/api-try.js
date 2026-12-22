/*
  "Try it" for the API reference pages (layouts/_default/api.html).

  The reader enters the address of their API and an access token. Requests go straight from the
  browser to that API; nothing is sent to the docs site. The address and the token are
  kept in sessionStorage, so they last while the tab is open and are gone when it closes.

  Each operation page carries its form description in <script class="api-try-data"> (written by
  the site's generator). Without JavaScript the page simply has no "Try it" button.
*/
(function () {
  'use strict';

  var dataTag = document.querySelector('script.api-try-data');
  var bar = document.querySelector('.api-endpoint');
  if (!dataTag || !bar || typeof HTMLDialogElement === 'undefined') return;

  var op;
  try { op = JSON.parse(dataTag.textContent); } catch (e) { return; }

  // The texts of the dialog. A site translates any of them with the i18n key "api-try-<id>"
  // (layouts/_default/api.html passes the translations it finds in <script class="api-try-strings">).
  var TEXT = {
      "token-placeholder": "Access token",
      "forget": "Forget connection",
      "path-params": "Path parameters",
      "query-params": "Query parameters",
      "headers": "Headers",
      "select": "Select…",
      "not-set": "(not set)",
      "required": "required",
      "body": "Body",
      "confirm": "This request changes data. Send it.",
      "send": "Send request",
      "reset": "Reset",
      "copy": "Copy",
      "copied": "Copied",
      "close": "Close",
      "response-here": "The response appears here.",
      "your-platform": "Connection",
      "address": "API address",
      "address-hint": "The address of the API. Requests go from your browser straight to it.",
      "token": "Access token",
      "token-hint": "Sent as Authorization: Bearer. Kept in this tab only, until you close it.",
      "error-address": "Enter the address of the API, starting with https://",
      "error-token": "Enter an access token.",
      "error-required": "Fill in {name}.",
      "error-dots": "{name} cannot be \"{value}\".",
      "error-json": "The body is not valid JSON: {error}",
      "error-confirm": "Tick the box to confirm that this request changes data.",
      "hint-401": "The API rejected the token. It may have expired: paste a new one.",
      "hint-403": "The token is valid, but its roles do not allow this operation.",
      "no-body": "No response body.",
      "sending": "Sending…",
      "error-network": "The browser could not reach the API. Check the address, that this computer can reach it over HTTPS with a trusted certificate, and that the API accepts requests from other sites.",
      "open": "Try it"
  };
  var strings = {};
  try { strings = JSON.parse((document.querySelector('script.api-try-strings') || {}).textContent || '{}'); } catch (e) {}
  function T(id) { return strings[id] || TEXT[id]; }

  var KEY_URL = 'api-try.url';
  var KEY_TOKEN = 'api-try.token';
  var store = {
    get: function (k) { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set: function (k, v) { try { v ? sessionStorage.setItem(k, v) : sessionStorage.removeItem(k); } catch (e) {} }
  };

  // el('div.cls', {attr: value}, child, 'text', …)
  function el(spec, attrs) {
    var parts = spec.split('.');
    var node = document.createElement(parts[0] || 'div');
    if (parts.length > 1) node.className = parts.slice(1).join(' ');
    var i = 1;
    if (attrs && typeof attrs === 'object' && !(attrs instanceof Node)) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'text') node.textContent = attrs[k];
        else if (attrs[k] !== false && attrs[k] != null) node.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
      });
      i = 2;
    }
    for (; i < arguments.length; i++) {
      var child = arguments[i];
      if (child == null) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function field(label, input, hint) {
    return el('label.api-try-field', el('span.api-try-label', label), input, hint ? el('span.api-try-hint', { text: hint }) : null);
  }

  // ---- dialog ---------------------------------------------------------------------------
  var urlInput = el('input', { type: 'url', placeholder: op.server || 'https://api.example.com', autocomplete: 'off', spellcheck: 'false' });
  var tokenInput = el('input', { type: 'password', placeholder: T('token-placeholder'), autocomplete: 'off', spellcheck: 'false' });
  var forget = el('button.api-try-link', { type: 'button', text: T('forget') });
  urlInput.value = store.get(KEY_URL);
  tokenInput.value = store.get(KEY_TOKEN);

  var paramInputs = [];
  var groups = { path: T('path-params'), query: T('query-params'), header: T('headers') };
  var paramSection = el('div');
  Object.keys(groups).forEach(function (where) {
    var list = (op.params || []).filter(function (p) { return p.in === where; });
    if (!list.length) return;
    paramSection.appendChild(el('h3', { text: groups[where] }));
    list.forEach(function (p) {
      var input;
      if (p.enum && p.enum.length) {
        input = el('select', el('option', { value: '', text: p.required ? T('select') : T('not-set') }));
        p.enum.forEach(function (v) { input.appendChild(el('option', { value: String(v), text: String(v) })); });
      } else {
        input = el('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: p.type });
      }
      var name = el('span.api-try-label');
      name.appendChild(el('code', { text: p.name }));
      if (p.required) name.appendChild(el('span.api-required', { text: T('required') }));
      paramSection.appendChild(el('label.api-try-field', name, input));
      paramInputs.push({ param: p, input: input });
    });
  });

  var bodyInput = null;
  if (op.body) {
    bodyInput = el('textarea', { rows: '9', spellcheck: 'false' });
    bodyInput.value = op.body.example;
    paramSection.appendChild(el('h3', { text: T('body') }));
    paramSection.appendChild(el('label.api-try-field', el('span.api-try-label', op.body.media), bodyInput));
  }

  var writes = op.method !== 'GET';
  var confirmBox = el('input', { type: 'checkbox' });
  var confirmRow = writes
    ? el('label.api-try-confirm', confirmBox, T('confirm'))
    : null;
  var send = el('button.api-try-send', { type: 'submit', text: T('send') });
  var reset = el('button.api-try-reset', { type: 'button', text: T('reset') });
  var problem = el('p.api-try-problem', { role: 'alert', hidden: true });

  var badge = bar.querySelector('.api-method').cloneNode(true);
  // The name of the operation: the title of the page
  var heading = document.querySelector('.main h1');
  var title = el('span.api-try-title', { text: T('open') + (heading ? ' \u00b7 ' + heading.textContent.trim() : '') });
  var close = el('button.api-try-close', { type: 'button', 'aria-label': T('close'), text: '×' });
  var responseBox = el('div.api-try-response',
    el('p.api-try-empty', { text: T('response-here') }));

  var form = el('form.api-try-form', { novalidate: true },
    el('h3', { text: T('your-platform') }),
    field(T('address'), urlInput, T('address-hint')),
    field(T('token'), tokenInput, T('token-hint')),
    forget,
    paramSection,
    confirmRow,
    problem,
    el('div.api-try-actions', send, reset));

  var dialog = el('dialog.api-try', { 'aria-label': T('open') },
    el('div.api-try-head', badge, title, close),
    el('div.api-try-path', el('code', { text: op.path })),
    el('div.api-try-body', form, responseBox));
  document.body.appendChild(dialog);

  // ---- behaviour ------------------------------------------------------------------------
  function fail(message) {
    problem.textContent = message;
    problem.hidden = false;
  }

  function buildRequest() {
    // The address as the browser reads it, not as it looks: https only (http for this computer),
    // and nothing that would send the request, with the token, somewhere else than shown
    var address;
    try { address = new URL(urlInput.value.trim()); } catch (e) { address = null; }
    var local = address && address.protocol === 'http:' && (address.hostname === 'localhost' || address.hostname === '127.0.0.1');
    if (!address || !(address.protocol === 'https:' || local) || address.username || address.password || address.search || address.hash) {
      throw new Error(T('error-address'));
    }
    var base = address.origin + address.pathname.replace(/\/+$/, '');
    var token = tokenInput.value.trim().replace(/^Bearer\s+/i, '');
    if (!token) throw new Error(T('error-token'));
    var path = op.path;
    var query = [];
    var headers = { Authorization: 'Bearer ' + token, Accept: 'application/json, application/problem+json' };
    paramInputs.forEach(function (item) {
      var p = item.param;
      var value = item.input.value.trim();
      if (!value) {
        if (p.required) throw new Error(T('error-required').replace('{name}', p.name));
        return;
      }
      if (p.in === 'path') {
        // "." and ".." would be resolved by the browser into another path than the one shown
        if (value === '.' || value === '..') throw new Error(T('error-dots').replace('{name}', p.name).replace('{value}', value));
        path = path.replace('{' + p.name + '}', encodeURIComponent(value));
      }
      else if (p.in === 'query') query.push(encodeURIComponent(p.name) + '=' + encodeURIComponent(value));
      else if (p.in === 'header') headers[p.name] = value;
    });
    var init = { method: op.method, headers: headers, credentials: 'omit', cache: 'no-store', redirect: 'error' };
    if (bodyInput && bodyInput.value.trim()) {
      if (/json/.test(op.body.media)) {
        try { JSON.parse(bodyInput.value); } catch (e) { throw new Error(T('error-json').replace('{error}', e.message)); }
      }
      headers['Content-Type'] = op.body.media;
      init.body = bodyInput.value;
    }
    if (writes && !confirmBox.checked) throw new Error(T('error-confirm'));
    store.set(KEY_URL, base);
    store.set(KEY_TOKEN, token);
    return { url: base + path + (query.length ? '?' + query.join('&') : ''), init: init };
  }

  // A block of code as on the page: its kind and "Copy" on a bar, the text under it
  function codeBox(kind, text) {
    var copy = el('button.api-try-copy', { type: 'button', text: T('copy') });
    copy.addEventListener('click', function () {
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(text).then(function () {
        copy.textContent = T('copied');
        setTimeout(function () { copy.textContent = T('copy'); }, 1500);
      }, function () {});
    });
    return el('div.api-try-code', el('div.api-try-code-bar', el('span', { text: kind }), copy), el('pre', { tabindex: '0', text: text }));
  }

  function showResponse(status, statusText, ms, headers, text) {
    var pretty = text;
    try { pretty = JSON.stringify(JSON.parse(text), null, 2); } catch (e) {}
    var ok = status >= 200 && status < 400;
    var head = el('div.api-try-status',
      el('span.api-status.' + (ok ? 'api-ok' : 'api-fail'), { text: String(status) }),
      el('span', { text: statusText || '' }),
      el('span.api-try-time', { text: ms + ' ms' }));
    var meta = el('dl.api-try-headers');
    headers.forEach(function (pair) {
      meta.appendChild(el('dt', { text: pair[0] }));
      meta.appendChild(el('dd', { text: pair[1] }));
    });
    var hint = null;
    if (status === 401) hint = T('hint-401');
    if (status === 403) hint = T('hint-403');
    var parts = [head, hint ? el('p.api-try-hint', { text: hint }) : null, headers.length ? meta : null,
      text ? codeBox(/^\s*[\[{]/.test(pretty) ? 'json' : 'text', pretty) : el('p.api-try-empty', { text: T('no-body') })];
    responseBox.replaceChildren.apply(responseBox, parts.filter(Boolean));
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    problem.hidden = true;
    var request;
    try { request = buildRequest(); } catch (e) { fail(e.message); return; }
    send.disabled = true;
    send.textContent = T('sending');
    var started = performance.now();
    fetch(request.url, request.init).then(function (response) {
      return response.text().then(function (text) {
        var shown = [];
        ['etag', 'x-request-id', 'location', 'www-authenticate'].forEach(function (name) {
          var value = response.headers.get(name);  // only headers the platform exposes to other sites
          if (value) shown.push([name, value]);
        });
        showResponse(response.status, response.statusText, Math.round(performance.now() - started), shown, text);
      });
    }).catch(function () {
      // The browser gives no detail for a failed cross-site request.
      fail(T('error-network'));
    }).then(function () {
      send.disabled = false;
      send.textContent = T('send');
      confirmBox.checked = false;
    });
  });

  // The parameters and the body as the dialog opened with them, and no response; the connection stays
  reset.addEventListener('click', function () {
    paramInputs.forEach(function (item) { item.input.value = ''; });
    if (bodyInput) bodyInput.value = op.body.example;
    confirmBox.checked = false;
    problem.hidden = true;
    responseBox.replaceChildren(el('p.api-try-empty', { text: T('response-here') }));
  });

  forget.addEventListener('click', function () {
    store.set(KEY_URL, '');
    store.set(KEY_TOKEN, '');
    urlInput.value = '';
    tokenInput.value = '';
    urlInput.focus();
  });
  close.addEventListener('click', function () { dialog.close(); });
  dialog.addEventListener('click', function (event) { if (event.target === dialog) dialog.close(); });

  var open = el('button.api-try-open', { type: 'button', text: T('open') });
  open.addEventListener('click', function () {
    problem.hidden = true;
    dialog.showModal();
    (urlInput.value ? (tokenInput.value ? send : tokenInput) : urlInput).focus();
  });
  bar.appendChild(open);
})();
