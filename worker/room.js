// Passes button presses from phones to the laptop, and the laptop's state back to the phones. Nothing is stored.
import { DurableObject } from 'cloudflare:workers';

const PHONE_ORDERS = new Set(['pause', 'resume', 'play', 'choose', 'cancel', 'fadeOut', 'keepPlaying', 'goBack', 'black', 'quiet', 'backup', 'keep', 'master']);
const parse = text => { try { return JSON.parse(text); } catch { return null; } };

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  async fetch(request) {
    const as = new URL(request.url).searchParams.get('as') === 'laptop' ? 'laptop' : 'phone';
    if (this.ctx.getWebSockets(as).length >= (as === 'laptop' ? 4 : 12)) return new Response('Full', { status: 429 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [as]);
    server.serializeAttachment({ as, id: crypto.randomUUID().slice(0, 8) });
    this.count(as === 'phone');
    return new Response(null, { status: 101, webSocket: client });
  }
  send(as, message) { const text = JSON.stringify(message); for (const ws of this.ctx.getWebSockets(as)) { try { ws.send(text); } catch { /* it is closing */ } } }
  count(hello, except) { this.send('laptop', { type: 'phones', count: this.ctx.getWebSockets('phone').filter(ws => ws !== except).length, hello }); }
  webSocketMessage(ws, text) {
    const { as, id } = ws.deserializeAttachment() || {};
    if (typeof text !== 'string' || text.length > (as === 'laptop' ? 65536 : 1024)) return;
    const message = parse(text); if (!message || typeof message !== 'object') return;
    if (as === 'laptop') return this.send('phone', { ...message, type: 'state', laptop: id });
    if (!PHONE_ORDERS.has(message.order)) return;
    for (const laptop of this.ctx.getWebSockets('laptop')) {
      if (message.laptop && laptop.deserializeAttachment()?.id !== message.laptop) continue;
      laptop.send(JSON.stringify({ ...message, type: 'order' }));
    }
  }
  webSocketClose(ws) {
    const { as, id } = ws.deserializeAttachment() || {};
    if (as === 'laptop') this.send('phone', { type: 'gone', laptop: id }); else this.count(false, ws);
  }
  webSocketError(ws) { this.webSocketClose(ws); }
}
