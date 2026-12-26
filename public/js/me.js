// Who this phone is: a mark of its own, the name that somebody typed at the sign-in or in the settings, and what kind of phone it is. The laptop shows it beside the switch of this phone.
const jar = 'wedding_name';
export const NAME_MOST = 30, clean = name => String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MOST);
const agent = navigator.userAgent, plain = /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : /Android/.test(agent) ? 'Android phone' : 'Phone'; let model = '';
navigator.userAgentData?.getHighEntropyValues?.(['model']).then(x => { model = clean(x.model); }).catch(() => {});
let id = null; try { id = localStorage.getItem('phone'); if (!id) localStorage.setItem('phone', id = crypto.randomUUID().slice(0, 13)); } catch { id ??= crypto.randomUUID().slice(0, 13); } // a private window keeps it until it is closed
export const me = {
  id, get kind() { return model ? `${plain}, ${model}` : plain; },
  get name() { try { return clean(decodeURIComponent(document.cookie.split(/;\s*/).find(c => c.startsWith(`${jar}=`))?.slice(jar.length + 1) || '')); } catch { return ''; } },
  set name(v) { v = clean(v); document.cookie = `${jar}=${encodeURIComponent(v)}; Path=/; Max-Age=${v ? 400 * 86400 : 0}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`; },
};
