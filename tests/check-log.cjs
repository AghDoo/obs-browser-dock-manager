const fs = require('node:fs');
const assert = require('node:assert/strict');
const log = fs.readFileSync(process.argv[2],'utf8');
for (const [name, height] of Object.entries({Twitch:360,YouTube:144,KICK:160})) {
  const lines = log.split(/\r?\n/).filter(line => line.includes('[obs-browser-dock-manager] '+name+' page='));
  const events = lines.map(line=>Object.fromEntries(line.match(/\w+=\w+/g).map(pair=>pair.split('='))));
  const pages = new Set(events.map(e=>e.page));
  assert.equal(pages.size,2,name);
  let seq=0;
  for (const e of events) {
    if (e.event==='ready') seq=0;
    assert.equal(Number(e.seq),++seq,name);
  }
  for (const type of ['playing','mute','skipMute','skipQuality','reset','loadstart','loadedmetadata']) {
    assert.ok(events.some(e=>e.event===type),name+' '+type);
  }
  assert.ok(events.some(e=>e.player==='2' && e.event==='playing'),name);
  assert.ok(events.some(e=>e.event==='selected' && Number(e.value)===height),name);
  assert.ok(events.some(e=>e.event==='resize' && Number(e.height)===height),name);
  console.log(name, events.length, '筆事件順序、播放器替換、重設與畫質檢查通過');
}
assert.ok(!log.includes('[obs-browser-dock-manager] Control page='));
