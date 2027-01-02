const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync(__dirname + '/../src/player.js', 'utf8');
const records = [], handlers = new Map();
const window = {};
class Media {
  tagName = 'VIDEO';
  muted = false;
  readyState = 4;
  videoHeight = 720;
  isConnected = true;
  getBoundingClientRect() { return {width:640}; }
}
let title = '私密  頻道';
const document = {
  get title() { return title; },
  set title(v) {
    title = v;
    if (v.startsWith('OBDM|')) records.push(v.split('|'));
  },
  querySelectorAll() { return []; },
  addEventListener(name, fn) { handlers.set(name, fn); },
  removeEventListener(name, fn) { if (handlers.get(name) === fn) handlers.delete(name); }
};
const apply = vm.runInNewContext('(' + source + ')', {
  window, top:window, document, HTMLMediaElement: Media,
  location:new URL('https://www.youtube.com/watch?v=private'),
  MutationObserver:class {observe() {} disconnect() {}},
  setTimeout(fn) { queueMicrotask(fn); }, clearTimeout() {}
});
const emit = (type, target) => handlers.get(type)({type, target});
const settle = () => new Promise(resolve => setImmediate(resolve));
(async () => {
  const v = new Media();
  apply('YouTube', false, 3, 'youtube.com', true);
  for (const type of ['loadstart','loadedmetadata','playing']) emit(type, v);
  await settle();
  assert.deepEqual(records.map(r => r[5]),
    ['ready','loadstart','loadedmetadata','playing','mute','qualityStart','noGear']);
  assert.equal(v.muted, true);
  v.muted = false;
  for (const type of ['volumechange','ended','emptied','playing']) emit(type,v);
  assert.equal(v.muted,false);
  assert.deepEqual(records.slice(-3).map(r => r[5]), ['playing','skipMute','skipQuality']);
  assert.equal(records.at(-1)[3], '1');
  emit('play', new Media());
  assert.equal(records.at(-1)[3], '2');
  assert.equal(records.map(r=>r.join('|')).join('').includes('private'),false);
  assert.equal(document.title,'私密  頻道');
  apply('YouTube', false, 3, 'youtube.com', false);
  assert.deepEqual([...handlers.keys()],['playing']);
  const count = records.length;
  emit('playing', v);
  assert.equal(records.length,count);
  assert.equal(v.muted,false);
  apply('YouTube', false, 3, 'youtube.com', true);
  for (let i=0;i<200;i++) emit('waiting',v);
  assert.equal(records.length,120);
  assert.equal(records.at(-1)[5],'limited');
  apply('YouTube', false, 0);
  assert.equal(handlers.size,0);
  console.log('診斷事件順序、選單逾時、標題還原、開關與日誌限量檢查通過');
})();
