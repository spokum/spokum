import { icon, logoMark } from './icons.js';
import { avatar, openSheet, toast } from './ui.js';
import { el, esc } from './util.js';
import { isStudioQuiet } from './studio-mode.js';

const THEMES = [
  ['paper', 'Фарфор', '#f1f5f5', '#245b52'],
  ['night', 'Полночь', '#171b22', '#b9c9ff'],
  ['pine', 'Хвоя', '#15251f', '#bfe3a1'],
  ['clay', 'Терракота', '#f5e6db', '#8d3c28'],
  ['ocean', 'Берег', '#eaf1f7', '#244d69'],
  ['amber', 'Янтарь', '#33291d', '#efca86'],
  ['system', 'Как на устройстве', '#272b34', '#eae5da']
];

function readSetting(user, key) {
  try { return localStorage.getItem(`spokum.studio.${user.id}.${key}`); } catch { return null; }
}

function saveSetting(user, key, value) {
  try { localStorage.setItem(`spokum.studio.${user.id}.${key}`, value); } catch {}
}

export function wantsStudio(user) {
  return readSetting(user, 'layout') !== 'classic';
}

function setTheme(user) {
  const preferred = readSetting(user, 'theme');
  const theme = THEMES.some(([key]) => key === preferred) ? preferred : 'system';
  document.documentElement.dataset.studioTheme = theme;
  return theme;
}

export function openStudioAppearance(user, changeLayout, studio) {
  const selected = setTheme(user);
  const panel = el(`<div class="col">
    <div class="studio-swatches" role="group" aria-label="Цветовая тема">
      ${THEMES.map(([key, text, base, ink]) => `<button class="studio-swatch" type="button" data-choice="${key}" aria-pressed="${selected === key}">
        <span class="studio-swatch-sample" style="--sample:${base};--sample-ink:${ink}" aria-hidden="true">Аа</span><span>${text}</span>
      </button>`).join('')}
    </div>
    <button class="btn" type="button" data-layout>${studio ? 'Вернуть классический вид' : 'Включить новый вид'}</button>
  </div>`);
  if (!studio) panel.querySelector('.studio-swatches').hidden = true;
  const sheet = openSheet('Оформление', panel);
  panel.querySelectorAll('[data-choice]').forEach((button) => {
    button.onclick = () => {
      saveSetting(user, 'theme', button.dataset.choice);
      document.documentElement.dataset.studioTheme = button.dataset.choice;
      for (const option of panel.querySelectorAll('[data-choice]')) option.setAttribute('aria-pressed', String(option === button));
    };
  });
  panel.querySelector('[data-layout]').onclick = () => {
    saveSetting(user, 'layout', studio ? 'classic' : 'studio');
    sheet.close();
    changeLayout();
  };
}

export function updateStudioAccount(frame, user) {
  const identity = frame.querySelector('.studio-identity');
  identity.innerHTML = `${avatar(user, 46)}
    <span><strong>${esc(user.displayName || user.username)}</strong><small>@${esc(user.username)}</small></span>`;
  frame.querySelector('.studio-balance strong').textContent = Number(user.coins || 0).toLocaleString('ru-RU');
}

const primary = ['feed', 'chats', 'games', 'market', 'profile'];

function collectionActions(user, openTab, changeLayout) {
  return {
    search: async () => (await import('./views/search.js?v=recode5')).openSearch(),
    notifications: async () => (await import('./views/notifications.js?v=recode5')).openNotifications(),
    gifts: async () => (await import('./views/gifts.js?v=market6')).openMyGifts(user.id, true),
    shop: async () => (await import('./views/studio-gifts.js?v=market6')).openStudioShop(),
    wallet: async () => (await import('./views/gifts.js?v=market6')).openWallet(),
    bookmarks: async () => (await import('./views/bookmarks.js?v=20261123')).openBookmarks(),
    journal: async () => (await import('./views/journal.js?v=20261123')).openJournalHistory(),
    appearance: () => openStudioAppearance(user, changeLayout, true),
    videos: () => openTab('videos'),
    settings: () => openTab('settings')
  };
}

function syncQuiet(frame, user) {
  const until = Number(readSetting(user, 'quietUntil')) || 0;
  document.documentElement.dataset.studioQuietUntil = String(until);
  const toggle = frame.querySelector('[data-studio-action="quiet"]');
  if (!toggle) return;
  const enabled = isStudioQuiet();
  toggle.setAttribute('aria-pressed', String(enabled));
  const text = toggle.querySelector('span');
  text.textContent = enabled
    ? 'Тихий час до ' + new Date(until).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    : 'Тихий час';
}

function actionButton(id, label) {
  return `<button type="button" class="recode-action" data-studio-action="${id}"><span>${label}</span></button>`;
}

export function buildStudio(user, tabs, openTab, changeLayout) {
  setTheme(user);
  const nav = primary.map((destination) => {
    const [key, label, glyph] = tabs.find(([tab]) => tab === destination) || ['market','Маркет','market'];
    return `<button class="studio-tab" type="button" data-tab="${key}">${icon(glyph, 20)}<span>${label}</span></button>`;
  }).join('');
  const frame = el(`<div class="studio recode">
    <a class="recode-skip" href="#recode-content">К содержимому</a>
    <div class="recode-chrome">
      <button class="studio-brand" type="button" data-go="feed" aria-label="СпокУм, лента">${logoMark(32)}<span>СпокУм</span></button>
      <nav class="studio-nav" data-nav aria-label="Разделы СпокУма">
        ${nav}
        <button class="studio-tab" type="button" data-studio-action="more">${icon('more', 20)}<span>Ещё</span></button>
      </nav>
      <button type="button" class="studio-identity" data-go="profile"></button>
    </div>
    <div class="recode-workspace">
      <header class="recode-toolbar">
        <div class="recode-trail" data-location></div>
        <div class="studio-tools">
          <button type="button" data-studio-action="search" aria-label="Поиск">${icon('search', 20)}</button>
          <button type="button" data-studio-action="notifications" data-bell aria-label="Уведомления">${icon('bell', 20)}</button>
          <button type="button" data-studio-action="shop" aria-label="Купить себе подарок" title="Купить себе подарок">${icon('gift', 20)}</button>
          <button type="button" data-studio-action="appearance" aria-label="Оформление">${icon('sun', 20)}</button>
        </div>
      </header>
      <div class="studio-grid">
        <main class="shell studio-main" id="recode-content" tabindex="-1" data-view></main>
        <aside class="studio-side" aria-label="Быстрый доступ">
          <div class="recode-personal">
            <h2>Под рукой</h2>
            ${actionButton('bookmarks', 'Закладки')}
            ${actionButton('shop', 'Купить себе подарок')}
            ${actionButton('gifts', 'Мои подарки')}
            <button type="button" class="studio-balance recode-action" data-studio-action="wallet"><span>Кошелёк</span><strong></strong></button>
          </div>
          <div class="recode-quiet">
            ${actionButton('quiet', 'Тихий час')}
            <p>На час приглушает уведомления в веб-версии и отключает автозапуск видео.</p>
          </div>
        </aside>
      </div>
    </div>
  </div>`);
  const actions = collectionActions(user, openTab, changeLayout);
  const timeout = setInterval(() => {
    if (!frame.isConnected) { clearInterval(timeout); return; }
    syncQuiet(frame, user);
  }, 1000);
  actions.quiet = () => {
    const enabled = isStudioQuiet();
    saveSetting(user, 'quietUntil', enabled ? '0' : String(Date.now() + 60 * 60 * 1000));
    syncQuiet(frame, user);
    if (!enabled) {
      frame.querySelectorAll('video[autoplay]').forEach((video) => {
        video.autoplay = false;
        video.pause();
      });
    }
    toast(enabled ? 'Тихий час выключен' : 'Тихий час включён');
  };
  actions.more = () => {
    const body = el(`<div class="recode-menu">
      ${actionButton('videos', 'Видео')}
      ${actionButton('shop', 'Купить себе подарок')}
            ${actionButton('gifts', 'Мои подарки')}
      ${actionButton('wallet', 'Кошелёк')}
      ${actionButton('bookmarks', 'Закладки')}
      ${actionButton('journal', 'Дневник настроения')}
      ${actionButton('quiet', isStudioQuiet() ? 'Выключить тихий час' : 'Включить тихий час')}
      ${actionButton('settings', 'Настройки')}
    </div>`);
    const sheet = openSheet('Ещё', body);
    body.querySelectorAll('[data-studio-action]').forEach((button) => {
      button.onclick = () => {
        sheet.close();
        run(button.dataset.studioAction);
      };
    });
  };
  async function run(action) {
    try { await actions[action](); }
    catch { toast('Не удалось открыть раздел.', 'err'); }
  }
  updateStudioAccount(frame, user);
  syncQuiet(frame, user);
  frame.querySelectorAll('[data-tab], [data-go]').forEach((button) => {
    button.onclick = () => openTab(button.dataset.tab || button.dataset.go);
  });
  frame.querySelectorAll('[data-studio-action]').forEach((button) => {
    button.onclick = () => run(button.dataset.studioAction);
  });
  return frame;
}
