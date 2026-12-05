import { api, state, setUser, applyAppearance, subscribe, initBackend, emit, isBeta } from './store.js';
import { el, esc, plural } from './util.js';
import { icon, logoMark, setLogoSource, solidIcon } from './icons.js';
import { toast, openSheet } from './ui.js';
import { renderAuth } from './views/auth.js';
import { buildStudio, openStudioAppearance, updateStudioAccount, wantsStudio } from './studio.js?v=market6';
import { isStudioQuiet } from './studio-mode.js';

const TABS = [
  ['feed', 'Лента', 'feed'],
  ['videos', 'Видео', 'video'],
  ['chats', 'Чаты', 'chats'],
  ['games', 'Игры', 'games'],
  ['settings', 'Настройки', 'settings'],
  ['profile', 'Профиль', 'profile']
];

const views = {
  feed: () => import('./views/feed.js?v=recode5'),
  videos: () => import('./views/videos.js?v=recode5'),
  chats: () => import('./views/chats.js?v=chatstyles1'),
  games: () => import('./views/games.js?v=studio2'),
  settings: () => import('./views/settings.js?v=recode5'),
  profile: () => import('./views/profile.js?v=market6'),
  market: () => import('./views/studio-market.js?v=market6')
};

const root = document.getElementById('app');
let shell = null;
const SILVER_PROFILE_ID = 'a86a856e-5c8d-4bca-9637-176b3d673baf';

function canUseStudio(user = state.user) {
  return !sessionPending && api.mode === 'supabase' &&
    window.SPOKUM_SUPABASE_URL === 'https://api.spokum.ru' && user?.id === SILVER_PROFILE_ID;
}

function changeLayout() {
  buildShell();
  openTab(state.tab || 'feed');
}
let socket = null;

const LOGO_FILES = ['logo.png', 'logo.jpg', 'logo.jpeg', 'logo.webp', 'logo.svg'];

function tryLogo(url) {
  return new Promise((done) => {
    const probe = new Image();
    const finish = (result) => {
      clearTimeout(timer);
      done(result);
    };
    const timer = setTimeout(() => finish(false), 2500);
    probe.onload = () => finish(true);
    probe.onerror = () => finish(false);
    probe.src = url;
  });
}

function networkBar() {
  let bar = document.querySelector('.offline-bar');
  const broken = !navigator.onLine || sessionPending;
  if (!broken) {
    bar?.remove();
    delete document.documentElement.dataset.offline;
    return;
  }
  const text = navigator.onLine
    ? 'Связь с базой пропала. Показываем сохранённое'
    : 'Нет интернета. Показываем сохранённое';
  document.documentElement.dataset.offline = 'yes';
  if (bar) {
    const span = bar.querySelector('span');
    if (span) span.textContent = text;
    return;
  }
  bar = el(`<div class="offline-bar">${icon('warn', 15)}<span>${text}</span></div>`);
  document.body.appendChild(bar);
}

function watchNetwork() {
  const update = () => {
    state.online = navigator.onLine;
    networkBar();
    emit('network', state.online);
    if (navigator.onLine) bringBackSession();
    if (navigator.onLine && state.tab) openTab(state.tab);
  };
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  
  
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') bringBackSession();
  });
  networkBar();
}

const IN_APP = location.hostname === 'spokum.local' || location.hostname === 'appassets.androidplatform.net';

const REQUIRED_SW_VERSION = 'spokum-v100-halloween';

async function purgeStaleWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const reg of registrations) {
      await reg.unregister();
    }
  } catch {}
}

function registerWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (IN_APP) {
    navigator.serviceWorker.getRegistrations?.()
      .then((list) => list.forEach((registration) => registration.unregister()))
      .catch(() => {});
    return;
  }

  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'FORCE_RELOAD') {
      setTimeout(() => location.reload(), 500);
    }
  });

  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    reg.update().catch(() => {});
  }).catch(() => {});
}

async function detectLogo() {
  for (const file of LOGO_FILES) {
    if (!(await tryLogo(file))) continue;
    setLogoSource(file);
    document.documentElement.dataset.logo = 'custom';
    const link = document.querySelector('link[rel="icon"]');
    if (link) link.href = file;
    return;
  }
}

function topOverlay() {
  const layers = [...document.querySelectorAll('.sheet-backdrop, .chat-view, .game-stage, .story-view, .lightbox')];
  return layers.length ? layers[layers.length - 1] : null;
}

let backAt = 0;

function goBackInside() {
  const now = Date.now();
  if (now - backAt < 400) return true;
  backAt = now;
  const layer = topOverlay();
  if (layer) {
    const close = layer.querySelector('[data-back]');
    if (close) close.click();
    else layer.remove();
    document.body.style.overflow = '';
    return true;
  }
  if (state.user && state.tab && state.tab !== 'feed') {
    openTab('feed');
    return true;
  }
  const host = shell?.querySelector('[data-view]');
  if (host && host.scrollTop > 0) host.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: 'smooth' });
  return true;
}

function watchSwipes() {
  let start = null;
  document.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1) return;
    const point = event.touches[0];
    const edge = point.clientX < 26 || point.clientX > window.innerWidth - 26;
    start = edge ? { x: point.clientX, y: point.clientY, at: Date.now() } : null;
  }, { passive: true });

  document.addEventListener('touchend', (event) => {
    if (!start) return;
    const point = event.changedTouches[0];
    const dx = point.clientX - start.x;
    const dy = point.clientY - start.y;
    const quick = Date.now() - start.at < 700;
    start = null;
    if (!quick || Math.abs(dx) < 80 || Math.abs(dy) > 70) return;
    goBackInside();
  }, { passive: true });
}

window.__spokumBack = () => {
  goBackInside();
  return true;
};

let leaveHint = 0;

function guardHistory() {
  try {
    history.replaceState({ spokum: 'root' }, '');
    history.pushState({ spokum: 'guard' }, '');
  } catch {
    return;
  }
  window.addEventListener('popstate', () => {
    const recent = Date.now() - backAt < 400;
    const deep = recent || !!topOverlay() || (state.user && state.tab && state.tab !== 'feed');
    goBackInside();
    if (deep) {
      leaveHint = 0;
      try {
        history.pushState({ spokum: 'guard' }, '');
      } catch {}
      return;
    }
    if (window.SpokumHost || Date.now() - leaveHint > 2500) {
      leaveHint = Date.now();
      import('./ui.js?v=market6').then(({ toast }) => toast('Ещё раз назад, чтобы выйти')).catch(() => {});
      try {
        history.pushState({ spokum: 'guard' }, '');
      } catch {}
      return;
    }
    leaveHint = 0;
  });
}

async function checkDevice(fresh) {
  if (!api.touchDevice) return false;
  try {
    const { deviceInfo, rememberBlock } = await import('./device.js?v=20261123');
    const info = await deviceInfo();
    const { state: ban } = await api.touchDevice(info, fresh);
    rememberBlock(ban);
    if (ban?.blocked) {
      showBlocked(ban);
      return true;
    }
  } catch {}
  return false;
}

function showBlocked(ban) {
  const until = ban.forever || !ban.until
    ? 'навсегда'
    : 'до ' + new Date(typeof ban.until === 'string' ? Date.parse(ban.until) : ban.until).toLocaleString('ru-RU');
  document.body.innerHTML = `<div class="block-screen">
    <span style="color:#c98b8b">${icon('ban', 44, 1.6)}</span>
    <div class="strong" style="font-size:18px">Устройство заблокировано</div>
    <p class="small muted" style="margin:0;max-width:340px;line-height:1.55">С этого устройства нельзя зайти и завести аккаунт ${until}.${ban.reason ? ' Причина: ' + ban.reason + '.' : ''}</p>
    <p class="tiny muted" style="margin:0;max-width:340px;line-height:1.5">Считаете, что это ошибка - напишите администрации с другого устройства.</p>
  </div>`;
  api.logout?.().catch(() => {});
}

let sessionPending = false;
let sessionTries = 0;

const SESSION_TRIES_MAX = 480;

async function bringBackSession() {
  if (!sessionPending || !navigator.onLine) return;
  if (sessionTries > SESSION_TRIES_MAX) return;
  sessionTries += 1;
  let user = null;
  try {
    ({ user } = await api.me());
  } catch {
    return;
  }
  if (user) {
    sessionPending = false;
    networkBar();
    setUser(user);
    announcePremium(user);
    changeLayout();
    return;
  }
  if (api.sessionGone?.() !== false) {
    sessionPending = false;
    networkBar();
    setUser(null);
    renderAuth(root, start);
  }
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

function remoteConfigured() {
  if (window.SPOKUM_FORCE_LOCAL) return false;
  const params = new URLSearchParams(location.search);
  if (params.get('local') === '1') return false;
  return !!(window.SPOKUM_SUPABASE_URL || window.SPOKUM_API || params.get('supabaseUrl') || params.get('api'));
}

function showNoBase() {
  root.innerHTML = `<div class="auth-wrap"><div class="auth-logo">${logoMark(38)}</div>
    <div class="col" style="gap:10px;max-width:340px;text-align:center;align-items:center">
      <div class="strong" style="font-size:17px">База не отвечает</div>
      <p class="small muted" style="margin:0;line-height:1.55">Интернет есть, а сервер молчит. Аккаунт на месте, вход не потерян - просто нажмите «Повторить».</p>
      <button class="btn btn-primary" data-retry style="width:100%">Повторить</button>
    </div></div>`;
  root.querySelector('[data-retry]').onclick = () => location.reload();
}

async function waitForBackend() {
  const ready = initBackend();
  const slow = await Promise.race([
    ready.then(() => 'ready'),
    new Promise((done) => setTimeout(() => done('slow'), 12000))
  ]).catch(() => 'slow');
  if (slow === 'slow' && remoteConfigured() && navigator.onLine) {
    const note = root.querySelector('.auth-logo');
    if (note) note.insertAdjacentHTML('afterend', '<div class="tiny muted" style="text-align:center;margin-top:10px">Связываемся с базой, это может занять минуту</div>');
    await Promise.race([ready.catch(() => {}), pause(20000)]);
  }
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    if (!remoteConfigured() || !navigator.onLine || api.mode !== 'local') break;
    await pause(1500 * attempt);
    await Promise.race([initBackend().catch(() => {}), pause(15000)]);
  }
}

async function boot() {
  applyAppearance(null);
  await detectLogo();
  root.innerHTML = `<div class="auth-wrap"><div class="auth-logo">${logoMark(38)}</div></div>`;
  purgeStaleWorker();
  const nukeAI = () => {
    document.querySelectorAll('[data-ai-chat]').forEach((el) => el.remove());
  };
  nukeAI();
  setInterval(nukeAI, 1000);
  new MutationObserver(nukeAI).observe(document.body, { childList: true, subtree: true });
  watchNetwork();
  watchSwipes();
  guardHistory();
  import('./views/settings.js?v=20261123').then((module) => {
    module.applyNight?.();
    module.applyComfort?.();
    setInterval(() => module.applyNight?.(), 300000);
  }).catch(() => {});
  await waitForBackend();
  if (remoteConfigured() && navigator.onLine && api.mode === 'local') {
  }
  let fromCache = false;
  try {
    const { user } = await api.me();
    if (user) setUser(user);
    else {
      const kept = api.cachedUser?.() || null;
      setUser(kept);
      fromCache = !!kept;
    }
  } catch (error) {
    const kept = api.cachedUser?.() || null;
    setUser(kept);
    fromCache = !!kept;
  }
  if (await checkDevice(false)) return;
  if (!state.user) {
    renderAuth(root, start);
    return;
  }
  if (fromCache) {
    
    
    
    if (api.sessionGone?.() === true) {
      setUser(null);
      renderAuth(root, start);
      return;
    }
    sessionPending = true;
    networkBar();
    setInterval(bringBackSession, 30000);
  }
  const { pinOn, askPin } = await import('./pin.js?v=20261123');
  if (pinOn()) {
    const ok = await askPin(root);
    if (!ok) {
      await api.logout().catch(() => {});
      setUser(null);
      renderAuth(root, start);
      return;
    }
  }
  start();
  announcePremium(state.user);
  checkPixelBattle();
  import('./views/future-letter.js?v=20261123')
    .then(({ notifyFutureLetters }) => notifyFutureLetters())
    .catch(() => {});
}

function checkPixelBattle() {
  if (!isBeta(state.user)) return;
  if (!api.activePixelBattle) return;
  api.activePixelBattle().then((battle) => {
    if (!battle?.active) return;
    if (document.querySelector('.pixel-banner')) return;
    const banner = el(`<div class="pixel-banner" style="position:fixed;top:0;left:0;right:0;z-index:999;background:linear-gradient(135deg,var(--accent),var(--accent-2));color:var(--accent-ink);padding:8px 16px;display:flex;align-items:center;gap:10px;font-size:13px;font-weight:600;box-shadow:0 2px 12px rgba(0,0,0,.3)">
      ${icon('spark', 16)} <span>Начался пиксель-батл! Захватывай холст</span>
      <button class="btn btn-sm" data-pixel-go style="margin-left:auto;background:rgba(0,0,0,.2);color:inherit;border:none;padding:4px 12px;border-radius:8px;font-weight:600">Зайти</button>
      <button class="btn btn-sm" data-pixel-close style="background:transparent;border:none;color:inherit;padding:4px 8px;font-size:18px;opacity:.6">x</button>
    </div>`);
    document.body.appendChild(banner);
    document.body.style.paddingTop = '40px';
    banner.querySelector('[data-pixel-go]').onclick = async () => {
      const { openPixelBattle } = await import('./views/pixel-battle.js?v=20261123');
      openPixelBattle();
    };
    banner.querySelector('[data-pixel-close]').onclick = () => {
      banner.remove();
      document.body.style.paddingTop = '';
    };
  }).catch(() => {});
}

async function handOverSession() {
  if (!window.SpokumHost?.setAuth || !state.user) return;
  try {
    const tokens = await api.saveSession?.();
    if (!tokens?.refresh_token) return;
    window.SpokumHost.setAuth(
      window.SPOKUM_SUPABASE_URL || '',
      window.SPOKUM_SUPABASE_KEY || '',
      tokens.refresh_token
    );
  } catch {}
}

function start() {
  window.__spokum = { openTab };
  buildShell();
  openTab(state.tab || 'feed');
  connectSocket();
  askJournal();
  import('./call.js?v=20261123').then((module) => module.initCalls()).catch(() => {});
  import('./views/notifications.js?v=recode5').then((module) => {
    module.refreshBell();
    setTimeout(() => module.offerNotifications?.(), 4000);
  }).catch(() => {});
  import('./accounts.js?v=20261123').then((module) => module.rememberCurrent()).catch(() => {});
  if (api.tidyProfile) {
    setTimeout(() => {
      api.tidyProfile()
        .then((result) => {
          if (result?.moved) refreshUser();
        })
        .catch(() => {});
    }, 6000);
  }
  handOverSession();
}

async function askJournal() {
  if (!state.user || !navigator.onLine) return;
  try {
    const journal = await import('./views/journal.js?v=20261123');
    if (!(await journal.shouldAskToday())) return;
    setTimeout(() => journal.openJournal(), 1200);
  } catch {}
}

function buildShell() {
  const studio = canUseStudio() && wantsStudio(state.user);
  const html = document.documentElement;
  html.toggleAttribute('data-studio', studio);
  if (!studio) {
    delete html.dataset.studioTheme;
    delete html.dataset.studioQuietUntil;
  }
  if (studio) {
    shell = buildStudio(state.user, TABS, openTab, changeLayout);
    root.replaceChildren(shell);
    return;
  }
  shell = el(`
    <div>
      <main class="shell" data-view></main>
      <nav class="nav" data-nav></nav>
    </div>`);
  root.innerHTML = '';
  root.appendChild(shell);

  const nav = shell.querySelector('[data-nav]');
  nav.innerHTML = TABS.map(
    ([key, label, glyph]) => `<button class="nav-item" data-tab="${key}">${icon(glyph, 21, 1.8)}<span>${label}</span></button>`
  ).join('');
  nav.querySelectorAll('[data-tab]').forEach((button) => {
    button.onclick = () => openTab(button.dataset.tab);
  });
}

const PREMIUM_SEEN = 'spokum.premium.seen';

function announcePremium(user) {
  if (!user?.premiumUntil || user.premiumUntil <= Date.now()) return;
  let seen = 0;
  try {
    seen = Number(localStorage.getItem(PREMIUM_SEEN) || 0);
  } catch {}
  if (seen >= user.premiumUntil) return;
  try {
    localStorage.setItem(PREMIUM_SEEN, String(user.premiumUntil));
  } catch {}

  const until = new Date(user.premiumUntil);
  const days = Math.max(1, Math.ceil((user.premiumUntil - Date.now()) / 86400000));
  const body = el(`
    <div class="col center" style="text-align:center">
      <div style="display:flex;justify-content:center;color:#c6b083">${solidIcon('crown', 46)}</div>
      <div class="strong" style="font-size:20px">Вам выдали СпокУм Премиум</div>
      <div class="col" style="gap:8px;text-align:left;margin-top:6px">
        <div class="card" style="padding:12px">
          <div class="tiny muted">Срок</div>
          <div class="small strong" style="margin-top:2px">${days} ${plural(days, 'день', 'дня', 'дней').split(' ')[1]}, до ${esc(until.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }))}</div>
        </div>
        <div class="card" style="padding:12px">
          <div class="tiny muted">Причина</div>
          <div class="small" style="margin-top:2px;line-height:1.45">${esc(user.premiumReason || 'Без причины')}</div>
        </div>
      </div>
      <button class="btn btn-primary" data-ok style="margin-top:6px">Спасибо</button>
    </div>`);
  const sheet = openSheet('', body);
  body.querySelector('[data-ok]').onclick = () => sheet.close();
}

export async function refreshUser() {
  if (!state.user || state.quiet) return;
  try {
    const { user } = await api.me();
    if (!user) return;
    announcePremium(user);
    const changed = ['isAdmin', 'isModerator', 'isDeveloper', 'isVerified', 'mutedUntil', 'bannedUntil', 'premiumUntil']
      .some((key) => user[key] !== state.user[key]);
    setUser(user);
    if (changed && state.tab) openTab(state.tab);
  } catch {}
}

async function openTab(tab) {
  if (!Object.hasOwn(views, tab) || !shell?.isConnected) return;
  if (tab === 'market' && !shell.classList.contains('studio')) tab = 'feed';
  state.tab = tab;
  window.__spokum = { openTab };
  const frame = shell;
  const studio = frame.classList.contains('studio');
  const main = frame.querySelector('[data-view]');
  const host = studio ? el(`<div class="studio-page" data-page="${tab}"></div>`) : main;
  if (studio) {
    host.innerHTML = '<p class="muted" role="status">Загрузка…</p>';
    main.replaceChildren(host);
    frame.querySelector('[data-location]').textContent = TABS.find(([key]) => key === tab)?.[1] || (tab === 'market' ? 'Маркет' : '');
    frame.querySelector('[data-studio-action="more"]').classList.toggle('active', ['settings', 'videos'].includes(tab));
    window.scrollTo({ top: 0 });
    for (const button of frame.querySelectorAll('[data-tab]')) {
      const current = button.dataset.tab === tab;
      button.classList.toggle('active', current);
      if (current) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
  }
  if (state.user && navigator.onLine && (!studio || ['feed', 'profile'].includes(tab))) {
    const { loadStories } = await import('./views/stories.js?v=20261123');
    await Promise.race([loadStories(), new Promise((done) => setTimeout(done, 4000))]);
  }
  if (!host.isConnected || frame !== shell || state.tab !== tab) return;
  if (!studio) frame.querySelectorAll('[data-tab]').forEach((button) => button.classList.toggle('active', button.dataset.tab === tab));
  host.scrollTop = 0;
  window.scrollTo({ top: 0 });
  host.innerHTML = '';
  try {
    const module = await (studio && tab === 'games' ? import('./views/studio-games.js?v=market6') : views[tab]());
    if (!host.isConnected || state.tab !== tab) return;
    await module.render(host, state.user);
    if (tab === 'settings' && canUseStudio() && host.isConnected && state.tab === tab) {
      const appearance = el('<button class="btn" type="button">Оформление беты</button>');
      appearance.onclick = () => {
        if (canUseStudio()) openStudioAppearance(state.user, changeLayout, studio);
      };
      host.querySelector('.topbar')?.append(appearance);
    }
  } catch (error) {
    if (studio) {
      host.replaceChildren(el('<div class="empty" role="alert">Не удалось открыть раздел. <button class="btn" type="button">Повторить</button></div>'));
      host.querySelector('button').onclick = () => openTab(tab);
    } else {
      host.innerHTML = `<div class="empty">${esc(error.message)}</div>`;
    }
  }
  if (!host.isConnected || frame !== shell || state.tab !== tab) return;
  try {
    const bell = await import('./views/notifications.js?v=recode5');
    if (!studio) bell.mountBell(host, tab);
    if (Date.now() - bellAt > 20000) {
      bellAt = Date.now();
      bell.refreshBell();
    }
  } catch {}
  if (Date.now() - unreadAt > 45000) {
    unreadAt = Date.now();
    refreshUnread();
  }
}

async function refreshUnread() {
  if (!state.user || state.quiet) return;
  try {
    const { chats } = await api.chats();
    const total = chats.reduce((sum, chat) => sum + chat.unread, 0);
    const button = shell?.querySelector('[data-tab="chats"]');
    if (!button) return;
    button.querySelector('.nav-dot')?.remove();
    if (total > 0) button.appendChild(el(`<span class="nav-dot">${total > 99 ? '99' : total}</span>`));
  } catch {}
}

function connectSocket() {
  if (api.mode !== 'remote' || !api.socketUrl) return;
  const url = api.socketUrl();
  if (!url) return;
  try {
    socket = new WebSocket(url);
  } catch {
    return;
  }
  socket.onmessage = (event) => {
    let payload;
    try {
      payload = JSON.parse(event.data);
    } catch {
      return;
    }
    if (payload.type === 'message') {
      window.dispatchEvent(new CustomEvent('spokum:message', { detail: payload.message }));
      refreshUnread();
    }
    if (payload.type === 'call' && payload.action === 'ring' && payload.from?.id !== state.user?.id) {
      toast(`${payload.from.displayName} звонит`);
    }
  };
  socket.onclose = () => {
    setTimeout(() => {
      if (state.user) connectSocket();
    }, 4000);
  };
}


document.addEventListener('click', (event) => {
  const badge = event.target.closest?.('[data-badge]');
  if (!badge) return;
  event.preventDefault();
  event.stopPropagation();
  toast(badge.dataset.badge);
}, true);

document.addEventListener('click', async (event) => {
  const photo = event.target.closest?.('.chat-photo-button');
  const shot = photo?.querySelector('img') || event.target.closest?.('.status-icon, .zoomable, .post-image img, .album-shot');
  if (!shot || !shot.src) return;
  event.preventDefault();
  event.stopPropagation();
  const { openLightbox } = await import('./ui.js?v=market6');
  const group = shot.closest('[data-album]');
  if (group) {
    const all = [...group.querySelectorAll('img')].map((node) => node.dataset.full || node.src);
    openLightbox(all, { start: all.indexOf(shot.dataset.full || shot.src), caption: shot.dataset.caption || '' });
    return;
  }
  openLightbox(shot.dataset.full || shot.src, { caption: shot.dataset.caption || (shot.classList.contains('status-icon') ? 'Статус' : '') });
}, true);

window.addEventListener('spokum:message', (event) => {
  unreadAt = Date.now();
  refreshUnread();
  try {
    if (window.SpokumHost?.showNotification && document.hidden) {
      const msg = event.detail;
      if (msg && msg.body) {
        const name = msg.author?.displayName || msg.author?.username || 'СпокУм';
        window.SpokumHost.showNotification(name, String(msg.body).slice(0, 100));
      }
    }
  } catch {}
});

window.addEventListener('spokum:notify', async (event) => {
  const bell = await import('./views/notifications.js?v=recode5');
  const item = event.detail || {};
  if (!bell.markShown(item.id)) return;
  bell.bumpBell();
  if (isStudioQuiet()) return;
  try {
    if (window.SpokumHost?.showNotification) {
      window.SpokumHost.showNotification(item.title || 'СпокУм', item.body || '');
    }
  } catch {}
  if (state.quiet) return;
  if (document.hidden) bell.systemNotify(item);
  else if (item.kind !== 'message' && item.kind !== 'newpost') toast(item.title || 'Новое уведомление');
});

let unreadAt = 0;
let bellAt = 0;

let ringAt = 0;

async function pullNews() {
  if (!state.user) return;
  api.wake?.();
  if (api.remindersRing && Date.now() - ringAt > 60000) {
    ringAt = Date.now();
    try {
      await api.remindersRing();
    } catch {}
  }
  try {
    const bell = await import('./views/notifications.js?v=recode5');
    await bell.pullNotifications();
  } catch {}
  if (Date.now() - unreadAt > 45000) {
    unreadAt = Date.now();
    refreshUnread();
  }
}

let newsTimer = null;

function paceNews() {
  clearInterval(newsTimer);
  const gap = document.hidden ? 60000 : 20000;
  newsTimer = setInterval(pullNews, gap);
}

paceNews();
document.addEventListener('visibilitychange', () => {
  paceNews();
  if (!document.hidden) pullNews();
});
window.addEventListener('online', pullNews);
window.addEventListener('focus', pullNews);
setInterval(() => {
  if (document.hidden) return;
  refreshUser();
}, 120000);
subscribe((event) => {
  if (event !== 'user') return;
  applyAppearance(state.user);
  if (!canUseStudio()) {
    delete document.documentElement.dataset.studio;
    delete document.documentElement.dataset.studioTheme;
    delete document.documentElement.dataset.studioQuietUntil;
    if (state.user && shell?.isConnected && shell.classList.contains('studio')) changeLayout();
  } else if (shell?.isConnected && shell.classList.contains('studio')) {
    updateStudioAccount(shell, state.user);
  }
});

boot();
