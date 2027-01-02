// A pretend YouTube for the tests: the answers of /tube, and a player with the same orders and the same habits as the real one. It answers a moment later, it can load, it can refuse a video, and it can break in the middle.
export const VIDEOS = [
  { video: 'pianopiano1', name: 'Piano for a wedding', by: 'Piano Room', duration: 60 },
  { video: 'shortshort1', name: 'A short one', by: 'Piano Room', duration: 8 },
  { video: 'refusedref1', name: 'Not outside YouTube', by: 'Big Label', duration: 200 },
  { video: 'breaksbrea1', name: 'Breaks in the middle', by: 'Piano Room', duration: 90 },
  { video: 'evilevilev1', name: '<img src=x onerror="window.evil=1"> & "quotes"', by: '<b>Someone</b>', duration: 30 },
  { video: 'adfirstadf1', name: 'With something before it', by: 'Piano Room', duration: 40 },
  { video: 'touchtouch1', name: 'Wants a touch', by: 'Piano Room', duration: 40 }, // like every video on an iPhone
];
const DOT = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
// What the page asks: looked.length searches so far. down: YouTube's own pages can't be reached.
export async function youtube(context) {
  const state = { looked: [], down: false, list: VIDEOS, wait: 0, status: 200 };
  await context.route(u => /^\/tube(\/|$)/.test(u.pathname) && u.hostname === 'localhost', async r => {
    const u = new URL(r.request().url()); if (u.pathname === '/tube/save') return r.fulfill({ status: state.dlStatus || 503, contentType: 'text/plain', body: state.dlBody || 'The download helper isn’t set up yet' }); if (u.pathname !== '/tube') return r.fulfill({ contentType: 'image/jpeg', body: DOT }); state.looked.push(u.searchParams.get('q')); if (state.wait) await new Promise(ok => setTimeout(ok, state.wait));
    return state.status === 200 ? r.fulfill({ json: state.list }) : r.fulfill({ status: state.status, contentType: 'text/plain', body: state.says || 'YouTube doesn’t answer. Try again in a moment' });
  });
  await context.route(/^https:\/\/www\.youtube\.com\//, r => state.down ? r.abort() : r.request().url().endsWith('/iframe_api') ? r.fulfill({ contentType: 'text/javascript', body: `(${player})(${JSON.stringify(VIDEOS)})` }) : r.fulfill({ contentType: 'text/html', body: '<body style="margin:0;background:#264"></body>' }));
  return state;
}
// Runs in the page. window.tubes holds every player that was ever made, with what it was asked.
function player(videos) {
  window.tubes = [];
  class Player {
    constructor(frame, { events }) {
      const id = new URL(frame.src).pathname.split('/').pop(); Object.assign(this, { frame, events, id, about: videos.find(v => v.video === id), state: -1, at: 0, since: 0, vol: 100, quiet: false, gone: false, asked: [], breaks: id.startsWith('breaks') && !window.broke, rate: 1, said: 1, playerInfo: { currentTime: 0, currentTimeLastUpdated_: Date.now() / 1000 } }); this.tells = setInterval(() => this.info(), 250);
      window.tubes.push(this); setTimeout(() => { if (!this.gone) { this.there = true; events.onReady({ target: this }); } }, 120); // the real one tells the exact length only when it plays
    }
    turn(to) { if (this.gone || this.state === to) return; this.at = this.place(); this.state = to; this.since = performance.now(); this.info(); clearTimeout(this.ends); if (to === 1) { this.ends = setTimeout(() => { this.at = this.about.duration; this.state = 0; this.events.onStateChange({ data: 0 }); }, (this.about.duration - this.at) / (this.rate || 1) * 1000); if (this.breaks && this.at < 3) setTimeout(() => { if (this.state === 1 && this.breaks) { window.broke = true; this.turn(-1); this.events.onError({ data: 5 }); } }, (3 - this.at) * 1000); } this.events.onStateChange({ data: to }); }
    later(fn, ms) { clearTimeout(this.next); this.next = setTimeout(() => this.gone || fn(), ms); }
    starts() { this.later(() => { if (this.id.startsWith('refused')) return this.events.onError({ data: 150 }); this.turn(3); this.later(() => this.turn(1), this.id.startsWith('adfirst') && !this.had ? (window.__adMs || 5500) : 90); this.had = true; }, 40); }
    playVideo() { this.asked.push('play'); if (this.cues) return; /* the real one forgets it while it makes a video ready */ if (this.id.startsWith('touch') && !this.touched) return this.later(() => this.events.onAutoplayBlocked?.({}), 60); if (this.state !== 1) this.starts(); }
    pauseVideo() { this.asked.push('pause'); this.later(() => { if (this.state === 1 || this.state === 3) this.turn(2); }, 60); }
    seekTo(to) { this.asked.push(`to ${Math.round(to)}`); const was = this.state; if (was === 1 || was === 3) { this.turn(3); this.at = to; this.since = performance.now(); this.later(() => this.turn(1), 120); } else if (was === 2) { this.at = to; this.info(); } else { this.at = to; this.starts(); } }
    cueVideoById({ startSeconds = 0 }) { this.asked.push(`cue ${Math.round(startSeconds)}`); this.at = startSeconds; this.state = -1; this.cues = true; this.info(); this.later(() => { this.cues = false; this.turn(5); }, 250); }
    place() { return this.state === 1 ? Math.min(this.about.duration, this.at + (performance.now() - this.since) / 1000 * this.rate) : this.at; }
    // Like the real one: the page hears the place a few times in a second. Between that it is guessed from the speed, so right after a change of the speed it is wrong.
    info() { if (this.gone) return; this.said = this.rate; Object.assign(this.playerInfo, { currentTime: this.place(), currentTimeLastUpdated_: Date.now() / 1000 }); }
    getCurrentTime() { const { currentTime: at, currentTimeLastUpdated_: when } = this.playerInfo; return this.state === 1 ? Math.min(this.about.duration, at + Math.min(1, Date.now() / 1000 - when) * this.said) : at; }
    getAvailablePlaybackRates() { return [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]; }
    setPlaybackRate(rate) { this.asked.push(`speed ${rate}`); setTimeout(() => { if (this.gone) return; this.at = this.place(); this.since = performance.now(); this.rate = this.said = rate; if (this.state === 1) { clearTimeout(this.ends); this.ends = setTimeout(() => { this.at = this.about.duration; this.state = 0; this.events.onStateChange({ data: 0 }); }, (this.about.duration - this.at) / rate * 1000); } }, 40); }
    getDuration() { return this.state === -1 && !this.had ? 0 : this.about.duration - (this.had ? 0.4 : 0); }
    getPlayerState() { return this.state; } getVideoLoadedFraction() { return Math.min(1, this.getCurrentTime() / this.about.duration + 0.3); }
    mute() { if (this.state === -1 && !this.there) throw new Error('too early'); this.quiet = true; } unMute() { this.quiet = false; } setVolume(v) { this.vol = v; }
    destroy() { this.gone = true; clearInterval(this.tells); clearTimeout(this.next); clearTimeout(this.ends); this.state = -1; this.frame.remove(); }
  }
  window.YT = { Player, PlayerState: {} }; setTimeout(() => window.onYouTubeIframeAPIReady?.(), 30);
}
// How loud each video of YouTube is that can be heard on this page now, and each file.
export const loud = page => page.evaluate(() => ({ tubes: (window.tubes || []).filter(t => !t.gone && t.state === 1 && !t.quiet && t.vol > 0).map(t => ({ id: t.id, vol: t.vol, at: t.getCurrentTime() })), all: (window.tubes || []).filter(t => !t.gone && !t.frame?.closest?.('#ytMirror')).length, films: [...document.querySelectorAll('video,audio')].filter(v => v.src && !v.paused && !v.muted && v.volume > 0.005).length }));
