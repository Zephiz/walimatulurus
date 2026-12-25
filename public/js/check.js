// The Check screen: everything to look at before guests arrive, and the backups.
import { askDoor, doorHtml } from './door.js';
import { fileSize } from './logic.js';
import { onlinePart } from './store.js';
import { $, esc, icon, put } from './ui.js';

const offlineVersion = location.port === '8722';
let version = '', note = '', cleared = false;

async function readVersion() { try { version = await (await (await caches.open('wedding-show-version')).match('/__now')).text(); } catch { version = ''; } }

export function drawCheck(state, link) {
  const list = state.checked || [], s = link.on ? link.status : null, bad = list.filter(x => !x.ok), usb = JSON.parse(localStorage.getItem('usb') || 'null'), playing = s && s.state !== 'waiting';
  const r = link.relay, phones = r?.allowed !== false;
  put($('#check'), `<section class="panel"><div class="bar"><h2>The laptop</h2><button class="solid" data-check="again">Check again</button></div><div class="inside"><div>
      <p class="verdict">${!list.length ? 'Checking…' : bad.length ? `${bad.length} thing${bad.length > 1 ? 's' : ''} to fix` : 'Everything on this list is ready'}</p>
      <ul class="checks">${list.map(x => `<li class="${x.ok ? '' : 'bad'}">${icon(x.ok ? 'tick' : 'warn')}<span>${esc(x.text)}</span></li>`).join('')}</ul></div>
    <div><h3>Only you can check these</h3><p>Listen for the test sound from the back of the hall. Look at the big screen yourself. Try the clicker.</p><button class="plain" data-check="sound"${s?.ready ? '' : ' disabled'}>Play a test sound</button></div>
    <div><h3>After the rehearsal</h3><p>Clear the “Played” marks, so the day starts from the first part.</p><button class="plain" data-check="clear"${playing || !s ? ' disabled' : ''}>${cleared ? 'Cleared' : 'Start from the top'}</button></div></div></section>
  <section class="panel"><div class="bar"><h2>Backups</h2></div><div class="inside">
    ${state.busy ? `<div><p><b>${esc(state.busy.text)}</b></p><p>${Math.round(state.busy.done * 100)}%</p></div>` : ''}${state.failures.length ? `<div class="says bad">${icon('warn')}<p>${esc(state.failures[0].name)}: ${esc(state.failures[0].why)}</p></div>` : ''}
    <div><h3>USB stick</h3><p>It gets the whole show, plus numbered copies that any computer or TV can play.</p><p><b>${usb ? `Saved ${new Date(usb.when).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}, ${usb.files} files, ${fileSize(usb.bytes)}.${usb.changed !== state.show.changed ? ' The show has changed since then.' : ''}` : 'Not saved yet.'}</b></p><button class="solid" data-check="usb"${state.show.parts.length && !state.busy && 'showDirectoryPicker' in window ? '' : ' disabled'}>Save to a USB stick</button></div>
    <div><h3>Second laptop</h3><p>${onlinePart ? 'Open the same address there, and press Download all for offline in Prepare.' : 'Open this software there, connect the USB stick in Prepare, and press Get new files.'}</p></div>
    <div><h3>Backup plan</h3><p>What to do when something goes wrong, on two pages. Print it and keep it beside the laptop.</p><a class="solid" href="/backup-plan.html" target="_blank">Open and print</a></div></div></section>
  <section class="panel"><div class="bar"><h2>Phone and version</h2></div><div class="inside">
    <div><h3>Control from a phone</h3>${offlineVersion ? '<p>The version you are using has no phone control. Use the online version for that. The rest is the same.</p>' : `<p>On the phone, open <b>${location.host}</b> and give the same password. It can do what this page does. Adding files and changing the order also work when this laptop is off. To play from the phone, both need internet and this page stays open. Off stops Play and the other buttons. Changes to the files and the order still arrive.</p><div class="buttons"><span class="two"><button data-say="phones" data-extra='{"on":true}' aria-pressed="${phones}">On</button><button data-say="phones" data-extra='{"on":false}' aria-pressed="${!phones}">Off</button></span><b>${r?.phones ? `${r.phones} connected` : r?.online ? 'Ready, no phone connected' : 'This laptop has no internet now'}</b></div>`}</div>
    ${onlinePart ? `<div>${doorHtml()}</div>` : ''}
    ${offlineVersion ? '' : '<div><h3>Version for a laptop without internet</h3><p>Download it, unzip it, and open “Start wedding show”. It runs on localhost. Save a USB stick first, then use it there: the files are kept apart from this page.</p><a class="plain" href="/offline.zip" download>Download it</a></div>'}
    <div><h3>Version ${esc(version)}</h3><p>The software never changes by itself. Don’t update on the day of the wedding.</p>${note ? `<p><b>${esc(note)}</b></p>` : ''}<button class="plain" data-check="update"${playing ? ' disabled' : ''}>Get the newest version</button></div></div></section>`);
}

// Check was opened: look at everything again, the door too.
export function openCheck(state) { if (onlinePart) askDoor(() => state.fire()); return state.checks(); }

export function startCheck(state, link) {
  readVersion().then(() => state.fire());
  $('#check').addEventListener('click', async e => {
    if (e.target.closest('[data-door]')) return askDoor(() => state.fire(), true);
    const job = e.target.closest('button')?.dataset.check; if (!job) return;
    if (job === 'again') await openCheck(state);
    if (job === 'sound') link.say('testSound');
    if (job === 'clear') { link.say('startOver'); cleared = true; setTimeout(() => { cleared = false; }, 3000); }
    if (job === 'usb') await state.backup().catch(error => { if (error.name !== 'AbortError') { state.busy = null; state.failures = [{ name: 'The backup', why: error.message }]; } });
    if (job === 'update') {
      const worker = navigator.serviceWorker?.controller, line = new MessageChannel(); note = 'Looking for a newer version…'; state.fire();
      const answer = worker ? await new Promise(ok => { line.port1.onmessage = m => ok(m.data); setTimeout(() => ok({ error: 'time' }), 60000); worker.postMessage('update', [line.port2]); }) : { error: 'none' };
      if (answer.version && answer.version !== version) { note = 'Updated. Opening it now.'; state.fire(); link.say('close'); setTimeout(() => location.reload(), 600); }
      else note = answer.version ? 'You have the newest version.' : answer.error === 'signed-out' ? 'Sign in again first: open this address in a new tab.' : 'No newer version could be fetched. Check the internet.';
    }
    state.fire();
  });
}
