import { icon, logoMark } from './icons.js';
import { avatar, openSheet, toast } from './ui.js';
import { el, esc } from './util.js';

const THEMES = [
  ['paper', 'Фарфор', '#f1f5f5', '#245b52'],
  ['night', 'Полночь', '#171b22', '#b9c9ff'],
  ['pine', 'Хвоя', '#15251f', '#bfe3a1'],
  ['clay', 'Терракота', '#f5e6db', '#8d3c28'],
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

export function buildStudio(user, tabs, openTab, changeLayout) {
  setTheme(user);
  const nav = tabs.map(([key, label, glyph]) => `<button class="studio-tab" type="button" data-tab="${key}">
    ${icon(glyph, 19)}<span>${label}</span>
  </button>`).join('');
  const frame = el(`<div class="studio">
    <header class="studio-header">
      <div class="studio-header-inner">
        <button class="studio-brand" type="button" data-go="feed" aria-label="СпокУм, лента">${logoMark(28)}<span>СпокУм</span></button>
        <nav class="studio-nav" data-nav aria-label="Разделы СпокУма">${nav}</nav>
        <div class="studio-tools">
          <button type="button" data-studio-action="search" aria-label="Поиск">${icon('search', 20)}</button>
          <button type="button" data-studio-action="notifications" data-bell aria-label="Уведомления">${icon('bell', 20)}</button>
          <button type="button" data-studio-action="appearance" aria-label="Оформление">${icon('sun', 20)}</button>
        </div>
      </div>
    </header>
    <div class="studio-grid">
      <main class="shell studio-main" data-view></main>
      <aside class="studio-side" aria-label="Быстрый доступ">
        <div class="studio-account">
          <button type="button" class="studio-identity" data-go="profile"></button>
          <button type="button" class="studio-balance" data-studio-action="wallet"><span>Монеты</span><strong></strong></button>
        </div>
        <div class="studio-shortcuts">
          <button type="button" data-studio-action="gifts">${icon('gift', 19)} Мои подарки</button>
        </div>
      </aside>
    </div>
  </div>`);
  updateStudioAccount(frame, user);
  const actions = {
    search: async () => (await import('./views/search.js?v=20261123')).openSearch(),
    notifications: async () => (await import('./views/notifications.js?v=20261123')).openNotifications(),
    gifts: async () => (await import('./views/gifts.js?v=20261123')).openMyGifts(user.id, true),
    wallet: async () => (await import('./views/gifts.js?v=20261123')).openWallet(),
    appearance: () => openStudioAppearance(user, changeLayout, true)
  };
  frame.querySelectorAll('[data-tab], [data-go]').forEach((button) => {
    button.onclick = () => openTab(button.dataset.tab || button.dataset.go);
  });
  frame.querySelectorAll('[data-studio-action]').forEach((button) => {
    button.onclick = async () => {
      try { await actions[button.dataset.studioAction](); }
      catch { toast('Не удалось открыть. Попробуйте ещё раз.', 'err'); }
    };
  });
  return frame;
}
