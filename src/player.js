(platform, lab) => {
  const sites = {
    Twitch: ['www.twitch.tv', 'twitch.tv'],
    YouTube: ['www.youtube.com', 'youtube.com'],
    KICK: ['kick.com', 'www.kick.com']
  };
  if (window !== top || window.__obsDockManager) return;
  if (lab ? location.origin !== 'http://127.0.0.1:49377' :
      location.protocol !== 'https:' || !sites[platform]?.includes(location.hostname)) return;
  window.__obsDockManager = true;

  const mute = m => { if (!m.muted) m.muted = true; };
  function scan(root) {
    if (root instanceof HTMLMediaElement) mute(root);
    root.querySelectorAll?.('audio,video').forEach(mute);
  }
  for (const event of ['loadstart', 'play', 'playing', 'volumechange']) {
    document.addEventListener(event, e => {
      if (e.target instanceof HTMLMediaElement) mute(e.target);
    }, true);
  }
  new MutationObserver(rows => {
    for (const row of rows) for (const node of row.addedNodes) scan(node);
  }).observe(document, {subtree: true, childList: true});
  scan(document);

  const visible = el => el.getClientRects().length && el.getBoundingClientRect().width > 0;
  const buttons = () => [...document.querySelectorAll(
    'button,[role=menuitem],[role=menuitemradio],[role=radio],[role=button]'
  )].filter(visible);
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function waitFor(find) {
    for (let i = 0; i < 10; i++) {
      const el = find();
      if (el) return el;
      await pause(120);
    }
  }
  const gear = {
    YouTube: '.ytp-settings-button',
    Twitch: '[data-a-target=player-settings-button],[data-a-target=clip-stage-settings-button]',
    KICK: '#injected-channel-player button:is([aria-label="設定"],[aria-label="Settings"],[aria-label="设置"])'
  }[platform];
  const quality = /^(畫質|畫面品質|品質|質量|画质|质量|清晰度|Quality)/i;
  const resolution = b => Number(b.innerText.trim().match(/^(\d{2,4})p/i)?.[1] || 0);
  async function selectLowest(video) {
    // 只操作這次打開的選單，略過使用者原先開啟的控制項。
    const before = new Set(buttons());
    const url = location.href;
    const valid = () => video.isConnected && location.href === url;
    const r = video.getBoundingClientRect();
    if (platform !== 'YouTube') {
      for (const type of ['pointermove', 'mousemove']) {
        video.dispatchEvent(new PointerEvent(type, {bubbles: true, pointerType: 'mouse',
          clientX: r.left + r.width / 2, clientY: r.top + r.height / 2}));
      }
    }
    const settings = await waitFor(() => [...document.querySelectorAll(gear)].find(visible));
    if (!valid() || !settings || settings.getAttribute('aria-expanded') === 'true') return;
    settings.click();
    const menu = () => buttons().filter(b => !before.has(b) &&
      (platform !== 'YouTube' || b.closest('.ytp-settings-menu')));
    const item = await waitFor(() => menu().find(b => quality.test(b.innerText.trim())));
    if (!valid()) return;
    if (!item) {
      if (settings.getAttribute('aria-expanded') === 'true') settings.click();
      return;
    }
    item.click();
    const choices = await waitFor(() => {
      const rows = menu().filter(resolution);
      return rows.length ? rows : null;
    });
    if (!choices || !valid()) return;
    await pause(180);
    const lowest = menu().filter(resolution).sort((a,b) => resolution(a) - resolution(b))[0];
    if (!lowest || !valid()) return;
    lowest.click();
    return resolution(lowest);
  }

  let lastVideo, lastPath, busy = false, next = 0, height = 0;
  async function tick() {
    if (busy) return;
    const video = [...document.querySelectorAll('video')].find(v =>
      !v.paused && v.readyState >= 2 && visible(v));
    if (!video) return;
    if (video !== lastVideo || location.pathname + location.search !== lastPath) {
      lastVideo = video;
      lastPath = location.pathname + location.search;
      height = next = 0;
    }
    if (Date.now() < next || (height && video.videoHeight <= height)) return;
    busy = true;
    try {
      height = await selectLowest(video) || 0;
    } finally {
      next = Date.now() + (height ? 30000 : 15000);
      busy = false;
    }
  }
  setInterval(tick, 2000);
  tick();
}
