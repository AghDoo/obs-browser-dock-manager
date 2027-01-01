(platform, lab, flags = 3, host = '') => {
  const sites = {
    Twitch: ['www.twitch.tv', 'twitch.tv'],
    YouTube: ['www.youtube.com', 'youtube.com'],
    KICK: ['kick.com', 'www.kick.com']
  };
  if (window !== top) return;
  const supported = sites[platform]?.includes(location.hostname);
  const allowed = lab ? location.origin === 'http://127.0.0.1:49377' :
    location.protocol === 'https:' && (platform ? supported : host === location.hostname);
  if (!allowed) flags = 0;
  if (!platform) flags &= 1;
  const old = window.__obsDockManager;
  if (old?.platform === platform && flags) {
    old.update(flags);
    return;
  }
  old?.stop();
  if (!flags) return;

  const MUTE = 1, LOWEST = 2;
  let muted = new WeakSet(), selected = new WeakSet();
  let active = true, generation = 0, cancelWait;
  let queue = Promise.resolve();
  const playing = event => initialize(event.target);

  // 只在初次注入或明確啟用功能時補處理已在播放的元素。
  function catchUp(mask) {
    document.querySelectorAll('audio,video').forEach(media => {
      if (!media.paused && !media.ended && media.readyState >= 2) initialize(media, mask);
    });
  }
  function invalidate() {
    generation++;
    cancelWait?.();
  }
  function reset() {
    invalidate();
    muted = new WeakSet();
    selected = new WeakSet();
  }
  function update(next) {
    const enabled = next & ~flags;
    if ((flags ^ next) & LOWEST) {
      invalidate();
      selected = new WeakSet();
    }
    if ((flags ^ next) & MUTE) muted = new WeakSet();
    flags = next;
    if (enabled) catchUp(enabled);
  }
  function stop() {
    active = false;
    invalidate();
    document.removeEventListener('playing', playing, true);
    delete window.__obsDockManager;
  }

  const visible = el => el.getClientRects().length && el.getBoundingClientRect().width > 0;
  const buttons = () => [...document.querySelectorAll(
    'button,[role=menuitem],[role=menuitemradio],[role=radio],[role=button]'
  )].filter(visible);
  // 只在等待選單時監聽變化，逾時即解除監聽。
  function waitFor(find) {
    const ready = find();
    if (ready || !active) return ready;
    return new Promise(resolve => {
      const changes = new MutationObserver(() => {
        const result = find();
        if (result) finish(result);
      });
      const timeout = setTimeout(() => finish(), 1500);
      function finish(value) {
        clearTimeout(timeout);
        changes.disconnect();
        cancelWait = undefined;
        resolve(value);
      }
      cancelWait = () => finish();
      changes.observe(document, {childList: true, subtree: true, characterData: true,
        attributes: true, attributeFilter: ['class','style','hidden','aria-expanded']});
    });
  }
  const gear = {
    YouTube: '.ytp-settings-button',
    Twitch: '[data-a-target=player-settings-button],[data-a-target=clip-stage-settings-button]',
    KICK: '#injected-channel-player button:is([aria-label="設定"],[aria-label="Settings"],[aria-label="设置"])'
  }[platform];
  const quality = /^(畫質|畫面品質|品質|質量|画质|质量|清晰度|Quality)/i;
  const resolution = b => Number(b.innerText.trim().match(/^(\d{2,4})p/i)?.[1] || 0);
  async function selectLowest(video, session) {
    // 只操作這次打開的選單，略過使用者原先開啟的控制項。
    const before = new Set(buttons());
    const url = location.href;
    const valid = () => active && generation === session && video.isConnected &&
      !video.paused && location.href === url;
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
    // 等同一批選項完成渲染，避免只選到第一個解析度。
    await new Promise(resolve => setTimeout(resolve, 180));
    const lowest = menu().filter(resolution).sort((a,b) => resolution(a) - resolution(b))[0];
    if (!lowest || !valid()) return;
    lowest.click();
  }

  function initialize(media, mask = flags) {
    if (!active || !(media instanceof HTMLMediaElement)) return;
    if ((mask & MUTE) && !muted.has(media)) {
      muted.add(media);
      media.muted = true;
    }
    if (!(mask & LOWEST) || media.tagName !== 'VIDEO' || selected.has(media)) return;
    // 先記錄再開始非同步操作，避免緩衝或切換畫質引起重複初始化。
    selected.add(media);
    const session = generation;
    queue = queue.then(() => {
      if (!active || session !== generation || !media.isConnected || media.paused) return;
      return selectLowest(media, session);
    }).catch(() => console.warn('[obs-browser-dock-manager] 最低畫質初始化失敗'));
  }

  window.__obsDockManager = {platform, reset, update, stop};
  document.addEventListener('playing', playing, true);
  catchUp(flags);
}
