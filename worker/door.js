// Remembers wrong passwords for the front door, for all places together. It never sees the password or an address, only a mark made from it.
import { DurableObject } from 'cloudflare:workers';
import * as rules from './door-rules.js';

export class Door extends DurableObject {
  get() { return this.ctx.storage.kv?.get('door') ?? rules.newDoor(); }
  put(door) { this.ctx.storage.kv.put('door', door); }
  knock(key, known) { const door = this.get(), wait = rules.knock(door, key, known, Date.now()); this.put(door); return wait; }
  welcome(key, known) { const door = this.get(); rules.welcome(door, key, known); this.put(door); }
  letIn() { this.put(rules.letIn()); }
  wrongToday() { return rules.wrongToday(this.get(), Date.now()); }
}
