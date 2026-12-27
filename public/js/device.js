// What this device is: a phone, a tablet or a laptop. An iPad says that it is a Mac, and many Android tablets say that they are a computer.
const agent = navigator.userAgent, touch = navigator.maxTouchPoints > 1, coarse = !!globalThis.matchMedia?.('(pointer:coarse)').matches;
const iPad = /iPad/.test(agent) || /Macintosh/.test(agent) && touch, android = /Android/.test(agent) || /Linux/.test(agent) && touch && coarse;
const phone = /iPhone/.test(agent) || android && /Mobile/.test(agent) || coarse && Math.min(screen.width, screen.height) < 600;
export const DEVICE = iPad || android && !phone ? 'tablet' : phone ? 'phone' : 'laptop';
export const KIND = /iPhone/.test(agent) ? 'iPhone' : iPad ? 'iPad' : android ? `Android ${DEVICE}` : DEVICE === 'laptop' ? 'Laptop' : 'Phone';
export const THIS = `this ${DEVICE}`, This = `This ${DEVICE}`;
// A laptop can follow another one, the way a phone does. Then "the laptop" would be the wrong word for that one.
export const THERE = DEVICE === 'laptop' ? 'the other laptop' : 'the laptop', There = DEVICE === 'laptop' ? 'The other laptop' : 'The laptop';
