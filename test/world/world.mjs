// A small world for the real modules: a clock that runs as fast as the computer can, laptops that sleep and lose their internet, windows with a pretend page, and the real room of the worker.
// Two laptops, a phone and a whole minute of a show take less than a second here, so rare moments can be tried again and again. What a browser itself does (how long a film loads, full screen, clicks) only the other tests can show.
// It needs node --experimental-vm-modules. two-laptops.test.mjs starts itself again with it.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { webcrypto } from 'node:crypto';

const HERE = path.dirname(new URL(import.meta.url).pathname), SRC = process.env.SRC_OF_SHOW || path.resolve(HERE, '../..');

// ---------------------------------------------------------------- time
let T = 0, seq = 0; const BASE = Date.UTC(2027, 0, 2, 12, 0, 0); // noon: the same evening for all
const heap = []; // sorted by time
function push(e) { let i = heap.length; heap.push(e); while (i > 0) { const p = (i - 1) >> 1; if (less(heap[i], heap[p])) { [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } else break; } }
const less = (a, b) => a.at < b.at || a.at === b.at && a.seq < b.seq;
function pop() { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i, l = 2 * i + 1, r = l + 1; if (l < heap.length && less(heap[l], heap[m])) m = l; if (r < heap.length && less(heap[r], heap[m])) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return top; }
export const now = () => T;
export function at(ms, fn, win = null) { const e = { at: T + Math.max(0, ms), seq: ++seq, fn, win, off: false }; push(e); return e; }
const flush = () => new Promise(r => setImmediate(r));
export async function run(ms) {
  const until = T + ms;
  while (heap.length && heap[0].at <= until) {
    const e = pop(); if (e.off || e.win?.closed) continue; T = Math.max(T, e.at);
    if (e.win?.machine.asleep) { e.win.machine.late.push(e); continue; }
    try { e.fn(); } catch (error) { report(e.win, error); } await flush();
  }
  T = until;
}
export const errors = []; export function report(win, error) { const text = `${win?.name || '?'}: ${error?.stack?.split('\n').slice(0, 4).join(' | ') || error}`; errors.push(text); if (process.env.LOUD) console.log('   !!', text); }
process.on('unhandledRejection', e => report(null, e));

// ---------------------------------------------------------------- the room, the real class of the worker
const sockets = new Set(); let keep = new Map();
class ServerSide { // the end of a socket inside the room
  constructor(client) { this.client = client; this.open = true; this.tags = []; this.note = null; }
  serializeAttachment(x) { this.note = structuredClone(x); } deserializeAttachment() { return structuredClone(this.note); }
  send(data) { if (!this.open) throw new Error('closed'); this.client.down(typeof data === 'string' ? data : data.slice().buffer); }
  close() { this.open = false; this.client.cutByRoom(); }
}
let room = null;
async function makeRoom() {
  keep = new Map(); const accepted = new Set(), id = { equals: () => true }; const env = { ROOM: { idFromName: () => id } };
  const ctx = { id, setWebSocketAutoResponse() {}, storage: { get: async k => structuredClone(keep.get(k)), put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) keep.set(a, structuredClone(b)); else keep.set(k, structuredClone(v)); }, list: async () => keep, delete: async k => keep.delete(k), getAlarm: async () => null, setAlarm: async () => {}, deleteAlarm: async () => {} },
    getWebSockets: tag => [...accepted].filter(w => w.open && (!tag || w.tags.includes(tag))), acceptWebSocket: (ws, tags) => { ws.tags = tags; accepted.add(ws); }, blockConcurrencyWhile: fn => fn() };
  const g = { console, structuredClone, TextEncoder, TextDecoder, URL, crypto: webcrypto, WebSocketRequestResponsePair: class {}, Response: class { constructor(body, init = {}) { Object.assign(this, { status: init.status ?? 200, webSocket: init.webSocket, body }); } }, WebSocketPair: class { constructor() { this[0] = {}; this[1] = joining; } }, Date: dateFor({ offset: 0 }), setTimeout, clearTimeout };
  const c = vm.createContext(g); const cache = new Map();
  const load = async (spec, from) => {
    if (spec === 'cloudflare:workers') return synthetic({ DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } }, c);
    if (spec.endsWith('leaving.js')) return synthetic({ clear: async () => {}, leave: async () => {} }, c); if (spec.endsWith('place.js')) return synthetic({ firstRoom: () => id }, c);
    const file = spec.includes('public/js/') ? path.join(SRC, 'public/js', path.basename(spec)) : path.resolve(path.dirname(from), spec); if (cache.has(file)) return cache.get(file); const m = new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { context: c, identifier: file }); cache.set(file, m); return m;
  };
  const m = new vm.SourceTextModule(fs.readFileSync(path.join(SRC, 'worker/room.js'), 'utf8'), { context: c, identifier: path.join(SRC, 'worker/room.js') }); await m.link((spec, ref) => load(spec, ref.identifier)); await m.evaluate();
  room = new m.namespace.Room(ctx, env); room.accepted = accepted; return room;
}
function synthetic(what, context) { const names = Object.keys(what); return new vm.SyntheticModule(names, function () { for (const n of names) this.setExport(n, what[n]); }, { context }); }

// ---------------------------------------------------------------- a laptop or a phone
const dateFor = m => class extends Date { constructor(...a) { if (a.length) super(...a); else super(BASE + T + m.offset); } static now() { return BASE + T + m.offset; } };
export class Machine {
  constructor(name, { sound = true, full = true, offset = 0, files = [], agent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140' } = {}) {
    Object.assign(this, { name, sound, mayFill: full, offset, agent, asleep: false, late: [], sleptFor: 0, sleptAt: 0, online: true, mode: 'up', windows: new Set(), local: new Map(), held: new Map(), waiting: [], channels: new Set(), extended: false, files: new Set(files), show: null, onlineShow: null, latency: 25 }); this.local.set('phone', `dev-${name}`);
  }
  get awake() { return T - this.sleptFor - (this.asleep ? T - this.sleptAt : 0); } // what plays stands still while it sleeps
  sleep() { if (this.asleep) return; this.asleep = true; this.sleptAt = T; }
  wake() { if (!this.asleep) return; this.asleep = false; this.sleptFor += T - this.sleptAt; for (const e of this.late.splice(0)) { e.at = T; e.seq = ++seq; push(e); } for (const s of sockets) if (s.machine === this) s.pump(); }
  // silent: nothing goes through, and nobody is told. cut: the sockets close on both sides.
  offline(how = 'silent') { this.online = false; this.mode = how; for (const w of this.windows) { w.nav.onLine = false; at(5, () => w.events.dispatchEvent(new Event('offline')), w); } if (how === 'cut') for (const s of [...sockets]) if (s.machine === this) s.cut(); }
  back() { this.online = true; this.mode = 'up'; for (const w of this.windows) { w.nav.onLine = true; at(300, () => w.events.dispatchEvent(new Event('online')), w); } for (const s of sockets) if (s.machine === this) at(300, () => s.pump()); }
  plug(on) { if (this.extended === on) return; this.extended = on; for (const w of this.windows) { w.screen.isExtended = on; at(20, () => w.screen.dispatchEvent(new Event('change')), w); } }
  say(name, data) { for (const c of this.channels) if (c.name === name) { const copy = structuredClone(data); at(0.5, () => c.onmessage?.({ data: copy }), c.win); } }
  // what a page of this laptop says to its projector window
  order(order, extra = {}) { this.say('wedding-show', { to: 'guest', order, ...extra }); }
  request(win, name, opts, cb) {
    if (typeof opts === 'function') { cb = opts; opts = {}; }
    return new Promise((ok, no) => {
      const grant = () => { const h = { name, win, no }; this.held.set(name, h); Promise.resolve().then(() => cb({ name })).then(v => { this.free(h); ok(v); }, e => { this.free(h); no(e); }); };
      if (opts.steal) { const old = this.held.get(name); if (old) { this.held.delete(name); old.no(new DOMException('stolen', 'AbortError')); } grant(); }
      else if (this.held.has(name)) { if (opts.ifAvailable) return void Promise.resolve(cb(null)).then(ok, no); this.waiting.push({ name, win, grant }); } else grant();
    });
  }
  free(h) { if (this.held.get(h.name) !== h) return; this.held.delete(h.name); const i = this.waiting.findIndex(w => w.name === h.name && !w.win.closed); if (i >= 0) this.waiting.splice(i, 1)[0].grant(); }
}

// ---------------------------------------------------------------- the socket of a window
let joining = null, turn = Promise.resolve(); // one after the other, so that the room's own pair belongs to the socket that asked
class Socket extends EventTarget {
  constructor(win, url) {
    super(); Object.assign(this, { win, machine: win.machine, readyState: 0, bufferedAmount: 0, ups: [], downs: [], server: null, as: new URL(url).searchParams.get('as') }); sockets.add(this);
    at(this.machine.latency * 2 + 30, () => { if (this.readyState !== 0) return; if (!this.machine.online || this.machine.asleep) return this.end(); turn = turn.then(() => this.join()).catch(e => report(win, e)); });
  }
  async join() {
    const server = this.server = new ServerSide(this); joining = server; this.readyState = 1; const opened = at(this.machine.latency, () => this.onopen?.({}), this.win);
    const r = await room.fetch({ url: `https://show/room?as=${this.as}` }); joining = null; if (r.status !== 101) { opened.off = true; this.server = null; this.end(); }
  }
  down(data) { this.downs.push(data); this.pump(); }
  send(data) { if (this.readyState !== 1) return; this.ups.push(data); this.pump(); }
  pump() {
    if (!this.machine.online || this.machine.asleep) return;
    for (const data of this.downs.splice(0)) at(this.machine.latency, () => { if (this.readyState === 1) this.onmessage?.({ data }); }, this.win);
    for (const data of this.ups.splice(0)) at(this.machine.latency, () => { if (!this.server?.open) return; if (data === 'ping') return this.down('pong'); Promise.resolve(room.webSocketMessage(this.server, data)).catch(e => report(this.win, e)); });
  }
  left() { const s = this.server; if (!s?.open) return; s.open = false; room.webSocketClose(s); } // the room hears that it is gone
  end() { if (this.readyState === 3) return; this.readyState = 3; sockets.delete(this); at(1, () => this.onclose?.({}), this.win); }
  cut() { this.left(); this.end(); } cutByRoom() { this.end(); }
  close() { if (this.readyState >= 2) return; const last = this.ups.length; void last; if (this.machine.online && !this.machine.asleep) at(this.machine.latency + 0.1, () => this.left()); else at(60000, () => this.left()); this.end(); }
}

// ---------------------------------------------------------------- a fake page
const VOID = new Set(['img', 'input', 'br', 'source']);
function element(win, tag) { return tag === 'video' || tag === 'audio' ? new Media(win, tag) : new El(win, tag); }
class El extends EventTarget {
  constructor(win, tag) { super(); this.win = win; this.tag = tag; this.kids = []; this.parent = null; this.attrs = new Map(); this.hidden = false; this.disabled = false; this.textContent = ''; const set = new Set(); this.classList = { add: (...n) => n.forEach(x => set.add(x)), remove: (...n) => n.forEach(x => set.delete(x)), contains: n => set.has(n), toggle: (n, on = !set.has(n)) => { if (on) set.add(n); else set.delete(n); return on; } }; this.set = set; this.style = { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } }; this.dataset = {}; this.width = this.height = 0; }
  get className() { return [...this.set].join(' '); } set className(v) { this.set.clear(); v.split(/\s+/).filter(Boolean).forEach(x => this.set.add(x)); }
  set innerHTML(html) { this.kids = []; const stack = [this]; for (const m of html.matchAll(/<(\/?)([a-z0-9]+)([^>]*)>/gi)) { const [, close, tag, rest] = m; if (close) { stack.pop(); continue; } const el = element(this.win, tag.toLowerCase()); el.className = /class="([^"]*)"/.exec(rest)?.[1] || ''; if (/\shidden\b/.test(rest)) el.hidden = true; if (/\bmuted\b/.test(rest)) el.muted = true; if (/\bloop\b/.test(rest)) el.loop = true; stack.at(-1).append(el); if (!VOID.has(tag.toLowerCase())) stack.push(el); } }
  append(...els) { for (const e of els) { e.parent = this; this.kids.push(e); } } get children() { return this.kids; }
  all() { return this.kids.flatMap(k => [k, ...k.all()]); }
  querySelectorAll(sel) { const [cls, tag] = sel.startsWith('.') ? [sel.slice(1)] : [null, sel]; return this.all().filter(e => cls ? e.set.has(cls) : e.tag === tag); } querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; } setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === 'src') this.loaded?.(); } removeAttribute(k) { this.attrs.delete(k); if (k === 'src') this.loaded?.(); } hasAttribute(k) { return this.attrs.has(k); }
  get src() { return this.getAttribute('src') || ''; } set src(v) { this.setAttribute('src', v); }
  get complete() { return true; } get naturalWidth() { return this.src ? 1200 : 0; } get naturalHeight() { return this.src ? 800 : 0; } async decode() { if (!this.src) throw new Error('no'); }
  cloneNode() { const e = element(this.win, this.tag); e.className = this.className; return e; } replaceWith(e) { const k = this.parent.kids, i = k.indexOf(this); e.parent = this.parent; k[i] = e; this.parent = null; } before(e) { const k = this.parent.kids; e.parent = this.parent; k.splice(k.indexOf(this), 0, e); } remove() { if (!this.parent) return; const k = this.parent.kids; k.splice(k.indexOf(this), 1); this.parent = null; }
  getContext() { return new Proxy({}, { get: (t, k) => k in t ? t[k] : () => {}, set: (t, k, v) => { t[k] = v; return true; } }); } click() { this.dispatchEvent(new Event('click')); } focus() {} closest() { return null; }
}
// A video or an audio element. It moves with the time of its laptop, and stands still while that sleeps.
export class Media extends El {
  constructor(win, tag) { super(win, tag); Object.assign(this, { pos: 0, from: 0, runs: false, want: null, wants: false, readyState: 0, networkState: 0, seeking: false, error: null, duration: NaN, over: false, turn: 0, rate: 1, loud: 1, muted: false, loop: false, preload: 'auto', asks: [] }); win.media.add(this); }
  get id() { return /(?:blob:|\/media\/|\/small\/)([a-z0-9]+)/.exec(this.src)?.[1] || null; }
  base() { this.pos = this.currentTime; this.from = this.win.machine.awake; }
  get currentTime() { if (!this.attrs.has('src')) return 0; if (this.readyState === 0) return this.want ?? 0; let p = this.pos + (this.runs ? (this.win.machine.awake - this.from) / 1000 * this.rate : 0); if (this.loop && this.duration) p %= this.duration; return Math.min(p, this.duration || Infinity); }
  set currentTime(v) { if (!this.attrs.has('src')) return; if (this.readyState === 0) { this.want = v; return; } this.pos = Math.max(0, Math.min(v, this.duration)); this.from = this.win.machine.awake; this.over = false; this.seeking = true; const was = this.turn, mine = this.seekNo = (this.seekNo || 0) + 1, ran = this.runs; this.runs = false; this.moved = true; at(40, () => { if (was !== this.turn || mine !== this.seekNo) return; this.seeking = false; if (this.wants) this.go(); this.dispatchEvent(new Event('seeked')); }, this.win); void ran; }
  get volume() { return this.loud; } set volume(v) { if (!(v >= 0 && v <= 1)) throw new Error(`volume ${v}`); this.loud = v; }
  get playbackRate() { return this.rate; } set playbackRate(v) { this.base(); this.rate = v; this.aim(); }
  get paused() { return !this.wants; } get ended() { return this.over; }
  get videoWidth() { return this.tag === 'video' && this.readyState ? 1280 : 0; } get videoHeight() { return this.tag === 'video' && this.readyState ? 720 : 0; }
  get buffered() { return { length: this.readyState ? 1 : 0, start: () => 0, end: () => this.duration }; } getVideoPlaybackQuality() { return { totalVideoFrames: 0, droppedVideoFrames: 0 }; }
  load() {} loaded() { this.turn++; const { turn } = this; for (const a of this.asks.splice(0)) a.no(new DOMException('new', 'AbortError')); Object.assign(this, { pos: 0, runs: false, want: null, wants: false, readyState: 0, seeking: false, error: null, duration: NaN, over: false, moved: true }); if (!this.src) return; const far = this.src.startsWith('/'), { machine } = this.win;
    at(far ? 300 : 30, () => { if (turn !== this.turn) return; const f = this.win.files()[this.id]; if (!f || far && !machine.online) { this.error = { message: 'gone', code: 4 }; for (const a of this.asks.splice(0)) a.no(this.error); return void this.dispatchEvent(new Event('error')); } this.duration = f.duration || 10; this.readyState = 4; this.pos = Math.min(this.want ?? 0, this.duration); this.from = machine.awake; this.want = null; for (const e of ['loadedmetadata', 'durationchange', 'loadeddata', 'canplay']) this.dispatchEvent(new Event(e)); if (this.wants) { this.go(); for (const a of this.asks.splice(0)) a.ok(); } }, this.win); }
  go() { if (this.over) return; this.from = this.win.machine.awake; this.runs = true; this.aim(); }
  aim() { const mine = this.aimNo = (this.aimNo || 0) + 1, { turn } = this; if (!this.runs || this.loop) return; const left = (this.duration - this.currentTime) / this.rate * 1000; at(left + 1, () => { if (turn !== this.turn || mine !== this.aimNo || !this.runs) return; if (this.currentTime < this.duration - 0.005) return this.aim(); this.pos = this.duration; this.runs = false; this.wants = false; this.over = true; this.dispatchEvent(new Event('ended')); }, this.win); }
  play() { if (!this.src) return Promise.reject(new DOMException('nothing', 'NotSupportedError')); if (!this.win.soundOn && !this.muted) return Promise.reject(new DOMException('click first', 'NotAllowedError')); if (this.error) return Promise.reject(this.error); if (this.over) { this.over = false; this.pos = 0; } this.wants = true; if (this.readyState) { if (!this.seeking && !this.runs) this.go(); return Promise.resolve(); } return new Promise((ok, no) => this.asks.push({ ok, no })); }
  pause() { if (!this.wants) return; this.base(); this.runs = this.wants = false; for (const a of this.asks.splice(0)) a.no(new DOMException('paused', 'AbortError')); }
  get heard() { return this.wants && this.runs && !this.muted && this.loud > 0.01; }
}
const param = () => ({ value: 1, setTargetAtTime() {}, setValueCurveAtTime() {}, cancelAndHoldAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, setValueAtTime() {} });
const soundOf = win => class AudioContext extends EventTarget {
  constructor() { super(); this.on = win.soundOn; this.zero = win.machine.awake; this.baseLatency = 0.01; this.outputLatency = 0.02; this.sampleRate = 48000; this.destination = {}; }
  get state() { return this.on ? 'running' : 'suspended'; } get currentTime() { return (win.machine.awake - this.zero) / 1000; }
  resume() { if (win.soundOn) { this.on = true; return Promise.resolve(); } return new Promise(() => {}); } async close() { this.on = false; }
  createGain() { const n = { gain: param(), connect: x => x, disconnect() {} }; return n; } createBufferSource() { return { buffer: null, connect: x => x, disconnect() {}, start() {}, stop() {}, onended: null }; } createMediaElementSource() { return { connect: x => x, disconnect() {} }; }
  async decodeAudioData(b) { return { duration: win.files()[b.id].duration, numberOfChannels: 2, sampleRate: 48000 }; }
};

// ---------------------------------------------------------------- YouTube's own player, as far as tube.js knows it
// It needs the internet: what is loaded ahead (ahead seconds) plays on without it, and then it stands.
const ytOf = win => ({ Player: class {
  constructor(frame, { events }) { Object.assign(this, { e: events, state: -1, pos: 0, from: 0, rate: 1, off: false, vol: 100, video: /embed\/([\w-]{11})/.exec(frame.src)?.[1], frame, playerInfo: {}, turn: 0, gone: false }); frame.yt = this; (win.yts ||= new Set()).add(this); at(500, () => { if (!this.gone && win.machine.online) { this.up = true; events.onReady?.({}); } }, win); this.watch(); }
  get long() { return win.machine.tubes?.[this.video] ?? 200; } get m() { return win.machine; }
  turned(state) { if (this.gone) return; this.base(); this.state = state; this.from = this.m.awake; this.e.onStateChange?.({ data: state }); }
  base() { this.pos = this.getCurrentTime(); this.from = this.m.awake; }
  watch() { at(100, () => { if (this.gone) return; if (this.m.online) this.end = Math.min(this.long, this.getCurrentTime() + (this.m.ahead ?? 30)); else if (this.state === 1 && this.getCurrentTime() >= (this.end ?? 0)) this.turned(3); if (this.state === 3 && this.wants && this.m.online && !this.going) { this.going = true; at(600, () => { this.going = false; if (this.state === 3 && this.wants) this.turned(1); }, win); } if (this.state === 1 && this.getCurrentTime() >= this.long) this.turned(0); this.watch(); }, win); }
  cueVideoById({ startSeconds = 0 }) { this.wants = false; this.pos = startSeconds; this.from = this.m.awake; this.state = 5; at(250, () => this.state === 5 && this.turned(5), win); }
  playVideo() { if (!win.soundOn && !this.off) return this.e.onAutoplayBlocked?.({}); this.wants = true; if (this.state === 1) return; const mine = ++this.turn; if (this.state !== 3) this.turned(3); at(450, () => mine === this.turn && this.wants && this.state === 3 && this.m.online && this.turned(1), win); }
  pauseVideo() { this.wants = false; this.turn++; at(80, () => !this.wants && this.turned(2), win); } seekTo(to) { const ran = this.state === 1 || this.state === 3; this.pos = to; this.from = this.m.awake; const mine = ++this.turn; if (ran) { this.state = 3; this.from = this.m.awake; at(20, () => mine === this.turn && this.turned(3), win); at(350, () => mine === this.turn && this.wants && this.m.online && this.turned(1), win); } this.jumped = true; }
  setPlaybackRate(r) { this.base(); this.rate = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].reduce((a, b) => Math.abs(b - r) < Math.abs(a - r) ? b : a); } getCurrentTime() { return Math.min(this.long, this.pos + (this.state === 1 ? (this.m.awake - this.from) / 1000 * this.rate : 0)); } getDuration() { return this.up ? this.long : 0; } getPlayerState() { return this.state; } mute() { this.off = true; } unMute() { this.off = false; } setVolume(v) { this.vol = v; } getVideoLoadedFraction() { return (this.end ?? 0) / this.long; } destroy() { this.gone = true; win.yts.delete(this); }
} });
// ---------------------------------------------------------------- a window
const jsOf = name => fs.readFileSync(path.join(SRC, 'public/js', name), 'utf8');
const storeText = fs.readFileSync(path.join(HERE, 'store.js'), 'utf8');
export class Win {
  constructor(machine, url, name = `${machine.name}:${url}`) {
    Object.assign(this, { machine, name, closed: false, events: new EventTarget(), media: new Set(), timers: new Map(), born: T, soundOn: machine.sound, session: new Map(), closing: [] }); machine.windows.add(this); everyone.add(this); const win = this, [pathname, search = ''] = url.split('?');
    const screen = this.screen = Object.assign(new EventTarget(), { isExtended: machine.extended, width: 1920, height: 1080, availLeft: 0, availTop: 0 }); const nav = this.nav = { onLine: machine.online, userAgent: machine.agent, maxTouchPoints: 0, locks: { request: (n, o, c) => machine.request(win, n, o, c), query: async () => ({ held: [...machine.held.keys()].map(name => ({ name })) }) }, permissions: { query: async () => ({ state: machine.mayFill ? 'granted' : 'prompt' }) }, wakeLock: { request: async () => new EventTarget() }, storage: { persist: async () => true }, userActivation: { isActive: false } };
    const doc = this.document = Object.assign(new EventTarget(), { visibilityState: 'visible', hasFocus: () => true, cookie: `wedding_name=${machine.name}`, fullscreenElement: null, activeElement: null, createElement: t => element(win, t), exitFullscreen: async () => { doc.fullscreenElement = null; at(1, () => doc.dispatchEvent(new Event('fullscreenchange')), win); } });
    const top = doc.documentElement = new El(win, 'html'); top.requestFullscreen = async () => { if (!machine.mayFill && !win.lent) throw new TypeError('not allowed'); win.lent = false; doc.fullscreenElement = top; at(1, () => doc.dispatchEvent(new Event('fullscreenchange')), win); }; doc.body = new El(win, 'body'); top.append(doc.body); doc.head = new El(win, 'head');
    doc.body.innerHTML = '<div class="screen"><div class="rest"></div><img class="still"><img class="still"><div class="slot"></div><div class="slot"></div><div class="slot"></div><div class="curtain"></div></div><button class="setup"><strong></strong></button>'; doc.getElementById = id => id === 'stage' ? doc.body.querySelector('.screen') : id === 'setup' ? doc.body.querySelector('.setup') : null; doc.querySelector = s => doc.body.querySelector(s); doc.querySelectorAll = s => doc.body.querySelectorAll(s);
    const storage = map => ({ getItem: k => map.has(k) ? map.get(k) : null, setItem: (k, v) => void map.set(k, String(v)), removeItem: k => void map.delete(k) }); const loc = this.location = { origin: 'https://show', protocol: 'https:', host: 'show', port: '', pathname, search: search ? `?${search}` : '', replace: u => { win.went = u; }, get href() { return this.origin + this.pathname + this.search; } };
    let n = 0; const timer = (fn, ms, each) => { const id = ++n, e = { off: false }; const arm = () => { e.now = at(ms || 0, () => { if (e.off) return; if (each) arm(); else win.timers.delete(id); fn(); }, win); }; win.timers.set(id, e); arm(); return id; }, stop = id => { const e = win.timers.get(id); if (e) { e.off = true; if (e.now) e.now.off = true; win.timers.delete(id); } };
    const g = this.g = { console: { log: console.log, warn: (...a) => process.env.LOUD && console.log('   warn', win.name, ...a), error: (...a) => report(win, a[0]) }, EventTarget, Event, CustomEvent, DOMException, structuredClone, TextEncoder, TextDecoder, URLSearchParams, AbortController, Blob, queueMicrotask, crypto: webcrypto, Date: dateFor(machine), performance: { now: () => T - win.born, getEntriesByType: () => [{ type: 'navigate' }] }, setTimeout: (f, ms) => timer(f, ms, false), setInterval: (f, ms) => timer(f, ms, true), clearTimeout: stop, clearInterval: stop,
      navigator: nav, document: doc, screen, location: loc, history: { state: null, replaceState: (a, b, u) => { const [p, q = ''] = u.split('?'); if (p) loc.pathname = p; loc.search = q ? `?${q}` : ''; } }, localStorage: storage(machine.local), sessionStorage: storage(this.session), matchMedia: () => ({ matches: false }), getComputedStyle: () => ({ opacity: '1' }), innerWidth: 1920, innerHeight: 1080, URL: Object.assign(class extends URL {}, { createObjectURL: () => 'blob:made', revokeObjectURL() {} }), HTMLMediaElement: Media, Image: class { constructor() { return new El(win, 'img'); } }, Audio: class { constructor(src) { const e = new Media(win, 'audio'); if (src) e.src = src; return e; } }, AudioContext: soundOf(win), OffscreenCanvas: class { getContext() { return new El(win, 'canvas').getContext(); } async convertToBlob() { return new Blob(['x']); } },
      BroadcastChannel: class { constructor(name) { this.name = name; this.win = win; machine.channels.add(this); win.closing.push(() => this.close()); } postMessage(data) { const copy = structuredClone(data); for (const c of machine.channels) if (c !== this && c.name === this.name) { const one = structuredClone(copy); at(0.5, () => machine.channels.has(c) && c.onmessage?.({ data: one }), c.win); } } close() { machine.channels.delete(this); } },
      WebSocket: class { constructor(url) { const s = new Socket(win, url); win.closing.push(() => s.close()); return s; } }, fetch: async () => { if (!machine.online) throw new TypeError('offline'); return { ok: true, status: 200 }; }, moveTo() {}, resizeTo() {}, close: () => win.close(), open: () => null, addEventListener: (...a) => win.events.addEventListener(...a), removeEventListener: (...a) => win.events.removeEventListener(...a), dispatchEvent: e => win.events.dispatchEvent(e), __machine: machine, YT: ytOf(win) };
    g.window = g.globalThis = g.self = g; this.context = vm.createContext(g); this.cache = new Map();
  }
  files() { return { ...(this.machine.show?.files || {}), ...(this.g.__lent || {}) }; }
  async load(text, id = 'start.js') {
    const get = (spec, from) => { const name = path.basename(spec); if (this.cache.has(name)) return this.cache.get(name); const m = name === 'store.js' ? new vm.SourceTextModule(storeText, { context: this.context, identifier: 'store.js' }) : name === 'cloud.js' ? synthetic({ removeOnline() {}, upload: async () => {}, uploadSmall: async () => {}, uploadThumb: async () => {} }, this.context) : name === 'small.js' ? synthetic({ makeSmall: async () => null, worthIt: () => false }, this.context) : new vm.SourceTextModule(jsOf(name), { context: this.context, identifier: name }); this.cache.set(name, m); return m; };
    const m = new vm.SourceTextModule(text, { context: this.context, identifier: id }); await m.link((spec, ref) => get(spec, ref.identifier)); await m.evaluate(); return m.namespace;
  }
  // takes: a real window lives on for some milliseconds after it was told that it closes.
  close(takes = 0) { if (this.closed) return; if (!this.left) try { this.left = true; this.events.dispatchEvent(new Event('pagehide')); } catch (e) { report(this, e); } if (takes) return void at(takes, () => this.close(), this); for (const f of this.closing.splice(0)) f(); this.closed = true; this.machine.windows.delete(this); for (const h of [...this.machine.held.values()]) if (h.win === this) this.machine.free(h); this.machine.waiting = this.machine.waiting.filter(w => w.win !== this); }
}

// ---------------------------------------------------------------- what the tests use
const everyone = new Set(); export async function world() { for (const w of everyone) { w.closing = []; w.closed = true; } everyone.clear(); heap.length = 0; sockets.clear(); errors.length = 0; await flush(); await makeRoom(); } // each story begins with nobody there
export const roomHas = () => keep.get('show') ? JSON.parse(keep.get('show')) : null; export const putRoom = show => keep.set('show', JSON.stringify(show));
export const roomSockets = as => room.ctx.getWebSockets(as).length;

// The projector window of a laptop.
export async function guest(machine, query = '') {
  const win = new Win(machine, `/guest.html${query ? `?${query}` : ''}`, `${machine.name}-projector`); const text = jsOf('guest.js').replace(/\n\/\/ ---- alone, or one show together/, `\nglobalThis.__peek = () => ({ player, along, one, held, alone, ready, stuck, unplugged, full: filled() && !unplugged });$&`); win.start = win.load(text, 'guest.js'); win.start.catch(e => report(win, e)); win.peek = () => win.g.__peek?.(); for (let i = 0; i < 500 && !win.g.__peek; i++) await flush(); return win; // its files have to be read first. That takes no time in this world
}
// Its page lends a click: it fills the projector.
export function fill(win) { win.lent = true; at(5, () => win.events.dispatchEvent(Object.assign(new Event('message'), { origin: 'https://show', data: 'fill-the-screen' })), win); }
// A device that follows, with the real line of phone.js.
export async function remote(machine, looks = true) { const win = new Win(machine, '/phone.html', `${machine.name}-page`); const m = await win.load(`import { RemoteLink } from './remote-link.js'; export const link = new RemoteLink(${looks});`, 'remote-start.js'); win.link = m.link; return win; }
// The laptop page holds the line to the phones while no projector window does.
export async function page(machine) { const win = new Win(machine, '/', `${machine.name}-page`); const m = await win.load(`import { startRelay } from './relay.js'; export const end = startRelay(); globalThis.__status = null; new BroadcastChannel('wedding-show').onmessage = ({ data }) => { if (data?.to === 'control' && data.type === 'status') globalThis.__status = data.status; if (data?.to === 'control' && data.type === 'relay') globalThis.__relay = data.relay; };`, 'page-start.js'); win.end = m.end; return win; }

// What comes out of a window now: each file, its second, and how loud it is.
export function sounds(win) {
  const out = [], p = win.peek?.()?.player; for (const m of win.media) if (m.heard) out.push({ id: m.id, at: m.currentTime, loud: m.loud, rate: m.rate, tag: m.tag });
  for (const s of p?.slots || []) if (s.loop && !s.loop.paused && s.loop.volume > 0.01) out.push({ id: s.tracks[s.track].id, at: s.loop.currentTime, loud: s.loop.volume, rate: 1, tag: 'loop' }); return out;
}
