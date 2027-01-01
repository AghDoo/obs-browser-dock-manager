const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const js = fs.readFileSync(__dirname + '/../src/player.js', 'utf8');
const cpp = fs.readFileSync(__dirname + '/../src/plugin.cpp', 'utf8');
assert.doesNotMatch(cpp, /QTimer::timeout|new QTimer|->start\(1000\)/);
assert.doesNotMatch(js, /setInterval\s*\(/);
const handlers = new Map();
const window = {};
let clicks = 0, observer, activeTimers = 0;
class Media {
  tagName = 'VIDEO';
  paused = false;
  readyState = 3;
  isConnected = true;
  videoHeight = 720;
  getClientRects() { return [1]; }
  getBoundingClientRect() { return { width: 640 }; }
}
const video = new Media();
let controls = [];
const gear = Object.assign(new Media(), {
  getAttribute: () => 'false',
  click() { clicks++; controls = [button('畫質', () => {
    controls = [button('720p'), button('144p', () => {video.videoHeight = 144; controls = [];})];
  })]; }
});
function button(innerText, click) {
  return Object.assign(new Media(), {innerText, click, closest: () => true});
}
const context = {
  window, top: window, location: new URL('https://www.youtube.com/watch?v=demo'),
  HTMLMediaElement: Media,
  document: {
    addEventListener(key, fn) { handlers.set(key,fn); },
    removeEventListener(key) { handlers.delete(key); },
    querySelectorAll(selector) {
      if (selector === 'audio,video') return [];
      if (selector === '.ytp-settings-button') return [gear];
      return controls;
    }
  },
  MutationObserver: class {
    observe() { observer = this; }
    disconnect() { observer = null; }
  },
  setTimeout(fn) { activeTimers++; queueMicrotask(() => {activeTimers--; fn();}); }
};
const apply = vm.runInNewContext('(' + js + ')', context);
const settle = () => new Promise(resolve => setImmediate(resolve));
(async () => {
  apply('YouTube', false, 3);
  assert.deepEqual([...handlers.keys()], ['playing']);
  assert.equal(activeTimers, 0);
  const play = target => handlers.get('playing')({target});
  play(video);
  assert.equal(video.muted, true);
  play(video);
  await settle();
  assert.equal(clicks, 1);
  assert.equal(video.videoHeight, 144);
  video.muted = false;
  video.videoHeight = 720;
  play(video);
  await settle();
  assert.equal(clicks, 1);
  assert.equal(video.muted, false);
  assert.equal(video.videoHeight, 720);
  window.__obsDockManager.reset();
  assert.equal(video.muted, false);
  assert.equal(clicks, 1);
  play(video);
  await settle();
  assert.equal(clicks, 2);
  assert.equal(video.muted, true);
  assert.equal(video.videoHeight, 144);
  const fresh = new Media();
  play(fresh);
  await settle();
  assert.equal(clicks, 3);
  assert.equal(fresh.muted, true);
  play(video);
  await settle();
  assert.equal(clicks, 3);
  const stale = new Media();
  play(stale);
  window.__obsDockManager.reset();
  await settle();
  assert.equal(clicks, 3);
  assert.equal(activeTimers, 0);
  assert.ok(!observer);
  apply('YouTube', false, 0);
  assert.equal(handlers.size, 0);
  console.log('單一 playing 事件、手動調整、換播放器、開台重置與清理測試通過');
})();
