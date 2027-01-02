// Keeps the running order online and passes presses between the phones and the laptop.
import { DurableObject } from 'cloudflare:workers';
import { applyDiff, cleanShow, diffShow, emptyShow, needs, noChange, underLock } from '../public/js/logic.js';
import { clear, leave } from './leaving.js';
import { firstRoom } from './place.js';

const PHONE_ORDERS = new Set(['hello', 'watch', 'pause', 'resume', 'play', 'pick', 'choose', 'next', 'hush', 'moveTo', 'speech', 'bedSpeech', 'bedVolume', 'cancel', 'fadeOut', 'keepPlaying', 'goBack', 'black', 'quiet', 'backup', 'keep', 'master', 'auto', 'background', 'setBed', 'bedMoveTo', 'key', 'photoAway', 'testSound', 'startOver', 'late', 'job', 'along']);
const oneOf = x => x && typeof x === 'object' ? { of: String(x.of).slice(0, 40), id: String(x.id).slice(0, 40), n: Number(x.n) || 0, took: Number(x.took) || 0, split: Number(x.split) || 0 } : null, placeOf = x => x && typeof x === 'object' ? { id: String(x.id).slice(0, 60), at: Number(x.at) || 0 } : null; // which show a laptop leads, when two play one together
const parse = text => { try { return JSON.parse(text); } catch { return null; } };

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  // The first time somebody comes, everything that the first room kept comes here too.
  async ready() {
    if (this.here ||= !!await this.ctx.storage.get('here')) return;
    await this.ctx.blockConcurrencyWhile(async () => {
      if (this.here) return; const first = firstRoom(this.env);
      if (!first.equals(this.ctx.id)) { const { kept, alarm } = await this.env.ROOM.get(first).give(); if (Object.keys(kept).length) await this.ctx.storage.put(kept); if (alarm) await this.ctx.storage.setAlarm(alarm); }
      await this.ctx.storage.put('here', true); this.here = true;
    });
  }
  // The first room gives everything away. It keeps its copy, lets nobody in any more, and does nothing by itself. The phones and laptops in it come again, to the new one.
  async give() {
    const { here: _, moved: __, ...kept } = Object.fromEntries(await this.ctx.storage.list()), alarm = await this.ctx.storage.getAlarm();
    await this.ctx.storage.put('moved', true); await this.ctx.storage.deleteAlarm(); for (const ws of this.ctx.getWebSockets()) try { ws.close(1012, 'Moved'); } catch { /* it is closing */ } return { kept, alarm };
  }
  async fetch(request) {
    if (await this.ctx.storage.get('moved')) return new Response('Moved', { status: 503 }); await this.ready();
    const as = new URL(request.url).searchParams.get('as') === 'laptop' ? 'laptop' : 'phone';
    if (this.ctx.getWebSockets(as).length >= (as === 'laptop' ? 6 : 24)) return new Response('Full', { status: 429 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [as]);
    const key = as === 'laptop' ? crypto.randomUUID() : null; server.serializeAttachment({ as, id: crypto.randomUUID().slice(0, 8), key });
    server.send(JSON.stringify({ type: 'show', show: parse(await this.ctx.storage.get('show') || 'null') }));
    if (key) server.send(JSON.stringify({ type: 'laptopKey', key })); // private to this one laptop socket, never broadcast
    this.count(as === 'phone'); if (as === 'laptop') this.others(server, { type: 'who' }); // is one of them on the projector?
    return new Response(null, { status: 101, webSocket: client });
  }
  send(as, message, id) {
    const out = message instanceof Uint8Array ? message : JSON.stringify(message);
    for (const ws of this.ctx.getWebSockets(as)) if (!id || ws.deserializeAttachment()?.id === id) { try { ws.send(out); } catch { /* it is closing */ } }
  }
  // Laptops hear only one thing of each other: which ones have their projector on, and whether it plays.
  others(ws, message) { for (const x of this.ctx.getWebSockets('laptop')) if (x !== ws) { try { x.send(JSON.stringify(message)); } catch { /* it is closing */ } } }
  // ids: which phones are connected, so the laptop can show each of them.
  count(hello, except) { const ids = this.ctx.getWebSockets('phone').filter(ws => ws !== except).map(ws => ws.deserializeAttachment()?.id); this.send('laptop', { type: 'phones', count: ids.length, ids, hello }); }
  // Every device sends only what it changed. The result goes to all of them.
  // n: the sender's own number for this change. It comes back with the result, so the sender knows that it arrived.
  async edit({ diff, id, n }, ws) {
    if (await this.ctx.storage.get('moved')) return; // the sender doesn’t hear that it arrived, and sends it to the new room
    const kept = parse(await this.ctx.storage.get('show') || 'null'), was = kept && cleanShow(kept);
    const show = applyDiff(was || cleanShow({ ...emptyShow(), id }), was ? underLock(was, diff) : diff);
    if (was && noChange(diffShow(was, show))) { if (n) ws.send(JSON.stringify({ type: 'show', show: was, n })); return; }
    for (const f of [...Object.values(show.files), ...Object.values(show.def?.files || {})]) f.thumb = null; // the small pictures are kept as files
    show.changed = new Date().toISOString(); show.unsent = false;
    await this.ctx.storage.put('show', JSON.stringify(show));
    for (const as of ['laptop', 'phone']) this.send(as, { type: 'show', show, n });
    if (was) await leave(this.ctx.storage, was, show);
  }
  // A file that the show or its default uses stays online, whatever a device asks. When it is taken out a moment later, clear() removes it.
  async keeps(id) { await this.ready(); const show = parse(await this.ctx.storage.get('show') || 'null'); return !!show && needs(cleanShow(show), id); }
  // YouTube gate reusing the laptop's per-device access switches: laptops with a live private key always pass; remote devices pass unless switched off (same rule as remote-link.js barred). No levers of its own.
  async youtubeAllowed(key, deviceId) {
    if (key && this.ctx.getWebSockets('laptop').some(ws => ws.deserializeAttachment()?.key === key)) return true;
    const all = Object.entries(await this.ctx.storage.get('switches') || {}).sort((a, b) => a[1].at - b[1].at); if (!all.length) return true; // laptop hasn't reported its switches yet: stay open rather than block anyone early
    // Each laptop has its own switches. Those with their projector on count, and one that lets the device in is enough. When no laptop is connected, the last one counts.
    const here = this.ctx.getWebSockets('laptop').map(ws => ws.deserializeAttachment()?.who), near = all.filter(([id]) => here.includes(id)), on = near.filter(([, x]) => x.on);
    return (on.length ? on : near.length ? near : all.slice(-1)).some(([, x]) => x.allowed && !(deviceId && x.off.includes(deviceId)));
  }
  async alarm() { await clear(this.ctx.storage, this.env.MEDIA); }
  async webSocketMessage(ws, data) {
    const me = ws.deserializeAttachment() || {}, laptop = me.as === 'laptop';
    if (typeof data !== 'string') { // the small picture of what guests see
      if (!laptop || data.byteLength > 200000) return;
      const out = new Uint8Array(8 + data.byteLength); out.set(new TextEncoder().encode(me.id)); out.set(new Uint8Array(data), 8); return this.send('phone', out);
    }
    if (data.length > 4194304) return;
    const message = parse(data); if (!message || typeof message !== 'object') return;
    if (message.order === 'edit') return this.edit(message, ws);
    if (laptop && message.type === 'presenting') return this.others(ws, { type: 'presenting', on: message.on === true, plays: message.plays === true, device: String(message.device).slice(0, 40), name: String(message.name ?? '').slice(0, 30), one: oneOf(message.one), place: placeOf(message.place) });
    if (laptop && message.type === 'take') return this.others(ws, { type: 'take', device: String(message.device).slice(0, 40) }); // only a page of the version before sends it: somebody moved the projector to that laptop
    if (laptop && message.type === 'state') { // remember the laptop's own Remote control switches (allowed + per-device off list) so /tube can reuse them
      const who = String(message.who?.id || me.id).slice(0, 40), now = { allowed: message.allowed !== false, off: Array.isArray(message.off) ? message.off : [], on: !!message.status?.ready }, all = await this.ctx.storage.get('switches') || {}, { at, ...was } = all[who] || {};
      if (me.who !== who) ws.serializeAttachment?.({ ...me, who });
      if (JSON.stringify(was) !== JSON.stringify(now)) await this.ctx.storage.put('switches', Object.fromEntries([...Object.entries(all).filter(([id]) => id !== who).sort((a, b) => b[1].at - a[1].at).slice(0, 7), [who, { ...now, at: Date.now() }]]));
    }
    if (laptop) return this.send('phone', { ...message, laptop: me.id }, message.phone);
    if (PHONE_ORDERS.has(message.order)) this.send('laptop', { ...message, type: 'order', phone: me.id }, message.laptop);
  }
  webSocketClose(ws) {
    const { as, id } = ws.deserializeAttachment() || {};
    if (as === 'laptop') this.send('phone', { type: 'gone', laptop: id }); else this.count(false, ws);
  }
  webSocketError(ws) { this.webSocketClose(ws); }
}
