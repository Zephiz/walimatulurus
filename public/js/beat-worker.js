// Keeps the time for beat.js.
const on = new Map();
onmessage = ({ data: { id, ms } }) => { clearInterval(on.get(id)); on.delete(id); if (ms) on.set(id, setInterval(() => postMessage(id), ms)); };
