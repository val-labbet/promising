/*

A dom of the least that promising needs, to run its tests in JavaScriptCore (jsc), outside a
browser: elements, events, the address, fetch from the files. Nothing is drawn or laid out
(no sizes, no scrolling), and Leaflet is not loaded. Run from the promising folder:

  jsc system/test/jsc/run.js          the system's tests, the map's among them
  jsc system/test/jsc/scenarios.js    the map and its legend on the site's own data

(jsc: /System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc)

*/
var window = this;
var self = this;

function Node() {}
Node.prototype.append = function (...cs) {
  for (let c of cs) {
    if (!(c instanceof Node)) c = new Text(String(c));
    if (c.nodeType === 11) { const k = c.childNodes.slice(); c.childNodes = []; k.forEach(x => this.append(x)); continue; }
    if (c.parentNode) c.remove();
    c.parentNode = this; this.childNodes.push(c);
  }
};
Node.prototype.prepend = function (...cs) { const rest = this.childNodes.splice(0); this.append(...cs, ...rest); };
Node.prototype.replaceChildren = function (...cs) { this.childNodes.forEach(c => c.parentNode = null); this.childNodes = []; this.append(...cs); };
Node.prototype.appendChild = function (c) { this.append(c); return c; };
Node.prototype.remove = function () { const p = this.parentNode; if (p) { p.childNodes = p.childNodes.filter(c => c !== this); this.parentNode = null; } };
Node.prototype.before = function (...cs) { const p = this.parentNode; const i = p.childNodes.indexOf(this); const ns = cs.map(c => c instanceof Node ? c : new Text(String(c))); ns.forEach(n => { if (n.parentNode) n.remove(); n.parentNode = p; }); p.childNodes.splice(p.childNodes.indexOf(this), 0, ...ns); };
Node.prototype.after = function (...cs) { const p = this.parentNode; const ns = cs.map(c => c instanceof Node ? c : new Text(String(c))); ns.forEach(n => { if (n.parentNode) n.remove(); n.parentNode = p; }); p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, ...ns); };
Node.prototype.contains = function (n) { for (; n; n = n.parentNode) if (n === this) return true; return false; };
Object.defineProperty(Node.prototype, 'textContent', { configurable: true,
  get() { return this.nodeType === 3 ? this.data : this.childNodes.map(c => c.textContent).join(''); },
  set(v) { if (this.nodeType === 3) this.data = String(v); else this.replaceChildren(String(v)); } });
Object.defineProperty(Node.prototype, 'children', { get() { return this.childNodes.filter(c => c.nodeType === 1); } });
Object.defineProperty(Node.prototype, 'firstChild', { get() { return this.childNodes[0] || null; } });
Object.defineProperty(Node.prototype, 'isConnected', { get() { let n = this; while (n.parentNode) n = n.parentNode; return n === document.documentElement; } });

function Text(d) { this.nodeType = 3; this.data = d; this.childNodes = []; this.parentNode = null; }
Text.prototype = Object.create(Node.prototype);
function Fragment() { this.nodeType = 11; this.childNodes = []; }
Fragment.prototype = Object.create(Node.prototype);

function Element(tag) {
  this.nodeType = 1; this.tagName = tag.toUpperCase(); this.localName = tag.toLowerCase();
  this.childNodes = []; this.parentNode = null; this._attrs = []; this.listeners = {};
  this.scrollTop = 0; this.selectionStart = 0; this.selectionEnd = 0; this.hidden = false;
  const el = this;
  this.dataset = new Proxy({}, {
    set(t, k, v) { el.setAttribute('data-' + k.replace(/[A-Z]/g, c => '-' + c.toLowerCase()), v); return true; },
    get(t, k) { return el.getAttribute('data-' + String(k).replace(/[A-Z]/g, c => '-' + c.toLowerCase())) ?? undefined; },
    has(t, k) { return el.hasAttribute('data-' + String(k).replace(/[A-Z]/g, c => '-' + c.toLowerCase())); } });
  const props = {};
  this.style = { setProperty(k, v) { props[k] = v; }, removeProperty(k) { delete props[k]; }, getPropertyValue: k => props[k] ?? '' };
  const list = () => (el.getAttribute('class') || '').split(/\s+/).filter(Boolean);
  this.classList = {
    add: (...cs) => el.setAttribute('class', [...new Set([...list(), ...cs])].join(' ')),
    remove: (...cs) => el.setAttribute('class', list().filter(c => !cs.includes(c)).join(' ')),
    contains: c => list().includes(c),
    toggle: (c, on) => { on = on === undefined ? !list().includes(c) : on; on ? el.classList.add(c) : el.classList.remove(c); return on; },
    [Symbol.iterator]: () => list()[Symbol.iterator](),
  };
}
Element.prototype = Object.create(Node.prototype);
Object.defineProperty(Element.prototype, 'value', { configurable: true, get() { return this._value ?? this.getAttribute('value') ?? ''; }, set(v) { this._value = String(v); } });
Element.prototype.setAttribute = function (k, v) { const a = this._attrs.find(a => a.name === k); if (a) a.value = String(v); else this._attrs.push({ name: k, value: String(v) }); if (k === 'hidden') this.hidden = true; };
Element.prototype.getAttribute = function (k) { const a = this._attrs.find(a => a.name === k); return a ? a.value : null; };
Element.prototype.hasAttribute = function (k) { return this._attrs.some(a => a.name === k); };
Element.prototype.removeAttribute = function (k) { this._attrs = this._attrs.filter(a => a.name !== k); if (k === 'hidden') this.hidden = false; };
Object.defineProperty(Element.prototype, 'attributes', { get() { return this._attrs; } });
Object.defineProperty(Element.prototype, 'className', { get() { return this.getAttribute('class') || ''; }, set(v) { this.setAttribute('class', v); } });
Object.defineProperty(Element.prototype, 'id', { get() { return this.getAttribute('id') || ''; }, set(v) { this.setAttribute('id', v); } });
Element.prototype.addEventListener = function (t, f) { (this.listeners[t] ||= []).push(f); };
Element.prototype.removeEventListener = function (t, f) { this.listeners[t] = (this.listeners[t] || []).filter(x => x !== f); };
Element.prototype.dispatchEvent = function (e) {
  e.target ||= this; e.preventDefault ||= function () { this.defaultPrevented = true; };
  for (let n = this; n; n = n.parentNode) (n.listeners?.[e.type] || []).forEach(f => f.call(n, e));
  return !e.defaultPrevented;
};
Element.prototype.click = function () { this.dispatchEvent({ type: 'click', button: 0 }); if (this.tagName === 'BUTTON' && (this.getAttribute('type') || 'submit') === 'submit') { const f = this.closest('form'); if (f) f.dispatchEvent({ type: 'submit' }); } };
Element.prototype.focus = function () { document.activeElement = this; };
Element.prototype.blur = function () { if (document.activeElement === this) document.activeElement = document.body; };
Element.prototype.setSelectionRange = function (a, b) { this.selectionStart = a; this.selectionEnd = b; };
Element.prototype.setPointerCapture = function () {};
Element.prototype.scrollIntoView = function () {};
Element.prototype.getBoundingClientRect = function () { return { top: 0, left: 0, right: 680, bottom: 0, width: 680, height: 0 }; };
Element.prototype.setRangeText = function (t, a, b) { this.value = this.value.slice(0, a) + t + this.value.slice(b); this.selectionStart = this.selectionEnd = a + t.length; };

// Selectors: tag, .class, #id, [attr], [attr=value], :not() skipped; descendant combinator by spaces; lists by commas
function simple(el, s) {
  const parts = s.match(/^([a-z0-9*-]*)((?:[.#][\w-]+|\[[^\]]+\])*)$/i);
  if (!parts) return false;
  if (parts[1] && parts[1] !== '*' && el.tagName !== parts[1].toUpperCase()) return false;
  for (const p of parts[2].match(/[.#][\w-]+|\[[^\]]+\]/g) || []) {
    if (p[0] === '.' && !el.classList.contains(p.slice(1))) return false;
    if (p[0] === '#' && el.id !== p.slice(1)) return false;
    if (p[0] === '[') { const [k, v] = p.slice(1, -1).split('='); if (!el.hasAttribute(k)) return false; if (v !== undefined && el.getAttribute(k) !== v.replace(/^["']|["']$/g, '')) return false; }
  }
  return true;
}
function matches(el, selector) {
  return selector.split(',').some(sel => {
    const chain = sel.trim().split(/\s+/);
    if (!simple(el, chain[chain.length - 1])) return false;
    let n = el.parentNode;
    for (let i = chain.length - 2; i >= 0; i--) { while (n && !(n.nodeType === 1 && simple(n, chain[i]))) n = n.parentNode; if (!n) return false; n = n.parentNode; }
    return true;
  });
}
Element.prototype.matches = function (s) { return matches(this, s); };
Element.prototype.closest = function (s) { for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matches(n, s)) return n; return null; };
Node.prototype.querySelectorAll = function (s) { const out = []; const walk = n => n.childNodes.forEach(c => { if (c.nodeType === 1) { if (matches(c, s)) out.push(c); walk(c); } }); walk(this); return out; };
Node.prototype.querySelector = function (s) { return this.querySelectorAll(s)[0] || null; };

var document = {
  createElement: t => Object.assign(new Element(t), { namespaceURI: 'http://www.w3.org/1999/xhtml' }), createElementNS: (ns, t) => Object.assign(new Element(t), { namespaceURI: ns }),
  createTextNode: d => new Text(String(d)), createDocumentFragment: () => new Fragment(),
  documentElement: new Element('html'), head: new Element('head'), body: new Element('body'),
  title: '', activeElement: null, fullscreenElement: null,
  listeners: {},
  addEventListener(t, f) { (this.listeners[t] ||= []).push(f); },
  execCommand: () => false,
  querySelector(s) { return this.documentElement.querySelector(s); },
  querySelectorAll(s) { return this.documentElement.querySelectorAll(s); },
};
document.documentElement.append(document.head, document.body);
document.activeElement = document.body;

var location = { origin: 'http://localhost', pathname: '/promising/site/', search: '', hash: '', href: 'http://localhost/promising/site/' };
var history = {
  state: null,
  pushState(s, t, url) { this.go(url); }, replaceState(s, t, url) { this.go(url); },
  go(url) { const q = url.indexOf('?'); location.search = q < 0 ? '' : url.slice(q); location.href = location.origin + url; },
  back() {},
};
function URLSearchParams(init = '') {
  this.list = [];
  if (typeof init === 'string') for (const p of init.replace(/^\?/, '').split('&').filter(Boolean)) { const [k, v = ''] = p.split('='); this.list.push([decodeURIComponent(k), decodeURIComponent(v.replace(/\+/g, ' '))]); }
  else for (const [k, v] of (Array.isArray(init) ? init : Object.entries(init))) this.list.push([k, String(v)]);
}
URLSearchParams.prototype.append = function (k, v) { this.list.push([k, String(v)]); };
URLSearchParams.prototype.get = function (k) { const e = this.list.find(e => e[0] === k); return e ? e[1] : null; };
URLSearchParams.prototype.has = function (k) { return this.list.some(e => e[0] === k); };
URLSearchParams.prototype.toString = function () { return this.list.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v).replace(/%20/g, '+')).join('&'); };
URLSearchParams.prototype[Symbol.iterator] = function () { return this.list[Symbol.iterator](); };
function URL(href, base) { const full = href.startsWith('http') ? href : location.origin + (href.startsWith('?') ? location.pathname + href : href); const q = full.indexOf('?'); this.href = full; this.origin = location.origin; this.pathname = full.slice(location.origin.length, q < 0 ? undefined : q); this.searchParams = new URLSearchParams(q < 0 ? '' : full.slice(q)); }
function FormData(form) {
  const out = [];
  form.querySelectorAll('input, select, textarea').forEach(e => { const n = e.getAttribute('name'); if (n) out.push([n, e.value ?? '']); });
  return out;
}
function Event(type) { this.type = type; }
var Storage = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
var localStorage = Storage(), sessionStorage = Storage();
var innerWidth = 1400, innerHeight = 900, scrollY = 0;
function scrollTo(x, y) { scrollY = y; window.scrollY = y; }
function addEventListener() {}
function getComputedStyle() { return { getPropertyValue: () => '' }; }
var console = { log() {}, warn: (...a) => print('WARN', ...a), error: (...a) => print('ERROR', ...a), info() {} };

// fetch reads files from the repository, relative to site/
var ROOT = '';
function fetch(url) {
  const path = ROOT + 'site/' + url.split('?')[0];
  try {
    const t = read(path);
    return Promise.resolve({ ok: true, status: 200, headers: { get: () => path.endsWith('.json') ? 'application/json' : 'text/yaml' }, text: () => Promise.resolve(t), json: () => Promise.resolve(JSON.parse(t)) });
  } catch (e) {
    return Promise.resolve({ ok: false, status: 404, headers: { get: () => '' }, text: () => Promise.resolve(''), json: () => Promise.reject(e) });
  }
}

var tick = async (n = 30) => { for (let i = 0; i < n; i++) await null; };
var sleep = ms => new Promise(r => setTimeout(r, ms));
function find(n, f, out = []) { if (n.nodeType === 1 && f(n)) out.push(n); (n.childNodes || []).forEach(c => find(c, f, out)); return out; }

// Load the site as index.html does (without the backend), into #app
function boot() {
  const app = new Element('div'); app.setAttribute('id', 'app'); document.body.append(app);
  const html = read(ROOT + 'site/index.html');
  for (const m of html.matchAll(/<script src="([^"]+)"/g)) {
    if (m[1].includes('backend.js') || m[1].includes('leaflet')) continue;
    load(ROOT + 'site/' + m[1]);
  }
  return app;
}

URLSearchParams.prototype.set = function (k, v) { const i = this.list.findIndex(e => e[0] === k); this.list = this.list.filter(e => e[0] !== k); this.list.splice(i < 0 ? this.list.length : i, 0, [k, String(v)]); };
Element.prototype.dispatchEvent = function (e) {
  e.target ||= this; e.preventDefault ||= function () { this.defaultPrevented = true; };
  let top = this;
  for (let n = this; n; n = n.parentNode) { (n.listeners?.[e.type] || []).forEach(f => f.call(n, e)); top = n; }
  if (top === document.documentElement) (document.listeners[e.type] || []).forEach(f => f.call(document, e));
  return !e.defaultPrevented;
};
Object.defineProperty(Element.prototype, 'href', { configurable: true, get() { const h = this.getAttribute('href') || ''; return h.startsWith('http') || h.startsWith('data:') ? h : location.origin + (h.startsWith('?') ? location.pathname + h : h); }, set(v) { this.setAttribute('href', v); } });
Object.defineProperty(Element.prototype, 'type', { configurable: true, get() { return this.getAttribute('type') || (this.tagName === 'BUTTON' ? 'submit' : this.tagName === 'INPUT' ? 'text' : undefined); }, set(v) { this.setAttribute('type', v); } });
Node.prototype.insertBefore = function (n, ref) { if (!ref) return this.append(n); if (n.parentNode) n.remove(); n.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(ref), 0, n); return n; };
if (typeof clearTimeout === 'undefined') {
  const later = setTimeout, off = new Set(); let n = 0;
  this.setTimeout = (f, ms) => { const id = ++n; later(() => { if (!off.has(id)) f(); }, ms); return id; };
  this.clearTimeout = id => off.add(id);
}
if (typeof performance === 'undefined') this.performance = { now: () => Date.now() };
if (typeof requestAnimationFrame === 'undefined') this.requestAnimationFrame = f => setTimeout(f, 16);

// Sizes, all the same: enough for code that waits for an element to have one (nothing is laid out)
for (const [k, v] of Object.entries({ clientWidth: 800, clientHeight: 600, offsetWidth: 300, offsetHeight: 30, offsetLeft: 10, scrollHeight: 2000 })) {
  Object.defineProperty(Element.prototype, k, { configurable: true, get() { return v; } });
}
// The svg an svg element is in
Object.defineProperty(Element.prototype, 'ownerSVGElement', { configurable: true,
  get() { for (let n = this.parentNode; n; n = n.parentNode) if (n.tagName === 'SVG') return n; return null; } });
var MutationObserver = function () { return { observe() {}, disconnect() {} }; };
