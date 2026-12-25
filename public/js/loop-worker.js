// Finds the loops beside the page, so that the buttons and the big screen never wait for it.
import { findLoops } from './loop.js';
onmessage = ({ data }) => { try { postMessage({ loops: findLoops(data.sound, data.rate) }); } catch (error) { postMessage({ error: String(error?.message || error) }); } };
