const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(__dirname + '/../src/player.js', 'utf8');

class Media {
  constructor(paused) {
    this.tagName = 'AUDIO';
    this.paused = paused;
    this.readyState = 4;
    this.muted = false;
  }
}
const playing = new Media(false), idle = new Media(true);
const window = {};
let listener;
const ctx = {
  window, top: window, location: new URL('https://www.twitch.tv/demo'),
  HTMLMediaElement: Media,
  document: {
    addEventListener(key, fn, capture) {
      assert.equal(key, 'playing');
      assert.equal(capture, true);
      assert.equal(listener, undefined);
      listener = fn;
    },
    removeEventListener(key, fn) {
      assert.equal(key, 'playing');
      assert.equal(listener, fn);
      listener = undefined;
    },
    querySelectorAll(selector) {
      assert.equal(selector, 'audio,video');
      return [playing, idle];
    }
  }
};
const apply = vm.runInNewContext('(' + source + ')', ctx);
apply('Twitch', false, 1);
assert.equal(playing.muted, true);
assert.equal(idle.muted, false);
playing.muted = false;
apply('Twitch', false, 1);
apply('Twitch', false, 3);
listener({target: playing});
assert.equal(playing.muted, false);
idle.paused = false;
listener({target: idle});
assert.equal(idle.muted, true);
apply('Twitch', false, 2);
assert.equal(idle.muted, true);
apply('Twitch', false, 3);
assert.equal(playing.muted, true);
apply('Twitch', false, 0);
assert.equal(playing.muted, true);
assert.equal(listener, undefined);
ctx.location = new URL('https://dashboard.twitch.tv/popout/demo');
playing.muted = false;
apply('', false, 1, 'other.example');
assert.equal(playing.muted, false);
apply('', false, 3, 'dashboard.twitch.tv');
assert.equal(playing.muted, true);
apply('', false, 0, 'dashboard.twitch.tv');
assert.equal(listener, undefined);
console.log('已播放補初始化、暫停、獨立開關、停用不解除靜音及網域限制測試通過');
