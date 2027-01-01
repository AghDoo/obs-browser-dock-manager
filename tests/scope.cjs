const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(__dirname + '/../src/player.js', 'utf8');
function check(platform, url, expected, frame = false, lab = false) {
  const window = {};
  const ctx = {
    window, top: frame ? {} : window, location: new URL(url),
    HTMLMediaElement: class {}, MutationObserver: class { observe() {} },
    document: { addEventListener() {}, querySelectorAll() { return []; } },
    setInterval() {}, platform, lab
  };
  vm.runInNewContext('(' + source + ')(platform, lab)', ctx);
  assert.equal(Boolean(window.__obsDockManager), expected, url);
}
check('Twitch','https://www.twitch.tv/demo',true);
check('YouTube','https://www.youtube.com/@demo',true);
check('KICK','https://kick.com/demo',true);
check('KICK','https://kick.com/demo',false,true);
check('KICK','https://kick.com.example.org/',false);
check('Twitch','https://dashboard.twitch.tv/',false);
check('Twitch','https://kick.com/demo',false);
check('YouTube','https://studio.youtube.com/',false);
check('YouTube','http://youtube.com/',false);
check('YouTube','http://127.0.0.1:49377/YouTube',false);
check('YouTube','https://youtube.com/',false,false,true);
console.log('11 項面板範圍檢查通過');
