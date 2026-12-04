import { api, state, setUser } from '../store.js';
import { el, esc } from '../util.js';
import { openSheet, confirmSheet, toast } from '../ui.js';

const types = new Set(['pepe','watch','monkey','tea','lantern','peach','cloud','moon','mushroom','tulip','bear','cassette','boat']);
const media = new URL('../../assets/studio-gifts/', import.meta.url);
const colors = [
  ['Оригинал','none'], ['Мятный лёд','hue-rotate(95deg) saturate(.8) brightness(1.05)'],
  ['Розовый закат','hue-rotate(295deg) saturate(.84)'], ['Лаванда','hue-rotate(215deg) saturate(.8) brightness(1.07)'],
  ['Серебро','grayscale(1) brightness(1.1)'], ['Коралл','hue-rotate(326deg) saturate(1.27)'],
  ['Лагуна','hue-rotate(147deg) saturate(1.2)'], ['Кобальт','hue-rotate(185deg) saturate(1.35) brightness(.9)'],
  ['Лайм','hue-rotate(44deg) saturate(1.28)'], ['Черника','hue-rotate(231deg) saturate(1.35) brightness(.84)'],
  ['Вишня','hue-rotate(308deg) saturate(1.5) brightness(.84)'], ['Абрикос','sepia(.32) hue-rotate(345deg) brightness(1.12)'],
  ['Медь','sepia(.66) hue-rotate(344deg) saturate(1.5) brightness(.83)'], ['Мёд','sepia(.48) saturate(1.38) brightness(1.12)'],
  ['Иней','grayscale(.62) hue-rotate(162deg) brightness(1.28)'], ['Нефрит','hue-rotate(90deg) saturate(1.62) brightness(.82)'],
  ['Дымка','grayscale(.78) brightness(.82) contrast(1.12)'], ['Жемчуг','grayscale(.92) brightness(1.30) contrast(.83)'],
  ['Орхидея','hue-rotate(270deg) saturate(1.58)'], ['Летнее небо','hue-rotate(174deg) saturate(.72) brightness(1.18)'],
  ['Песок','sepia(1) saturate(.65) brightness(1.03)']
];
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let upgradedAt = null;

export function studioArt(gift, size) {
  const name = String(gift.typeId || gift.id || '').replace(/^studio_/, '');
  if (!types.has(name) || !String(gift.typeId || gift.id).startsWith('studio_')) return '';
  const src = new URL(name + '.webp', media).href;
  const clip = new URL(name + '-play.webp', media).href;
  const [, filter] = colors[gift.skin] || colors[0];
  return `<img class="studio-gift-image" src="${src}" data-still="${src}" data-clip="${clip}" data-length="${name === 'monkey' ? 1800 : 1500}" style="filter:${filter}" alt="" width="${size}" height="${size}" draggable="false">`;
}

function play(image) {
  if (!image || motion.matches) return;
  const previous = activePlays.get(image);
  previous?.();
  let active = true;
  let timeout;
  let url;
  let load;
  const reset = () => {
    active = false;
    clearTimeout(timeout);
    if (load) image.removeEventListener('load', load);
    if (url) URL.revokeObjectURL(url);
    image.src = image.dataset.still;
    if (activePlays.get(image) === reset) activePlays.delete(image);
  };
  activePlays.set(image, reset);
  fetch(image.dataset.clip).then((response) => {
    if (!response.ok) throw new Error('clip');
    return response.blob();
  }).then((blob) => {
    if (!active) return;
    if (!image.isConnected) { reset(); return; }
    url = URL.createObjectURL(blob);
    load = () => { clearTimeout(timeout); timeout = setTimeout(reset, Number(image.dataset.length) + 60); };
    image.addEventListener('load', load, {once:true});
    timeout = setTimeout(reset, 5000);
    image.src = url;
  }).catch(() => { if (active) reset(); });
}
const activePlays = new WeakMap();

export function wireStudioGift(button) {
  if (!button?.querySelector('[data-clip]')) return;
  button.onpointerenter = (event) => {
    if (event.pointerType === 'mouse') play(button.querySelector('[data-clip]'));
  };
}

async function refreshUser() {
  const { user } = await api.me();
  if (user && state.user?.id === user.id) setUser(user);
}

export async function openStudioShop(done) {
  const body = el('<div class="col"><p role="status">Загружаем подарки…</p></div>');
  const sheet = openSheet('Купить себе подарок', body);
  try {
    const kinds = await api.studioCatalog();
    body.replaceChildren(el(`<p class="strong">Баланс: ${Number(state.user?.coins || 0).toLocaleString('ru-RU')} монет</p>`));
    const grid = el('<div class="gift-grid studio-new-shop"></div>');
    body.append(grid);
    let buying = false;
    for (const gift of kinds) {
      const remaining = gift.limited_count ? Math.max(0, gift.limited_count - gift.limited_sold) : null;
      const button = el(`<button class="gift-card" type="button" ${remaining === 0 ? 'disabled' : ''}>
        ${studioArt(gift, 92)}<strong>${esc(gift.title)}</strong><span>${Number(gift.price)} монет</span>
        ${remaining === null ? '' : `<small>${remaining ? `Осталось ${remaining} из ${Number(gift.limited_count)}` : 'Тираж закончился'}</small>`}
      </button>`);
      wireStudioGift(button);
      button.onclick = async () => {
        if (buying) return;
        buying = true;
        try {
          play(button.querySelector('img'));
          const ok = await confirmSheet({ title: 'Купить подарок?', text: `${gift.title}. Спишется ${gift.price} монет.`, confirm: 'Купить' });
          if (!ok) return;
          await api.studioBuyGift(gift.id);
          await refreshUser().catch(() => {});
          sheet.close();
          toast('Подарок в вашем альбоме');
          done?.();
        } catch (error) { toast(error.message, 'err'); }
        finally { buying = false; }
      };
      grid.append(button);
    }
  } catch (error) { body.textContent = error.message || 'Не удалось загрузить подарки'; }
  return sheet;
}

export function mountGiftUpgrade(container, gift, onChange) {
  const image = container.querySelector('[data-clip]');
  if (image) play(image);
  if (!image || typeof api.studioUpgrade !== 'function') return;
  const button = el('<button class="btn btn-primary" type="button" disabled>Улучшить</button>');
  const status = el('<p class="muted" role="status">Проверяем доступность улучшения…</p>');
  const reel = el('<div class="studio-upgrade-window" aria-hidden="true" hidden></div>');
  const close = container.querySelector('[data-gift-close]');
  close.before(button, status, reel);
  let rolling = false;
  function paint() {
    const ms = (Date.parse(upgradedAt) || 0) - Date.now();
    button.disabled = rolling || ms > 0;
    status.textContent = rolling ? 'Выбираем расцветку…' : ms > 0
      ? 'Следующее улучшение ' + new Date(upgradedAt).toLocaleString('ru-RU')
      : 'Расцветка: ' + (colors[gift.skin]?.[0] || colors[0][0]);
  }
  api.studioUpgrade().then(({next_at}) => { upgradedAt = next_at; paint(); }).catch(() => {
    status.textContent = 'Не удалось проверить улучшение. Откройте подарок снова.';
  });
  const timer = setInterval(() => {
    if (!container.isConnected) { clearInterval(timer); return; }
    if (!rolling && button.disabled && upgradedAt) paint();
  }, 1000);

  button.onclick = async () => {
    if (rolling || (Date.parse(upgradedAt) || 0) > Date.now()) return;
    rolling = true;
    paint();
    try {
      const { skin, next_at } = await api.studioUpgrade(gift.id);
      upgradedAt = next_at;
      gift.skin = skin;
      image.style.filter = colors[skin]?.[1] || 'none';
      onChange?.(skin);
      if (!container.isConnected) return;
      const track = el('<div class="studio-upgrade-track"></div>');
      const stop = 24;
      for (let index = 0; index < 28; index++) {
        const color = index === stop ? skin : 1 + index % (colors.length - 1);
        track.append(el(`<span>${studioArt({...gift, skin:color}, 64)}<small>${colors[color][0]}</small></span>`));
      }
      reel.replaceChildren(track);
      reel.hidden = false;
      const target = track.children[stop];
      const transform = `translateX(${(reel.clientWidth-target.offsetWidth)/2-target.offsetLeft}px)`;
      if (!motion.matches) {
        const roll = track.animate([{transform:'translateX(0)'},{transform}], {duration:2550,easing:'cubic-bezier(.12,.72,.16,1)',fill:'forwards'});
        await roll.finished.catch(() => {});
        roll.cancel();
      }
      track.style.transform = transform;
      target.classList.add('landed');
      play(image);
    } catch (error) {
      status.textContent = error.message || 'Не удалось улучшить подарок';
      const cooldown = /кулдаун/i.test(error.message || '');
      if (cooldown) upgradedAt = await api.studioUpgrade().then((data) => data.next_at).catch(() => null);
    } finally {
      rolling = false;
      if (upgradedAt) paint();
      else button.disabled = false;
    }
  };
}
