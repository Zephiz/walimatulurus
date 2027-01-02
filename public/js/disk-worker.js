// Writes a download straight into its file, piece by piece. What was written stays, also when the page closes in the middle. folder: the one that the page uses (homeName in store.js). A page from before doesn't say it, and gets a refusal instead of a file in the wrong place.
let file = null;
onmessage = async ({ data: { open, most, folder, data, at, close } }) => {
  try {
    if (open && !folder) throw new Error('no folder');
    if (open) { const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true })).getDirectoryHandle('files', { create: true }); file = await (await dir.getFileHandle(open, { create: true })).createSyncAccessHandle(); if (file.getSize() > most) file.truncate(0); postMessage({ size: file.getSize() }); return; }
    if (data) { file.write(new Uint8Array(data), { at }); file.flush(); }
    if (close) { file.close(); file = null; }
    postMessage({});
  } catch (error) { postMessage({ error: error.name || 'Error' }); }
};
