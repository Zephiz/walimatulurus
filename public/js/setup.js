// A browser opens a window and fills a screen only after a click on the laptop itself. This small file for Windows says once, for this address alone, that it may do so without one. Then Projector on a remote device does everything by itself, and so does the cable of the projector when it comes into this laptop.
// It writes one line into each of four rules of Chrome and of Edge. Its number is an unusual one, so that it never takes the place of a line that is there already. take: the file that takes the lines out again.
const RULES = ['AutomaticFullscreenAllowedForUrls', 'WindowManagementAllowedForUrls', 'PopupsAllowedForUrls', 'AutoplayAllowlist'], BROWSERS = ['Google\\Chrome', 'Microsoft\\Edge'];
export const setupFile = (address, take = false) => ['Windows Registry Editor Version 5.00', '', `; ${take ? 'Takes away what the setup file wrote' : 'The projector of this laptop may open and fill its screen without a click'}, for ${address} alone`, '',
  ...BROWSERS.flatMap(b => RULES.flatMap(r => [`[HKEY_LOCAL_MACHINE\\SOFTWARE\\Policies\\${b}\\${r}]`, `"8722"=${take ? '-' : `"${address}"`}`, '']))].join('\r\n');
export const onWindows = /Windows/.test(navigator.userAgent);
// Whether this browser does it already.
export const isSetUp = async () => navigator.permissions?.query({ name: 'fullscreen', allowWithoutGesture: true }).then(p => p.state === 'granted', () => false) ?? false;
export function saveSetup(take = false) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([setupFile(location.origin, take)], { type: 'application/octet-stream' }));
  a.href = url; a.download = take ? 'Undo projector setup.reg' : 'Projector setup.reg'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
