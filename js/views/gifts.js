import { api, state, setUser } from '../store.js';
import { el, esc, fullDate, timeAgo } from '../util.js';
import { icon } from '../icons.js';
import { openSheet, toast, emptyState, confirmSheet, avatar } from '../ui.js';
import { studioArt, wireStudioGift, mountGiftUpgrade, openStudioShop } from './studio-gifts.js?v=market6';

const RARITY = {
  common: 'обычный',
  rare: 'редкий',
  epic: 'особый',
  legend: 'легендарный'
};

export function giftArt(gift, size = 44) {
  const art = studioArt(gift, size);
  if (art) return art;
  return `<span class="gift-art gift-${esc(gift.rarity || 'common')}" style="--h:${Number(gift.hue) || 220};width:${size}px;height:${size}px">${icon(gift.art || 'spark', Math.round(size * 0.5))}</span>`;
}

export function giftShelf(gifts) {
  const all = gifts || [];
  if (!all.length) return '';
  const pinned = all.filter((row) => row.pinned);
  const shown = (pinned.length ? pinned : all).slice(0, 6);
  const rest = all.length - shown.length;
  return `<div class="gift-shelf">${shown
    .map((gift) => `<span class="gift-slot" title="${esc(gift.title)}${gift.from ? ' от ' + esc(gift.from.displayName) : ''}">${giftArt(gift, 38)}</span>`)
    .join('')}${rest > 0 ? `<span class="gift-more">+${rest}</span>` : ''}</div>`;
}

function giftDetails(gift, closeLabel) {
  const sender = gift.from?.displayName || (gift.from?.username && '@' + gift.from.username) || 'Не указан';
  const date = gift.createdAt ? fullDate(gift.createdAt) : 'Не указана';
  return el(`<div class="col studio-gift-detail">
    <figure class="card col center studio-gift-figure" style="margin:0;align-items:center">
      ${giftArt(gift, 108)}
      <figcaption>${gift.serial ? `№ ${esc(gift.serial)} из ${esc(gift.edition)}` : `№ ${esc(gift.id)}`}</figcaption>
    </figure>
    <dl class="studio-gift-facts">
      <div><dt>От</dt><dd>${esc(sender)}</dd></div>
      <div><dt>Когда</dt><dd>${esc(date)}</dd></div>
      <div><dt>Подарок</dt><dd>${esc(gift.title)}</dd></div>
      ${gift.note ? `<div><dt>Подпись</dt><dd>${esc(gift.note)}</dd></div>` : ''}
    </dl>
    <button class="btn" type="button" data-gift-close>${closeLabel}</button>
  </div>`);
}

export function renderGiftShelf(host, gifts, ownerId, editable) {
  if (!gifts?.length) {
    host.replaceChildren();
    return;
  }
  const pinned = gifts.filter((gift) => gift.pinned);
  const shown = (pinned.length ? pinned : gifts).slice(0, 6);
  const shelf = el('<div class="gift-shelf studio-gift-shelf" role="group" aria-label="Подарки"></div>');
  for (const gift of shown) {
    const button = el(`<button class="gift-slot" type="button" aria-label="${esc(gift.title)}">${giftArt(gift, 42)}</button>`);
    wireStudioGift(button);
    button.onclick = () => {
      const details = giftDetails(gift, 'Закрыть');
      const done = details.querySelector('[data-gift-close]');
      const sheet = openSheet('Подарок', details, { onClose: () => button.focus() });
      if (editable) mountGiftUpgrade(details, gift, (skin) => { button.innerHTML = giftArt({...gift, skin}, 42); wireStudioGift(button); });
      done.onclick = () => sheet.close();
      done.focus();
    };
    shelf.appendChild(button);
  }
  const remaining = gifts.length - shown.length;
  if (remaining > 0) {
    const more = el(`<button class="btn btn-sm" type="button" aria-label="Все подарки">+${remaining}</button>`);
    more.onclick = () => openMyGifts(ownerId, editable);
    shelf.appendChild(more);
  }
  host.replaceChildren(shelf);
}

async function refreshCoins() {
  try {
    const { user } = await api.me();
    if (user) setUser(user);
  } catch {}
}

function askNote(kind) {
  return new Promise((resolve) => {
    let settled = false;
    const inner = el(`<div class="col" style="gap:12px;align-items:center">
      ${giftArt(kind, 62)}
      <p class="small" style="margin:0;text-align:center">Дарим «${esc(kind.title)}» за ${kind.price}</p>
      <input class="input" data-note maxlength="200" placeholder="Подпись, если хотите" style="width:100%">
      <button class="btn btn-primary" data-ok style="width:100%">${icon('gift', 17)} Подарить</button>
    </div>`);
    const sheet = openSheet('Подтверждение', inner, {
      onClose: () => {
        document.body.style.overflow = 'hidden';
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }
    });
    inner.querySelector('[data-ok]').onclick = () => {
      if (settled) return;
      settled = true;
      const value = inner.querySelector('[data-note]').value.trim();
      sheet.close();
      document.body.style.overflow = 'hidden';
      resolve(value);
    };
  });
}

export async function openGiftShop(target, done) {
  if (!target && document.documentElement.hasAttribute('data-studio')) return openStudioShop(done);
  const body = el('<div class="col" style="gap:10px"><div class="card" style="height:120px;opacity:.3"></div></div>');
  const forMe = !target;
  const sheet = openSheet(forMe ? 'Подарок себе' : `Подарок для ${target.displayName}`, body);

  let types = [];
  try {
    const result = await api.giftTypes();
    types = result.types || [];
  } catch (error) {
    body.innerHTML = emptyState('warn', 'Не загрузилось', error.message);
    return sheet;
  }

  const purse = state.user?.coins || 0;
  body.innerHTML = `
    <div class="row between card" style="padding:12px 14px">
      <span class="small muted">У вас монет</span>
      <span class="row" style="gap:6px;color:var(--accent)">${icon('coin', 17)}<span class="strong">${purse}</span></span>
    </div>
    <div class="gift-grid" data-grid></div>
    <p class="tiny muted" style="margin:0;line-height:1.5">${forMe
      ? 'Купленное себе сразу ложится на витрину профиля. Монеты зарабатываются в играх, передумаете, можно продать обратно за 70% цены.'
      : 'Монеты зарабатываются в играх. Подарок можно оставить на витрине профиля или продать обратно за 70% цены.'}</p>`;

  const grid = body.querySelector('[data-grid]');
  const month = new Date().getMonth();
  const season = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][month];
  const isHalloween = month === 9;
  const SEASON_BADGE = {
    halloween: '<span class="gift-season" style="background:#e8a030;color:#1a0a00">halloween</span>',
    winter:    '<span class="gift-season" style="background:#4fc3f7;color:#06203a">зима</span>',
    autumn:    '<span class="gift-season" style="background:#d97742;color:#1a0a00">осень</span>',
    spring:    '<span class="gift-season" style="background:#9ccc65;color:#0a1a00">весна</span>',
    summer:    '<span class="gift-season" style="background:#ffb74d;color:#1a0a00">лето</span>'
  };
  types
    .filter((kind) => kind.season !== 'studio' && kind.price > 0 && (!kind.season || kind.season === season || (isHalloween && kind.season === 'halloween') || kind.isLimited))
    .forEach((kind) => {
    const card = el(`<button class="gift-card ${purse < kind.price ? 'poor' : ''}">
      ${kind.season ? (SEASON_BADGE[kind.season] || '<span class="gift-season">сезон</span>') : ''}
      ${kind.isLimited ? '<span class="gift-season" style="background:#c93030;color:#fff">LIMITED</span>' : ''}
      ${giftArt(kind, 52)}
      <span class="strong tiny" style="margin-top:7px">${esc(kind.title)}</span>
      <span class="tiny muted">${esc(RARITY[kind.rarity] || '')}</span>
      <span class="row" style="gap:4px;margin-top:5px;color:var(--accent)">${icon('coin', 13)}<span class="tiny strong">${kind.price}</span></span>
    </button>`);
    card.onclick = async () => {
      if (!(kind.price > 0)) return toast('Такой подарок не продаётся', 'err');
      const have = state.user?.coins || 0;
      if (have < kind.price) return toast(`Не хватает ${kind.price - have} монет`, 'err');

      if (forMe) {
        const me = state.user?.id;
        if (!me) return toast('Нужен вход', 'err');
        const sure = await confirmSheet({
          title: `Купить «${kind.title}»`,
          text: `Спишется ${kind.price} монет, подарок появится на вашей витрине`,
          confirm: 'Купить'
        });
        if (!sure) return;
        try {
          await api.buyGift(kind.id, me, '');
          await refreshCoins();
          sheet.close();
          toast('Подарок у вас на витрине', 'ok');
          done?.();
        } catch (error) {
          toast(error.message, 'err');
        }
        return;
      }

      const note = await askNote(kind);
      if (note === null) return;
      try {
        await api.buyGift(kind.id, target.id, note);
        await refreshCoins();
        sheet.close();
        toast('Подарок отправлен');
        done?.();
      } catch (error) {
        toast(error.message, 'err');
      }
    };
    grid.appendChild(card);
  });
  return sheet;
}

export async function openMyGifts(userId, editable) {
  const body = el('<div class="col" style="gap:10px"><div class="card" style="height:120px;opacity:.3"></div></div>');
  const sheet = openSheet(editable ? 'Мои подарки' : 'Подарки', body);
  const studio = document.documentElement.hasAttribute('data-studio');

  const draw = async () => {
    let gifts = [];
    try {
      const result = await api.gifts(userId);
      gifts = result.gifts || [];
    } catch (error) {
      body.innerHTML = emptyState('warn', 'Не загрузилось', error.message);
      return;
    }
    if (!gifts.length) {
      body.innerHTML = emptyState('gift', 'Подарков нет', editable ? 'Их дарят другие люди за монетки' : 'Ему пока ничего не дарили');
      return;
    }
    const album = el(studio ? `<div class="col recode-album">
      <label for="recode-gift-search">Поиск по подаркам</label>
      <input class="input" type="search" id="recode-gift-search" placeholder="Название или номер">
      <div data-list class="recode-album-grid"></div>
      <p class="muted" data-empty-album hidden>Подарки не найдены.</p>
    </div>` : '<div class="col"><div class="col" data-list style="gap:8px"></div></div>');
    body.replaceChildren(album);
    const list = album.querySelector('[data-list]');
    const search = album.querySelector('input');
    if (search) search.oninput = () => {
      const query = search.value.trim().toLowerCase().replace(/^№\s*/, '');
      for (const gift of list.children) gift.hidden = !gift.dataset.giftSearch.includes(query);
      album.querySelector('[data-empty-album]').hidden = [...list.children].some((gift) => !gift.hidden);
    };
    gifts.forEach((gift) => {
      const card = el(`<div class="card" style="padding:${studio ? 4 : 12}px">
        ${studio ? `<button type="button" class="list-item row studio-gift-open" style="width:100%;text-align:left;gap:12px" data-open-gift>
          ${giftArt(gift, 42)}
          <span class="col grow" style="gap:3px;min-width:0">
            <strong class="small">${esc(gift.title)}</strong>
            <small class="tiny muted">№ ${esc(gift.id)}${gift.pinned ? ' · На витрине' : ''}</small>
          </span>
        </button>` : `<div class="row" style="gap:11px">
          ${giftArt(gift, 46)}
          <div class="grow" style="min-width:0">
            <div class="row" style="gap:6px"><span class="strong small truncate">${esc(gift.title)}</span>${gift.pinned ? '<span class="pill good">на витрине</span>' : ''}</div>
            <div class="tiny muted">${gift.from ? 'от ' + esc(gift.from.displayName) : 'от неизвестного'} · ${esc(timeAgo(gift.createdAt))}</div>
            ${gift.note ? `<div class="tiny" style="margin-top:4px">«${esc(gift.note)}»</div>` : ''}
          </div>
        </div>`}
        ${editable ? `<div class="row studio-gift-actions" style="gap:8px;flex-wrap:wrap;${studio ? 'display:none' : 'margin-top:10px'}" data-gift-actions>
          <button class="btn btn-sm grow" data-pin>${icon(gift.pinned ? 'close' : 'star', 15)} ${gift.pinned ? 'Убрать' : 'На витрину'}</button>
          <button class="btn btn-sm grow" data-sell>${icon('coin', 15)} Продать за ${Math.max(1, Math.floor((gift.price * 70) / 100))}</button>
        </div>` : ''}
      </div>`);
      if (studio) card.dataset.giftSearch = `${gift.title} ${gift.id}`.toLowerCase();
      const open = card.querySelector('[data-open-gift]');
      wireStudioGift(open);
      if (open) open.onclick = () => {
        const details = giftDetails(gift, 'К списку подарков');
        const back = details.querySelector('[data-gift-close]');
        const actions = card.querySelector('[data-gift-actions]');
        if (actions) {
          actions.style.display = '';
          back.before(actions);
        }
        body.replaceChildren(details);
        if (editable) mountGiftUpgrade(details, gift, (skin) => {
          const photo = open.querySelector('[data-clip]');
          if (photo) photo.replaceWith(el(giftArt({...gift, skin}, 42)));
          wireStudioGift(open);
        });
        back.onclick = () => {
          if (actions) {
            actions.style.display = 'none';
            card.append(actions);
          }
          body.replaceChildren(album);
          open.focus();
        };
        back.focus();
      };
      card.querySelector('[data-pin]')?.addEventListener('click', async () => {
        try {
          await api.pinGift(gift.id, !gift.pinned);
          draw();
        } catch (error) {
          toast(error.message, 'err');
        }
      });
      card.querySelector('[data-sell]')?.addEventListener('click', async () => {
        const ok = await confirmSheet({
          title: 'Продать подарок',
          text: `Вернётся ${Math.max(1, Math.floor((gift.price * 70) / 100))} монет. Подарок исчезнет, отменить нельзя.`,
          confirm: 'Продать',
          danger: true
        });
        if (!ok) return;
        try {
          const result = await api.sellGift(gift.id);
          await refreshCoins();
          toast(`Получено ${result.paid} монет`);
          draw();
        } catch (error) {
          toast(error.message, 'err');
        }
      });
      list.appendChild(card);
    });
  };

  await draw();
  return sheet;
}

export async function openWallet() {
  const body = el('<div class="col" style="gap:10px"><div class="card" style="height:100px;opacity:.3"></div></div>');
  const sheet = openSheet('Кошелёк', body);
  let rows = [];
  try {
    const result = await api.coinLog();
    rows = result.rows || [];
  } catch (error) {
    body.innerHTML = emptyState('warn', 'Не загрузилось', error.message);
    return sheet;
  }
  body.innerHTML = `
    <div class="card" style="padding:18px;text-align:center">
      <div class="row" style="justify-content:center;gap:8px;color:var(--accent)">${icon('coin', 26)}<span class="strong" style="font-size:26px">${state.user?.coins || 0}</span></div>
      <div class="tiny muted" style="margin-top:4px">монет на счету</div>
    </div>
    <p class="tiny muted" style="margin:0;line-height:1.5">Монеты падают за игры: чем выше счёт, тем больше. В сутки можно заработать не больше трёхсот.</p>
    <div class="col" data-list style="gap:6px"></div>`;
  const list = body.querySelector('[data-list]');
  if (!rows.length) {
    list.innerHTML = '<p class="tiny muted" style="text-align:center;padding:10px 0">Пока пусто. Сыграйте во что-нибудь.</p>';
    return sheet;
  }
  rows.forEach((row) => {
    list.appendChild(el(`<div class="row between card" style="padding:10px 13px">
      <span class="small truncate">${esc(row.reason || 'Начисление')}</span>
      <span class="strong small" style="color:${row.amount > 0 ? 'var(--accent)' : '#c98b8b'};flex:none">${row.amount > 0 ? '+' : ''}${row.amount}</span>
    </div>`));
  });
  return sheet;
}
