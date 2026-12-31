// Pick one screen before opening storage or joining the room. A phone never joins as a laptop.
import { DEVICE } from './device.js';

if (DEVICE === 'laptop' || location.search === '?laptop') {
  await import('./app.js');
} else {
  document.body.classList.add('phone');
  document.title = 'Walimatulurus, phone';
  document.querySelector('meta[name=viewport]').content += ',viewport-fit=cover';
  const theme = document.createElement('meta');
  theme.name = 'theme-color'; theme.content = '#33212b'; document.head.append(theme);
  document.querySelector('link[href="/css/player.css"]').media = 'all';
  try { history.replaceState(history.state, '', '/phone.html' + location.search + location.hash); } catch { /* the phone works at / too */ }
  await import('./phone.js');
  // There was no navigation to /phone.html to trigger the phone's usual update check.
  navigator.serviceWorker?.controller?.postMessage('phone-open');
}
