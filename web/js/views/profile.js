import { api, state, setUser, MOODS, moodStyle, isPremium, rankName, isBeta } from '../store.js';
import { el, esc, plural, fullDate } from '../util.js';
import { icon } from '../icons.js';
import { avatar, badges, toast, openSheet, pickImage, emptyState, confirmSheet, hasStory, bannerStyle, bannerPins } from '../ui.js';
import { openStories, publishStory } from './stories.js';
import { auraColor, openAuraPicker } from './aura.js';
import { mountStarfield, openStarfield } from './starfield.js';

export function formatBio(text) {
  if (!text) return '';
  let out = esc(text);
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(/\n/g, '<br>');
  return out;
}

function socialUrl(platform, value) {
  if (!value) return null;
  const v = String(value).trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  const handle = v.replace(/^@/, '');
  if (platform === 'telegram') {
    if (/^\+?\d[\d\s-]+$/.test(handle)) return `https://t.me/${handle.replace(/[^\d]/g, '')}`;
    return `https://t.me/${handle}`;
  }
  if (platform === 'tiktok') return `https://www.tiktok.com/@${handle}`;
  if (platform === 'vk') return `https://vk.com/${handle}`;
  return v;
}

const PREMIUM_BANNER_PRESETS = [
  { label: 'Хвойный', hue: 148 }, { label: 'Лазурный', hue: 198 },
  { label: 'Аметист', hue: 268 }, { label: 'Закат', hue: 326 },
  { label: 'Медовый', hue: 42 }, { label: 'Ледяной', hue: 215 }
];

const SOCIAL_META = {
  telegram: { label: 'Telegram', glyph: 'send' },
  tiktok:   { label: 'TikTok',   glyph: 'play' },
  vk:       { label: 'VK',       glyph: 'users' }
};

function socialLinksRow(user) {
  const links = user?.socialLinks || {};
  const items = Object.entries(SOCIAL_META)
    .map(([key, meta]) => {
      const value = links[key];
      const url = socialUrl(key, value);
      if (!url) return '';
      return `<a href="${esc(url)}" target="_blank" rel="noopener" class="btn btn-sm" style="padding:6px 10px;display:inline-flex;align-items:center;gap:6px" title="${esc(meta.label)}">${icon(meta.glyph, 15)} ${esc(meta.label)}</a>`;
    })
    .filter(Boolean)
    .join('');
  return items ? `<div class="row" style="justify-content:center;gap:6px;margin-top:10px;flex-wrap:wrap">${items}</div>` : '';
}

function moodCanvas(user, data) {
  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = 640 * scale;
  canvas.height = 800 * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  const hue = Number(user.hue) || 200;
  const sky = ctx.createLinearGradient(0, 0, 640, 800);
  sky.addColorStop(0, `hsl(${hue} 38% 16%)`);
  sky.addColorStop(1, `hsl(${(hue + 40) % 360} 34% 9%)`);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 640, 800);

  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `hsla(${(hue + i * 9) % 360}, 60%, 70%, .07)`;
    ctx.beginPath();
    ctx.arc(40 + ((i * 97) % 560), 90 + ((i * 173) % 640), 30 + ((i * 37) % 90), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(255,255,255,.92)';
  ctx.font = '700 40px Inter, system-ui, sans-serif';
  ctx.fillText('Моя неделя', 54, 120);

  ctx.font = '500 21px Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,.6)';
  ctx.fillText('@' + (user.username || ''), 54, 158);

  const rows = [
    ['Настроение', (MOODS[user.mood] || MOODS.calm).label],
    ['Записей', String(data.posts ?? 0)],
    ['Лайков собрано', String(data.likes ?? 0)],
    ['Ответов написано', String(data.answers ?? 0)],
    ['Полоса дней', String(data.streak ?? 0)]
  ];
  rows.forEach(([label, value], index) => {
    const y = 250 + index * 84;
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    ctx.beginPath();
    ctx.roundRect(54, y - 40, 532, 64, 18);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.font = '500 20px Inter, system-ui, sans-serif';
    ctx.fillText(label, 78, y);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px Inter, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(value, 562, y);
    ctx.textAlign = 'left';
  });

  if (user.dayWord) {
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.font = 'italic 500 22px Inter, system-ui, sans-serif';
    ctx.fillText('«' + String(user.dayWord).slice(0, 40) + '»', 54, 700);
  }

  ctx.fillStyle = 'rgba(255,255,255,.5)';
  ctx.font = '600 20px Inter, system-ui, sans-serif';
  ctx.fillText('СпокУм', 54, 752);
  return canvas;
}

async function openMoodCard(user) {
  const body = el('<div class="col"><div class="card" style="height:220px;opacity:.35"></div></div>');
  const sheet = openSheet('Открытка настроения', body);
  let data = {};
  try {
    data = api.monthRecap ? await api.monthRecap() : {};
  } catch {}
  const canvas = moodCanvas(user, data);
  const url = canvas.toDataURL('image/png');
  body.innerHTML = `<div class="col">
    <div class="post-image"><img src="${url}" alt="Открытка"></div>
    <button class="btn btn-primary" data-share>${icon('share', 17)} Поделиться</button>
    <button class="btn" data-save>${icon('download', 17)} Сохранить картинку</button>
    <p class="tiny muted" style="margin:0;line-height:1.5">Открытку можно отправить в чат или сохранить и выложить куда угодно.</p>
  </div>`;
  body.querySelector('[data-share]').onclick = async () => {
    try {
      const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
      const file = new File([blob], 'spokum.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Моя неделя в СпокУме' });
        return;
      }
    } catch {}
    toast('Телефон не умеет делиться картинкой, сохраните её');
  };
  body.querySelector('[data-save]').onclick = () => {
    const link = document.createElement('a');
    link.href = url;
    link.download = 'spokum-nedelya.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast('Открытка сохранена');
  };
  void sheet;
}

async function openAppeals() {
  if (!api.myAppeals) return toast('Споры появятся, когда база будет обновлена', 'err');
  const body = el('<div class="col"><div class="card" style="height:120px;opacity:.35"></div></div>');
  const sheet = openSheet('Мои споры', body);
  let rows = [];
  let punishments = [];
  try {
    const answer = await api.myAppeals();
    rows = answer.appeals || [];
    const mine = api.myPunishments ? await api.myPunishments() : { punishments: [] };
    punishments = (mine.punishments || []).filter((row) => !row.reverted);
  } catch (error) {
    body.innerHTML = emptyState('warn', 'Не загрузилось', error.message);
    return;
  }
  const known = new Set(rows.map((row) => row.punishment));
  const KINDS = { mute: 'Мут', ban: 'Блокировка', warn: 'Предупреждение', comment_removed: 'Снятый комментарий' };
  const STATUS = { open: 'на рассмотрении', accepted: 'наказание снято', kept: 'решение оставлено' };

  body.innerHTML = `<div class="col">
    <p class="small" style="margin:0;line-height:1.55">Если наказание кажется несправедливым, напишите об этом. Спор посмотрит админ, а не тот, кто наказал.</p>
    ${punishments.filter((row) => !known.has(row.id)).length
      ? `<div class="tiny muted">Можно оспорить</div>${punishments
          .filter((row) => !known.has(row.id))
          .map((row) => `<button class="list-item" data-new="${row.id}">${icon('warn', 17)}
            <span class="grow" style="text-align:left"><span class="small strong">${esc(KINDS[row.kind] || row.kind)}</span>
            <span class="tiny muted"> ${esc(row.reason || 'без причины')}</span></span>${icon('forward', 15)}</button>`)
          .join('')}`
      : ''}
    ${rows.length
      ? `<div class="divider"></div><div class="tiny muted">Отправленные</div>${rows
          .map((row) => `<div class="card" style="padding:12px">
            <div class="row between"><span class="small strong">${esc(KINDS[row.kind] || row.kind)}</span>
            <span class="pill ${row.status === 'accepted' ? 'good' : row.status === 'kept' ? 'bad' : 'warn'}">${esc(STATUS[row.status] || row.status)}</span></div>
            <div class="tiny muted" style="margin-top:6px;line-height:1.5">${esc(row.body)}</div>
            ${row.answer ? `<div class="small" style="margin-top:8px;line-height:1.5">Ответ: ${esc(row.answer)}</div>` : ''}
          </div>`)
          .join('')}`
      : '<div class="tiny muted">Споров пока нет</div>'}
  </div>`;

  body.querySelectorAll('[data-new]').forEach((button) => {
    button.onclick = async () => {
      const { promptSheet } = await import('../ui.js?v=20261123');
      const text = await promptSheet({
        title: 'Спор о наказании',
        label: 'Расскажите, что произошло на самом деле',
        placeholder: 'Хотя бы пара предложений',
        multiline: true,
        confirm: 'Отправить'
      });
      if (!text) return;
      try {
        await api.appealSend(Number(button.dataset.new), text);
        sheet.close();
        toast('Спор отправлен, ответ придёт уведомлением');
      } catch (error) {
        toast(error.message, 'err');
      }
    };
  });
}

async function openInvite() {
  if (!api.inviteMine) return toast('Приглашения появятся, когда база будет обновлена', 'err');
  const body = el('<div class="col"><div class="card" style="height:120px;opacity:.35"></div></div>');
  const sheet = openSheet('Позвать друга', body);
  let info;
  try {
    info = await api.inviteMine();
  } catch (error) {
    body.innerHTML = emptyState('warn', 'Не загрузилось', error.message);
    return;
  }
  const link = `https://spokum.github.io/spokum/?invite=${info.code}`;
  body.innerHTML = `<div class="col">
    <p class="small" style="margin:0;line-height:1.55">Отдайте код другу. Он вводит его в первую неделю после регистрации и получает сто пятьдесят монет, вам приходит двести пятьдесят.</p>
    <div class="card code-card">
      <div class="code-row"><span class="code-value">${esc(info.code)}</span></div>
      <div class="row" style="gap:8px;margin-top:10px">
        <button class="btn btn-sm grow" data-copy>${icon('share', 15)} Скопировать код</button>
        <button class="btn btn-sm grow" data-link>${icon('forward', 15)} Ссылка</button>
      </div>
    </div>
    <div class="row between"><span class="small muted">Пришло по коду</span><span class="strong">${info.used}</span></div>
    ${info.taken ? '' : `<div class="divider"></div>
      <div class="tiny muted">Если вас позвали, введите чужой код</div>
      <div class="row" style="gap:8px">
        <input class="input grow" data-code placeholder="Код друга">
        <button class="btn btn-primary" data-use>${icon('check', 16)}</button>
      </div>`}
  </div>`;
  body.querySelector('[data-copy]').onclick = () => {
    navigator.clipboard?.writeText(info.code);
    toast('Код скопирован');
  };
  body.querySelector('[data-link]').onclick = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'СпокУм', text: `Заходи в СпокУм, мой код ${info.code}`, url: link });
        return;
      }
    } catch {}
    navigator.clipboard?.writeText(link);
    toast('Ссылка скопирована');
  };
  body.querySelector('[data-use]')?.addEventListener('click', async () => {
    const code = body.querySelector('[data-code]').value.trim();
    if (!code) return toast('Впишите код', 'err');
    try {
      await api.inviteUse(code);
      const { user } = await api.me();
      if (user) setUser(user);
      sheet.close();
      toast('Готово, вам сто пятьдесят монет');
    } catch (error) {
      toast(error.message, 'err');
    }
  });
}

async function openTwins() {
  if (!api.moodTwins) return toast('Появится, когда база будет обновлена', 'err');
  const body = el('<div class="col"><div class="card" style="height:120px;opacity:.35"></div></div>');
  const sheet = openSheet('Похожие по настроению', body);
  let info;
  try {
    info = await api.moodTwins();
  } catch (error) {
    body.innerHTML = emptyState('warn', 'Не загрузилось', error.message);
    return;
  }
  const mood = MOODS[info.mood] || MOODS.calm;
  if (!info.people.length) {
    body.innerHTML = emptyState('users', 'Пока никого', 'Напишите пару записей, и мы найдём похожих людей');
    return;
  }
  body.innerHTML = `<div class="col">
    <p class="small" style="margin:0;line-height:1.55">Ваше настроение за две недели: <span class="strong" style="color:${mood.ink}">${esc(mood.label.toLowerCase())}</span>. Эти люди писали о том же.</p>
    <div class="col" data-list style="gap:6px"></div>
  </div>`;
  const list = body.querySelector('[data-list]');
  info.people.forEach((who) => {
    const row = el(`<button class="list-item">${avatar(who, 40)}
      <span class="grow" style="text-align:left;min-width:0">
        <span class="small strong truncate">${esc(who.displayName)}</span>
        <span class="tiny muted"> @${esc(who.username)} · записей ${who.posts}</span>
      </span>${icon('forward', 15)}</button>`);
    row.onclick = () => {
      sheet.close();
      openProfile(who.username);
    };
    list.appendChild(row);
  });
}

const SHELF_KINDS = [
  ['music', 'Музыка', 'volume'],
  ['book', 'Книга', 'feed'],
  ['film', 'Фильм', 'video'],
  ['place', 'Место', 'compass']
];

export function drawShelf(host, user, mine, done) {
  const slot = host.querySelector('[data-likes]');
  if (!slot) return;
  const rows = Array.isArray(user.shelf) ? user.shelf : [];
  if (!rows.length && !mine) {
    slot.innerHTML = '';
    return;
  }
  slot.innerHTML = `<div class="shelf-box">
    <div class="row between" style="margin-bottom:8px">
      <span class="tiny muted">Любимое</span>
      ${mine ? `<button class="btn btn-sm btn-ghost" data-shelf-edit>${icon('edit', 14)} Изменить</button>` : ''}
    </div>
    ${rows.length
      ? `<div class="chips">${rows
          .map((row) => {
            const kind = SHELF_KINDS.find((item) => item[0] === row.kind) || SHELF_KINDS[0];
            return `<span class="chip">${icon(kind[2], 13)} ${esc(String(row.title || '').slice(0, 40))}</span>`;
          })
          .join('')}</div>`
      : '<div class="tiny muted">Пока пусто. Расскажите, что любите слушать, читать и смотреть</div>'}
  </div>`;
  slot.querySelector('[data-shelf-edit]')?.addEventListener('click', () => openShelfEditor(user, done));
}

function openShelfEditor(user, done) {
  let rows = Array.isArray(user.shelf) ? [...user.shelf] : [];
  const body = el(`<div class="col">
    <p class="small" style="margin:0;line-height:1.55">Любимая музыка, книги, фильмы и места. До двенадцати штук, видно всем, кто зайдёт в профиль.</p>
    <div class="chips" data-kinds></div>
    <div class="row" style="gap:8px">
      <input class="input grow" data-title placeholder="Название">
      <button class="btn btn-primary" data-add>${icon('plus', 16)}</button>
    </div>
    <div class="col" data-rows style="gap:6px"></div>
    <button class="btn btn-primary" data-save>${icon('check', 17)} Сохранить</button>
  </div>`);
  const sheet = openSheet('Любимое', body);
  let kind = 'music';

  const drawKinds = () => {
    body.querySelector('[data-kinds]').innerHTML = SHELF_KINDS.map(
      ([key, label, glyph]) => `<button class="chip" data-kind="${key}" aria-pressed="${kind === key}">${icon(glyph, 13)} ${label}</button>`
    ).join('');
    body.querySelectorAll('[data-kind]').forEach((button) => {
      button.onclick = () => {
        kind = button.dataset.kind;
        drawKinds();
      };
    });
  };

  const drawRows = () => {
    const list = body.querySelector('[data-rows]');
    list.innerHTML = rows.length
      ? rows
          .map((row, index) => {
            const meta = SHELF_KINDS.find((item) => item[0] === row.kind) || SHELF_KINDS[0];
            return `<div class="row between list-item" style="padding:8px 10px">
              <span class="row" style="gap:8px;min-width:0"><span class="muted">${icon(meta[2], 15)}</span><span class="small truncate">${esc(row.title)}</span></span>
              <button class="btn btn-icon btn-ghost" data-kill="${index}">${icon('close', 15)}</button>
            </div>`;
          })
          .join('')
      : '<div class="tiny muted">Список пуст</div>';
    list.querySelectorAll('[data-kill]').forEach((button) => {
      button.onclick = () => {
        rows.splice(Number(button.dataset.kill), 1);
        drawRows();
      };
    });
  };

  body.querySelector('[data-add]').onclick = () => {
    const input = body.querySelector('[data-title]');
    const title = input.value.trim().slice(0, 40);
    if (!title) return;
    if (rows.length >= 12) return toast('Больше двенадцати не поместится', 'err');
    rows.push({ kind, title });
    input.value = '';
    drawRows();
  };
  body.querySelector('[data-save]').onclick = async () => {
    try {
      await api.setShelf(rows);
      setUser({ ...state.user, shelf: rows });
      sheet.close();
      toast('Сохранено');
      done?.();
    } catch (error) {
      toast(error.message, 'err');
    }
  };
  drawKinds();
  drawRows();
}

const MONTHS = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];

async function openRecap(period = 'month') {
  const body = el('<div class="col"><div class="card" style="height:150px;opacity:.35"></div></div>');
  const sheet = openSheet(period === 'month' ? 'Итоги месяца' : 'Итоги лета', body);
  let data;
  try {
    data = period === 'month' && api.monthRecap ? await api.monthRecap() : await api.summerRecap();
  } catch (error) {
    body.innerHTML = emptyState('warn', 'Не загрузилось', error.message);
    return;
  }
  const rows = [
    ['feed', 'Записей за лето', data.posts || 0],
    ['heart', 'Лайков собрано', data.likes || 0],
    ['comment', 'Ответов написано', data.answers || 0],
    ['users', 'Подписок', data.friends || 0],
    ['gift', 'Подарков на полке', data.gifts || 0],
    ['flame', 'Лучшая полоса дней', data.streak || 0],
    ['coin', 'Монет в кошельке', data.coins || 0]
  ];
  const monthName = MONTHS[(Number(data.month) || new Date().getMonth() + 1) - 1];
  body.innerHTML = `<div class="col">
    <div class="row" style="gap:8px">
      <button class="btn btn-sm grow ${period === 'month' ? 'btn-primary' : ''}" data-period="month">Месяц</button>
      <button class="btn btn-sm grow ${period === 'summer' ? 'btn-primary' : ''}" data-period="summer">Лето</button>
    </div>
    <div class="card recap-head">
      <div class="event-rose">${icon('chart', 26)}</div>
      <div class="grow"><div class="strong">${period === 'month' ? esc(monthName) + ' 2026' : 'Лето 2026'}</div>
      <div class="tiny muted" style="margin-top:3px">${period === 'month'
        ? 'Что накопилось с первого числа'
        : 'Что накопилось за три летних месяца'}</div></div>
    </div>
    <div class="card">
      ${rows.map(([glyph, label, value]) => `<div class="row between" style="padding:7px 0">
        <span class="row" style="gap:9px"><span class="muted">${icon(glyph, 17)}</span><span class="small">${esc(label)}</span></span>
        <span class="strong">${value}</span></div>`).join('')}
    </div>
    <p class="tiny muted" style="margin:0;line-height:1.5">${period === 'month' ? 'Месяц закончится, и счёт начнётся заново.' : 'Итоги лета считаются с первого июня.'}</p>
  </div>`;
  body.querySelectorAll('[data-period]').forEach((button) => {
    button.onclick = () => {
      sheet.close();
      openRecap(button.dataset.period);
    };
  });
}

function dayWordChip(user) {
  if (!user?.shareWord || !user.dayWord) return '';
  const fresh = Date.now() - (user.dayWordAt || 0) < 36 * 3600 * 1000;
  if (!fresh) return '';
  return `<div style="display:flex;justify-content:center;margin-top:8px"><span class="day-word">${icon('spark', 13)} ${esc(user.dayWord)}</span></div>`;
}

function profileIdentifiers(user) {
  const aliases = (user.aliases || []).map((name) => '@' + name);
  const numbers = (user.collectionNumbers || []).map(formatCollectionNumber);
  const group = (label, main, extra) => `<div class="studio-profile-id">
    <strong dir="ltr">${esc(main)}</strong>
    ${extra.length ? `<span class="studio-profile-also">Также ${extra.map((item) => `<bdi>${esc(item)}</bdi>`).join(', ')}</span>` : ''}
    <span class="studio-profile-label">${label}</span>
  </div>`;
  return `<div class="studio-profile-ids">
    ${group('Имя пользователя', '@' + user.username, aliases)}
    ${numbers.length ? group('Номер', numbers[0], numbers.slice(1)) : ''}
  </div>`;
}

function formatCollectionNumber(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length === 11 ? `+${digits.slice(0, 3)} ${digits.slice(3, 7)} ${digits.slice(7)}` : String(value || '');
}

function openCollectionNumbers(done) {
  const prefixes = ['+666', '+777', '+888', '+555', '+999'];
  const body = el(`<div class="col" style="gap:12px">
    <div class="tiny muted">Каждый номер стоит 5000 монет и навсегда закрепляется за аккаунтом. По номеру можно найти профиль.</div>
    <div class="card" style="padding:12px">
      <div class="tiny muted">Баланс</div>
      <div class="strong" data-number-balance>${Number(state.user?.coins || 0)} монет</div>
    </div>
    <div class="col" style="gap:8px">
      <label class="tiny muted">Формат номера</label>
      <select class="input" data-number-prefix>${prefixes.map((prefix) => `<option value="${prefix}">${prefix}</option>`).join('')}</select>
      <div class="row" style="gap:8px">
        <input class="input grow" data-number-a inputmode="numeric" maxlength="4" placeholder="1234" aria-label="Первые четыре цифры">
        <input class="input grow" data-number-b inputmode="numeric" maxlength="4" placeholder="5678" aria-label="Последние четыре цифры">
      </div>
      <div class="tiny muted" data-number-preview>+666 1234 5678</div>
      <button class="btn btn-primary" data-number-buy disabled>Купить за 5000 монет</button>
    </div>
    <div>
      <div class="strong small" style="margin-bottom:6px">Мои номера</div>
      <div class="col" data-number-owned><div class="tiny muted">Загрузка…</div></div>
    </div>
  </div>`);
  const sheet = openSheet('Коллекционные номера', body, {});
  const prefixInput = body.querySelector('[data-number-prefix]');
  const first = body.querySelector('[data-number-a]');
  const second = body.querySelector('[data-number-b]');
  const preview = body.querySelector('[data-number-preview]');
  const buy = body.querySelector('[data-number-buy]');
  const drawPreview = () => {
    first.value = first.value.replace(/\D/g, '').slice(0, 4);
    second.value = second.value.replace(/\D/g, '').slice(0, 4);
    preview.textContent = `${prefixInput.value} ${first.value.padEnd(4, '·')} ${second.value.padEnd(4, '·')}`;
    buy.disabled = first.value.length !== 4 || second.value.length !== 4;
  };
  prefixInput.onchange = drawPreview;
  first.oninput = drawPreview;
  second.oninput = drawPreview;
  const drawOwned = async () => {
    const slot = body.querySelector('[data-number-owned]');
    try {
      const { numbers = [] } = await api.myCollectionNumbers();
      slot.innerHTML = numbers.length
        ? numbers.map((number) => `<div class="list-item" style="padding:8px 0"><span class="strong small">${esc(formatCollectionNumber(number))}</span></div>`).join('')
        : '<div class="tiny muted">Пока номеров нет</div>';
    } catch (error) {
      slot.innerHTML = `<div class="tiny muted">${esc(error.message || 'Не удалось загрузить номера')}</div>`;
    }
  };
  drawOwned();
  buy.onclick = async () => {
    if (buy.disabled) return;
    buy.disabled = true;
    try {
      const result = await api.buyCollectionNumber(prefixInput.value, first.value + second.value);
      const refreshed = await api.me();
      if (refreshed) setUser(refreshed);
      body.querySelector('[data-number-balance]').textContent = `${Number(state.user?.coins || result.coins || 0)} монет`;
      first.value = '';
      second.value = '';
      drawPreview();
      await drawOwned();
      toast('Номер закреплён за аккаунтом');
      done?.();
    } catch (error) {
      toast(error.message || 'Не удалось купить номер');
      buy.disabled = false;
    }
  };
  drawPreview();
}

export async function render(root) {
  const user = state.user;
  const studio = root.dataset.page === 'profile';
  root.innerHTML = `
    <div class="topbar">
      <div><h1>Профиль</h1><p class="sub">Твоё пространство</p></div>
      <div class="spacer"></div>
${user?.username ? `<button class="btn btn-icon" data-share-profile title="Поделиться профилем">${icon('share', 18)}</button>` : ''}
      <button class="btn btn-icon" data-edit title="Редактировать">${icon('edit', 18)}</button>
    </div>
    ${user?.username  ? `<div data-quote-host></div>` : ''}
    <div data-body></div>`;

  const body = root.querySelector('[data-body]');
  if (user?.username && !studio) {
    const renderLocalQuoteWidget = () => {
      import('./daily-quote.js?v=20261123').then(({ dailyQuoteWidgetHtml, bindDailyQuoteWidget }) => {
        const host = root.querySelector('[data-quote-host]');
        if (!host || host.innerHTML.trim()) return;
        host.innerHTML = dailyQuoteWidgetHtml();
        bindDailyQuoteWidget(root);
      }).catch(() => {});
    };
    if (api.todayQuote) {
      api.todayQuote().then((q) => {
        if (!q?.text) { renderLocalQuoteWidget(); return; }
        const host = root.querySelector('[data-quote-host]');
        if (host) host.innerHTML = `
          <button class="card appear" data-dq-open style="margin:0 12px 12px;padding:14px;width:auto;text-align:left;cursor:pointer;background:linear-gradient(135deg,var(--bg-2),var(--bg-3));border:1px solid var(--line)">
            <div class="row" style="gap:8px;align-items:flex-start">
              <span style="color:var(--accent);opacity:.7">${icon('spark', 16)}</span>
              <div class="grow" style="min-width:0">
                <div class="strong small" style="margin-bottom:4px">Цитата дня</div>
                <div class="small" style="line-height:1.5;font-style:italic">${esc(q.text)}</div>
                ${q.author ? `<div class="tiny muted" style="margin-top:4px">- ${esc(q.author)}</div>` : ''}
              </div>
              <span style="color:var(--muted)">${icon('forward', 14)}</span>
            </div>
          </button>`;
        const btn = root.querySelector('[data-dq-open]');
        if (btn) btn.onclick = async () => {
          const { openDailyQuote } = await import('./daily-quote.js?v=20261123');
          openDailyQuote();
        };
      }).catch(() => renderLocalQuoteWidget());
    } else {
      renderLocalQuoteWidget();
    }
  }
  if (!user) {
    body.innerHTML = emptyState('profile', 'Вы не вошли', 'Войдите, чтобы вести свой дневник настроения');
    return;
  }

  const { user: fresh, posts } = await api.getUser(user.username);
  setUser({ ...state.user, ...fresh });
  const days = Math.max(1, Math.round((Date.now() - fresh.createdAt) / 86400000));
  const mood = MOODS[fresh.mood] || MOODS.calm;
  const auraCol = auraColor();

  body.innerHTML = `
    <div class="card profile-card appear">
      <div class="banner" style="${bannerStyle(fresh)}">
        <div class="banner-inner">${bannerPins(fresh)}</div>
        <button class="banner-edit" data-banner>${icon('image', 14)} Баннер</button>
      </div>
      <div class="profile-body" style="text-align:center">
      ${root.dataset.page === 'profile' ? '<div class="studio-profile-identity">' : ''}
      <div style="display:flex;justify-content:center;position:relative">
        ${auraCol ? `<div aria-hidden="true" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:200px;height:200px;border-radius:50%;background:radial-gradient(circle,${auraCol}66 0%,${auraCol}00 70%);pointer-events:none"></div>` : ''}
        <div style="position:relative;z-index:1">${avatar(fresh, 88)}</div>
      </div>
      <div class="row" style="justify-content:center;gap:6px;margin-top:14px">
        <span class="strong" style="font-size:20px">${esc(fresh.displayName)}</span>${badges(fresh)}
      </div>
      ${document.documentElement.hasAttribute('data-studio') ? profileIdentifiers(fresh) : `<div class="small muted" style="margin-top:2px">@${esc(fresh.username)}</div>
      ${Array.isArray(fresh.aliases) && fresh.aliases.length ? `<div class="tiny muted" style="margin-top:3px">Также: ${fresh.aliases.map((name) => `@${esc(name)}`).join(', ')}</div>` : ''}
      ${Array.isArray(fresh.collectionNumbers) && fresh.collectionNumbers.length ? `<div class="tiny muted" style="margin-top:3px">Номер: ${fresh.collectionNumbers.map(formatCollectionNumber).map(esc).join(' · ')}</div>` : ''}`}
      <div data-pinned-achv style="display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin-top:8px;min-height:0"></div>
      <div class="tiny muted" data-status-line style="margin-top:4px;line-height:1.4;min-height:0"></div>
      ${fresh.bio ? `<p class="small" style="margin:12px 0 0;line-height:1.5">${formatBio(fresh.bio)}</p>` : ''}
      ${socialLinksRow(fresh)}
      <div style="display:flex;justify-content:center;margin-top:12px">
        <span class="mood-tag" style="${moodStyle(fresh.mood)}"><i class="mood-dot"></i>${esc(mood.label)}</span>
      </div>
      ${root.dataset.page === 'profile' ? '</div>' : ''}
      <div class="stat-grid" style="margin-top:16px">
        <div class="stat"><div class="v">${fresh.posts}</div><div class="k">постов</div></div>
        <div class="stat"><div class="v">${fresh.likes}</div><div class="k">лайков собрано</div></div>
        <div class="stat"><div class="v">${days}</div><div class="k">${plural(days, 'день', 'дня', 'дней').split(' ')[1]} в СпокУм</div></div>
      </div>
      <div class="row" style="margin-top:14px;gap:8px">
        <button class="btn grow" data-edit-2>${icon('edit', 17)} Редактировать</button>
        <button class="btn grow" data-mood>${icon('wave', 17)} Настроение</button>
      </div>
      <div class="row" style="margin-top:8px;gap:8px">
        <button class="btn grow" data-safe>${icon('leaf', 17)} Тихие комнаты</button>
        <button class="btn grow" data-journal>${icon('edit', 17)} Дневник</button>
      </div>
      <div class="row" style="margin-top:8px;gap:8px">
        <button class="btn grow" data-moodcal>${icon('chart', 17)} Календарь настроения</button>
      </div>
      <div class="row" style="margin-top:8px;gap:8px">
        <button class="btn grow" data-collection-numbers>${icon('spark', 17)} Коллекционные номера</button>
      </div>
      <div class="row" style="margin-top:8px;gap:8px">
        <button class="btn grow" data-status>${icon('edit', 17)} Сменить статус</button>
        <button class="btn grow" data-challenges>${icon('star', 17)} Задания <span class="pill" data-challenges-count style="margin-left:4px">—</span></button>
      </div>
      <div class="row" style="margin-top:8px;gap:8px">
        <button class="btn grow" data-visitors>${icon('users', 17)} Гости профиля <span class="pill" data-visitors-count style="margin-left:4px">0</span></button>
      </div>
      <div data-my-shelf></div>
      ${studio ? '<div class="row recode-profile-gifts"><button class="btn" type="button" data-profile-gifts>Подарки</button><button class="btn btn-primary" type="button" data-profile-buy>Купить себе подарок</button></div>' : ''}
      <div data-likes></div>
      ${isPremium(fresh) ? `<div class="row" style="margin-top:8px;gap:8px">
        <button class="btn grow" data-story>${icon('play', 17)} Добавить историю</button>
        ${hasStory(fresh) ? `<button class="btn grow" data-my-story>${icon('eye', 17)} Моя история</button>` : ''}
      </div>
      <button class="btn" data-pins-edit style="width:100%;margin-top:8px">${icon('spark', 17)} Разместить пины</button>
      <div class="row" style="margin-top:8px;gap:8px">
        <button class="btn grow" data-starfield>${icon('star', 17)} Звёздное небо</button>
        <button class="btn grow" data-aura>${icon('spark', 17)} Цвет ауры</button>
      </div>
      <button class="btn" data-pro-stats style="width:100%;margin-top:8px">${icon('chart', 17)} Расширенная статистика</button>` : ''}
      </div>
    </div>
    <div data-music-host></div>

    ${studio ? `<div class="recode-profile-tabs" role="group" aria-label="Разделы профиля">
      <button class="btn" data-profile-tab="posts" type="button" aria-pressed="true">Записи</button>
      <button class="btn" data-profile-tab="tools" type="button" aria-pressed="false">Инструменты</button>
    </div><section class="studio-profile-directory" data-profile-tools aria-label="Инструменты профиля" hidden>` : ''}
    <div class="col studio-profile-links" style="margin-top:12px;gap:6px">
      ${fresh.isAdmin ? `<button class="card list-item" data-admin>${icon('chart', 20)}<div class="grow"><div class="strong small">Админ-панель</div><div class="tiny muted">Пользователи, аналитика, наказания</div></div>${icon('forward', 16)}</button>` : ''}
      ${fresh.isModerator ? `<button class="card list-item" data-mod>${icon('shield', 20)}<div class="grow"><div class="strong small">Панель модератора</div><div class="tiny muted">Ваше звание: ${esc(rankName(fresh))}</div></div>${icon('forward', 16)}</button>` : ''}
      <button class="card list-item" data-letters>${icon('mail', 20)}<div class="grow"><div class="strong small">Письмо незнакомцу</div><div class="tiny muted">Отпустить письмо или прочитать чужое</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-capsule>${icon('hourglass', 20)}<div class="grow"><div class="strong small">Капсула (через сервер)</div><div class="tiny muted">Письмо себе будущему с уведомлением</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-time-capsule>${icon('lock', 20)}<div class="grow"><div class="strong small">Капсула времени</div><div class="tiny muted">Локально: текст + картинка, до 5 лет</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-future-letter>${icon('mail', 20)}<div class="grow"><div class="strong small">Письмо в будущее</div><div class="tiny muted">Запечатать на 30 дней, 90 дней или год</div></div>${icon('forward', 16)}</button>
      ${fresh.username  ? `<button class="card list-item" data-gratitude>${icon('heart', 20)}<div class="grow"><div class="strong small">Стена благодарности</div><div class="tiny muted">За что вы благодарны сегодня</div></div>${icon('forward', 16)}</button>` : ''}
      ${fresh.username  ? `<button class="card list-item" data-quests>${icon('star', 20)}<div class="grow"><div class="strong small">Задания дня</div><div class="tiny muted">3 задания + челлендж дня за монеты</div></div>${icon('forward', 16)}</button>` : ''}
      ${fresh.username  ? `<button class="card list-item" data-daily>${icon('gift', 20)}<div class="grow"><div class="strong small">Ежедневные награды</div><div class="tiny muted">7 дней подряд — монеты и премиум</div></div>${icon('forward', 16)}</button>` : ''}
      ${fresh.username  ? `<button class="card list-item" data-tournaments>${icon('trophy', 20)}<div class="grow"><div class="strong small">Турниры</div><div class="tiny muted">Еженедельные соревнования с призами</div></div>${icon('forward', 16)}</button>` : ''}
      ${fresh.username  ? `<button class="card list-item" data-confessions>${icon('eye', 20)}<div class="grow"><div class="strong small">Анонимные признания</div><div class="tiny muted">Лента анонимных откровений</div></div>${icon('forward', 16)}</button>` : ''}
      ${fresh.username  ? `<button class="card list-item" data-wishlist>${icon('gift', 20)}<div class="grow"><div class="strong small">Мой вишлист</div><div class="tiny muted">Что вы хотите получить</div></div>${icon('forward', 16)}</button>` : ''}
      ${fresh.username  ? `<button class="card list-item" data-viewers>${icon('users', 20)}<div class="grow"><div class="strong small">Кто смотрел профиль</div><div class="tiny muted">Последние посетители</div></div>${icon('forward', 16)}</button>` : ''}
      ${state.user?.username  ? `<button class="card list-item" data-friends>${icon('users', 20)}<div class="grow"><div class="strong small">Друзья</div><div class="tiny muted">Ваши друзья и заявки</div></div>${icon('forward', 16)}</button>` : ''}
      ${state.user?.username  ? `<button class="card list-item" data-groups>${icon('feed', 20)}<div class="grow"><div class="strong small">Группы</div><div class="tiny muted">Сообщества по интересам</div></div>${icon('forward', 16)}</button>` : ''}
      ${state.user?.username  ? `<button class="card list-item" data-wheel>${icon('star', 20)}<div class="grow"><div class="strong small">Колесо фортуны</div><div class="tiny muted">Бесплатный приз каждый день</div></div>${icon('forward', 16)}</button>` : ''}
      ${state.user?.username  ? `<button class="card list-item" data-leaderboard>${icon('trophy', 20)}<div class="grow"><div class="strong small">Топ по уровням</div><div class="tiny muted">50 самых активных</div></div>${icon('forward', 16)}</button>` : ''}
      ${state.user?.username  ? `<button class="card list-item" data-events>${icon('spark', 20)}<div class="grow"><div class="strong small">Сезонные ивенты</div><div class="tiny muted">Временные задания с наградами</div></div>${icon('forward', 16)}</button>` : ''}
      ${state.user?.username  ? `<button class="card list-item" data-pixel>${icon('feed', 20)}<div class="grow"><div class="strong small">Пиксель-батл</div><div class="tiny muted">Общий холст: рисуй и захватывай</div></div>${icon('forward', 16)}</button>` : ''}
      ${state.user?.username  ? `<button class="card list-item" data-widgets>${icon('chart', 20)}<div class="grow"><div class="strong small">Дашборд</div><div class="tiny muted">Уровень, стрик, цитата, колесо - всё в одном</div></div>${icon('forward', 16)}</button>` : ''}
      <button class="card list-item" data-gifts>${icon('gift', 20)}<div class="grow"><div class="strong small">Мои подарки</div><div class="tiny muted">Витрина, продажа</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-shop>${icon('star', 20)}<div class="grow"><div class="strong small">Купить себе подарок</div><div class="tiny muted">Сразу ляжет на вашу витрину</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-wallet>${icon('coin', 20)}<div class="grow"><div class="strong small">Кошелёк</div><div class="tiny muted">Монет: ${fresh.coins || 0}</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-recap>${icon('chart', 20)}<div class="grow"><div class="strong small">Итоги</div><div class="tiny muted">Что вы прожили за месяц и за лето</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-card>${icon('image', 20)}<div class="grow"><div class="strong small">Открытка настроения</div><div class="tiny muted">Карточка недели, которой можно поделиться</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-cards>${icon('mail', 20)}<div class="grow"><div class="strong small">Открытки</div><div class="tiny muted">Тихие слова для поста, чата или себя</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-bookmarks>${icon('book', 20)}<div class="grow"><div class="strong small">Закладки</div><div class="tiny muted">Сохранённые записи по категориям</div></div><span class="pill" data-bookmark-count style="margin-right:6px">—</span>${icon('forward', 16)}</button>
      <button class="card list-item" data-appeals>${icon('shield', 20)}<div class="grow"><div class="strong small">Мои споры</div><div class="tiny muted">Если наказание кажется несправедливым</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-feedback>${icon('mail', 20)}<div class="grow"><div class="strong small">Идеи и баги</div><div class="tiny muted">Подскажите, как сделать СпокУм лучше</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-invite>${icon('add_user', 20)}<div class="grow"><div class="strong small">Позвать друга</div><div class="tiny muted">Ваш код, монеты вам и другу</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-twins>${icon('users', 20)}<div class="grow"><div class="strong small">Похожие по настроению</div><div class="tiny muted">Люди, у которых недели похожи на вашу</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-badges>${icon('trophy', 20)}<div class="grow"><div class="strong small">Достижения</div><div class="tiny muted">Не за популярность, а за заботу</div></div><span class="pill" data-achv-count style="margin-right:6px">—</span>${icon('forward', 16)}</button>
      <button class="card list-item" data-breathe>${icon('wave', 20)}<div class="grow"><div class="strong small">Дыхание</div><div class="tiny muted">Вдох на четыре, выдох на шесть</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-noise>${icon('volume', 20)}<div class="grow"><div class="strong small">Звуки для сна</div><div class="tiny muted">Дождь, волны, лес, ночь</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-sounds>${icon('wave', 20)}<div class="grow"><div class="strong small">Звуки для спокойствия</div><div class="tiny muted">Шесть атмосфер с таймером сна</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-compliments>${icon('spark', 20)}<div class="grow"><div class="strong small">Комплименты</div><div class="tiny muted">Мягкие слова, когда они нужны</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-gratitude-journal>${icon('heart', 20)}<div class="grow"><div class="strong small">Благодарность</div><div class="tiny muted">Три вещи, за что вы благодарны сегодня</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-moodmap>${icon('compass', 20)}<div class="grow"><div class="strong small">Настроения по странам</div><div class="tiny muted">Где какое настроение сейчас чаще</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-mood-map>${icon('chart', 20)}<div class="grow"><div class="strong small">Карта настроений</div><div class="tiny muted">Все пользователи на одном полотне</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-network-mood>${icon('chart', 20)}<div class="grow"><div class="strong small">Настроение сети</div><div class="tiny muted">Круговая диаграмма, топ-3, тренд за неделю</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-daily-quote>${icon('spark', 20)}<div class="grow"><div class="strong small">Цитата дня</div><div class="tiny muted">50 цитат о спокойствии и жизни, избранное</div></div>${icon('forward', 16)}</button>
      <div class="divider" style="margin:8px 0"></div>
      <button class="card list-item" data-mood-chats>${icon('chats', 20)}<div class="grow"><div class="strong small">Чаты по настроению</div><div class="tiny muted">10 комнат под ваше состояние</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-voice-rooms>${icon('phone', 20)}<div class="grow"><div class="strong small">Голосовые комнаты</div><div class="tiny muted">Создайте свою комнату или зайдите в чужую</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-pnotes>${icon('edit', 20)}<div class="grow"><div class="strong small">Заметки</div><div class="tiny muted">Приватные записи только для вас</div></div><span class="pill" data-pnotes-count style="margin-right:6px">0</span>${icon('forward', 16)}</button>
      <button class="card list-item" data-gallery>${icon('image', 20)}<div class="grow"><div class="strong small">Галерея</div><div class="tiny muted">Все ваши фото и видео из записей</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-profile-music>${icon('volume', 20)}<div class="grow"><div class="strong small">Музыка профиля</div><div class="tiny muted">Свой трек по ссылке — бесплатно</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-radio>${icon('volume', 20)}<div class="grow"><div class="strong small">СпокУм Радио</div><div class="tiny muted">Общий плейлист треков</div></div>${icon('forward', 16)}</button>
      <div class="divider" style="margin:8px 0"></div>
      <button class="card list-item" data-notes>${icon('bell', 20)}<div class="grow"><div class="strong small">Уведомления</div><div class="tiny muted" data-bell-count>Всё прочитано</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-names>${icon('key', 20)}<div class="grow"><div class="strong small">Мои юзернеймы</div><div class="tiny muted">Несколько имён на один аккаунт</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-contacts>${icon('users', 20)}<div class="grow"><div class="strong small">Контакты</div><div class="tiny muted">Кого ты добавил</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-accounts>${icon('users', 20)}<div class="grow"><div class="strong small">Мои аккаунты</div><div class="tiny muted">Переключиться или добавить ещё</div></div>${icon('forward', 16)}</button>
      <button class="card list-item" data-logout style="color:#c98b8b">${icon('logout', 20)}<div class="grow" style="text-align:left"><div class="strong small">Выйти</div></div></button>
    </div>

    ${studio ? '</section><section data-profile-post-tab aria-label="Мои записи">' : ''}
    <div class="row between studio-profile-post-head" style="margin:22px 2px 10px"><div class="strong small">Мои записи</div><div class="tiny muted">${plural(posts.length, 'запись', 'записи', 'записей')}</div></div>
    <div class="chips" data-kinds style="margin-bottom:10px"></div>
    <div class="col" data-posts></div>
    ${studio ? '</section>' : ''}`;

  if (studio) {
    for (const button of body.querySelectorAll('[data-profile-tab]')) {
      button.onclick = () => {
        const reading = button.dataset.profileTab === 'posts';
        body.querySelector('[data-profile-tools]').hidden = reading;
        body.querySelector('[data-profile-post-tab]').hidden = !reading;
        for (const option of body.querySelectorAll('[data-profile-tab]')) option.setAttribute('aria-pressed', String(option === button));
      };
    }
  }
  const list = body.querySelector('[data-posts]');
  const { postCard } = await import('./feed.js?v=20261126');
  mediaTabs(body.querySelector('[data-kinds]'), list, posts, postCard, () => render(root));

  mountStarfield(body);
  body.querySelector('[data-starfield]')?.addEventListener('click', () => openStarfield(() => render(root)));
  body.querySelector('[data-aura]')?.addEventListener('click', () => openAuraPicker(() => render(root)));
  body.querySelector('[data-pro-stats]')?.addEventListener('click', async () => {
    const { openProStats } = await import('./stats-pro.js?v=20261123');
    openProStats();
  });

  body.querySelector('[data-recap]')?.addEventListener('click', () => openRecap('month'));
  drawShelf(body, fresh, true, () => render(root));
  body.querySelector('[data-card]')?.addEventListener('click', () => openMoodCard(fresh));
  body.querySelector('[data-appeals]')?.addEventListener('click', () => openAppeals());
  body.querySelector('[data-feedback]')?.addEventListener('click', async () => {
    const { openFeedback } = await import('./feedback.js?v=20261123');
    openFeedback();
  });
  body.querySelector('[data-invite]')?.addEventListener('click', () => openInvite());
  body.querySelector('[data-twins]')?.addEventListener('click', () => openTwins());

  body.querySelector('[data-mood-chats]')?.addEventListener('click', async () => {
    const { openMoodChats } = await import('./mood-chats.js?v=20261123');
    openMoodChats();
  });
  body.querySelector('[data-voice-rooms]')?.addEventListener('click', async () => {
    const { openVoiceRooms } = await import('./voice-rooms.js?v=20261123');
    openVoiceRooms();
  });
  body.querySelector('[data-pnotes]')?.addEventListener('click', async () => {
    const { openNotes } = await import('./notes.js?v=20261123');
    openNotes();
    setTimeout(() => {
      import('./notes.js?v=20261123').then(({ getNotesCount }) => {
        const node = body.querySelector('[data-pnotes-count]');
        if (node) node.textContent = String(getNotesCount());
      }).catch(() => {});
    }, 600);
  });
  body.querySelector('[data-gallery]')?.addEventListener('click', async () => {
    const { openGallery } = await import('./gallery.js?v=20261123');
    openGallery(fresh.username);
  });
  body.querySelector('[data-profile-music]')?.addEventListener('click', async () => {
    const { openMusicPicker } = await import('./profile-music.js?v=20261123');
    openMusicPicker(() => paintMusicWidget());
  });

  import('./notes.js?v=20261123').then(({ getNotesCount }) => {
    const node = body.querySelector('[data-pnotes-count]');
    if (node) node.textContent = String(getNotesCount());
  }).catch(() => {});

  const musicHost = body.querySelector('[data-music-host]');
  const paintMusicWidget = () => {
    if (!musicHost) return;
    import('./profile-music.js?v=20261123').then(({ profileMusicWidget, bindMusicWidget }) => {
      musicHost.innerHTML = profileMusicWidget({ isMine: true });
      bindMusicWidget(musicHost, () => {
        import('./profile-music.js?v=20261123').then(({ openMusicPicker }) => {
          openMusicPicker(() => paintMusicWidget());
        });
      });
    }).catch(() => {});
  };
  paintMusicWidget();

  const edit = () => openEditor(() => render(root));
  root.querySelector('[data-edit]').onclick = edit;
  root.querySelector('[data-share-profile]')?.addEventListener('click', async () => {
    const text = `Найди меня в СпокУме: @${user?.username || ''}`;
    const data = { title: 'СпокУм', text, url: location.origin };
    if (navigator.share) {
      try { await navigator.share(data); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${text} — ${location.origin}`); toast('Ссылка и имя скопированы'); }
    catch { toast(text); }
  });
  body.querySelector('[data-edit-2]').onclick = edit;
  body.querySelector('[data-mood]').onclick = () => openMoodPicker(() => render(root));
  body.querySelector('[data-names]').onclick = () => openUsernames(() => render(root));
  body.querySelector('[data-collection-numbers]').onclick = () => openCollectionNumbers(() => render(root));
  body.querySelector('[data-safe]').onclick = () => openZonePicker(() => render(root));
  body.querySelector('[data-journal]').onclick = async () => {
    const { openJournalHistory } = await import('./journal.js?v=20261123');
    openJournalHistory();
  };
  body.querySelector('[data-banner]').onclick = () => openBannerMenu(fresh, () => render(root));
  body.querySelector('[data-pins-edit]')?.addEventListener('click', () => openPinEditor(fresh, () => render(root)));
  body.querySelector('[data-story]')?.addEventListener('click', () => publishStory(() => render(root)));
  body.querySelector('[data-my-story]')?.addEventListener('click', () => openStories(fresh.id, () => render(root)));
  body.querySelector('[data-admin]')?.addEventListener('click', async () => {
    const { openAdmin } = await import('./admin.js?v=20261123');
    openAdmin();
  });

  body.querySelector('[data-mod]')?.addEventListener('click', async () => {
    const { openMod } = await import('./mod.js?v=20261123');
    openMod();
  });
  body.querySelector('[data-badges]')?.addEventListener('click', async () => {
    const { openAchievements } = await import('./achievements.js?v=20261123');
    openAchievements();
  });
  body.querySelector('[data-moodcal]')?.addEventListener('click', async () => {
    const { openMoodCalendar } = await import('./mood-calendar.js?v=20261123');
    openMoodCalendar({ username: fresh.username });
  });

  const paintStatusLine = () => {
    import('./status.js?v=20261123').then(({ getStatus }) => {
      const node = body.querySelector('[data-status-line]');
      if (!node) return;
      const text = getStatus();
      if (text) {
        node.textContent = text;
        node.style.fontStyle = 'italic';
      } else {
        node.textContent = '';
        node.style.fontStyle = '';
      }
    }).catch(() => {});
  };
  paintStatusLine();
  body.querySelector('[data-status]')?.addEventListener('click', async () => {
    const { openStatusEditor } = await import('./status.js?v=20261123');
    openStatusEditor(() => render(root));
  });

  import('./challenges.js?v=20261123').then(({ todayCompletedCount, todayTotal }) => {
    const node = body.querySelector('[data-challenges-count]');
    if (node) node.textContent = `${todayCompletedCount()}/${todayTotal()}`;
  }).catch(() => {});
  body.querySelector('[data-challenges]')?.addEventListener('click', async () => {
    const { openChallenges } = await import('./challenges.js?v=20261123');
    await openChallenges();
    import('./challenges.js?v=20261123').then(({ todayCompletedCount, todayTotal }) => {
      const node = body.querySelector('[data-challenges-count]');
      if (node) node.textContent = `${todayCompletedCount()}/${todayTotal()}`;
    }).catch(() => {});
  });

  import('./visitors.js?v=20261123').then(({ visitorsCount }) => {
    const node = body.querySelector('[data-visitors-count]');
    if (node) node.textContent = String(visitorsCount());
  }).catch(() => {});
  body.querySelector('[data-visitors]')?.addEventListener('click', async () => {
    const { openVisitors } = await import('./visitors.js?v=20261123');
    await openVisitors();
    import('./visitors.js?v=20261123').then(({ visitorsCount }) => {
      const node = body.querySelector('[data-visitors-count]');
      if (node) node.textContent = String(visitorsCount());
    }).catch(() => {});
  });
  import('./achievements.js?v=20261123').then(({ computeStats, achievementsList, evaluate, pinnedAchievements, RARITY }) => {
    computeStats().then((stats) => {
      const list = achievementsList();
      const evaluated = evaluate(list, stats);
      const count = evaluated.filter((a) => a.unlocked).length;
      const node = body.querySelector('[data-achv-count]');
      if (node) node.textContent = `${count}/${list.length}`;
    }).catch(() => {});
    import('./bookmarks.js?v=20261123').then(() => {
      try {
        const list = JSON.parse(localStorage.getItem('spokum.bookmarks') || '[]');
        const node = body.querySelector('[data-bookmark-count]');
        if (node) node.textContent = Array.isArray(list) ? list.length : 0;
      } catch {}
    }).catch(() => {});
    pinnedAchievements().then((items) => {
      const host = body.querySelector('[data-pinned-achv]');
      if (!host) return;
      if (!items.length) { host.innerHTML = ''; return; }
      host.innerHTML = items.map((a) => {
        const r = RARITY[a.rarity] || RARITY.common;
        return `<span class="achv-pin" title="${esc(a.title)} — ${esc(r.label)}" data-achv-id="${esc(a.id)}"
          style="display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:999px;
          background:${r.color}1f;border:1px solid ${r.color}55;color:${r.color};font-size:11px;font-weight:700">
          ${icon(a.icon, 13)}<span style="max-width:96px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.title)}</span>
        </span>`;
      }).join('');
      host.querySelectorAll('[data-achv-id]').forEach((node) => {
        node.style.cursor = 'pointer';
        node.onclick = async () => {
          const { openAchievements } = await import('./achievements.js?v=20261123');
          openAchievements();
        };
      });
    }).catch(() => {});
  }).catch(() => {});
  body.querySelector('[data-breathe]')?.addEventListener('click', async () => {
    const { openBreathe } = await import('./extras.js?v=20261123');
    openBreathe();
  });
  body.querySelector('[data-noise]')?.addEventListener('click', async () => {
    const { openNoise } = await import('./extras.js?v=20261123');
    openNoise();
  });
  body.querySelector('[data-moodmap]')?.addEventListener('click', async () => {
    const { openMoodMap } = await import('./extras.js?v=20261123');
    openMoodMap();
  });
  body.querySelector('[data-network-mood]')?.addEventListener('click', async () => {
    const { openNetworkMood } = await import('./network-mood.js?v=20261123');
    openNetworkMood();
  });
  body.querySelector('[data-future-letter]')?.addEventListener('click', async () => {
    const { openFutureLetter } = await import('./future-letter.js?v=20261123');
    openFutureLetter();
  });
  body.querySelector('[data-radio]')?.addEventListener('click', async () => {
    const { openRadio } = await import('./radio.js?v=20261123');
    openRadio();
  });
  body.querySelector('[data-campfire]')?.addEventListener('click', async () => {
    const { openCampfire } = await import('./campfire.js?v=20261123');
    openCampfire();
  });
  api.gifts?.(fresh.id).then(async ({ gifts }) => {
    const shelf = body.querySelector('[data-my-shelf]');
    if (!shelf || !gifts?.length) return;
    const { giftShelf, renderGiftShelf } = await import('./gifts.js?v=market6');
    if (studio) {
      renderGiftShelf(shelf, gifts, fresh.id, true);
      return;
    }
    shelf.innerHTML = giftShelf(gifts);
    shelf.onclick = async () => {
      const { openMyGifts } = await import('./gifts.js?v=market6');
      openMyGifts(fresh.id, true);
    };
  }).catch(() => {});

  body.querySelector('[data-letters]')?.addEventListener('click', async () => {
    const { openLetters } = await import('./letters.js?v=20261123');
    openLetters();
  });
  body.querySelector('[data-capsule]')?.addEventListener('click', async () => {
    const { openCapsules } = await import('./capsule.js?v=20261123');
    openCapsules();
  });
  body.querySelector('[data-time-capsule]')?.addEventListener('click', async () => {
    const { openTimeCapsule } = await import('./time-capsule.js?v=20261123');
    openTimeCapsule();
  });
  body.querySelector('[data-mood-map]')?.addEventListener('click', async () => {
    const { openMoodMap } = await import('./mood-map.js?v=20261123');
    openMoodMap();
  });
  body.querySelector('[data-daily-quote]')?.addEventListener('click', async () => {
    const { openDailyQuote } = await import('./daily-quote.js?v=20261123');
    openDailyQuote();
  });
  body.querySelector('[data-gratitude]')?.addEventListener('click', async () => {
    const { openGratitude } = await import('./gratitude.js?v=20261123');
    openGratitude();
  });
  body.querySelector('[data-gratitude-journal]')?.addEventListener('click', async () => {
    const { openGratitudeJournal } = await import('./gratitude.js?v=20261123');
    openGratitudeJournal();
  });
  body.querySelector('[data-sounds]')?.addEventListener('click', async () => {
    const { openSounds } = await import('./sounds.js?v=20261123');
    openSounds();
  });
  body.querySelector('[data-compliments]')?.addEventListener('click', async () => {
    const { openCompliments } = await import('./compliments.js?v=20261123');
    openCompliments();
  });
  body.querySelector('[data-quests]')?.addEventListener('click', async () => {
    const { openQuests } = await import('./quests.js?v=20261123');
    openQuests();
  });
  body.querySelector('[data-daily]')?.addEventListener('click', async () => {
    const { openDailyRewards } = await import('./daily-rewards.js?v=20261123');
    openDailyRewards();
  });
  body.querySelector('[data-cards]')?.addEventListener('click', async () => {
    const { openCards } = await import('./cards.js?v=20261123');
    openCards();
  });
  body.querySelector('[data-bookmarks]')?.addEventListener('click', async () => {
    const { openBookmarks } = await import('./bookmarks.js?v=20261123');
    openBookmarks();
  });
  body.querySelector('[data-tournaments]')?.addEventListener('click', async () => {
    const { openTournaments } = await import('./tournaments.js?v=20261123');
    openTournaments();
  });
  body.querySelector('[data-confessions]')?.addEventListener('click', async () => {
    const { openConfessions } = await import('./confessions.js?v=20261123');
    openConfessions();
  });
  body.querySelector('[data-wishlist]')?.addEventListener('click', async () => {
    const { openWishlist } = await import('./extras2.js?v=20261123');
    openWishlist(fresh.id, true);
  });
  body.querySelector('[data-viewers]')?.addEventListener('click', async () => {
    const { openProfileViewers } = await import('./extras2.js?v=20261123');
    openProfileViewers();
  });
  body.querySelector('[data-friends]')?.addEventListener('click', async () => {
    const { openFriends } = await import('./friends.js?v=20261123');
    openFriends();
  });
  body.querySelector('[data-groups]')?.addEventListener('click', async () => {
    const { openGroups } = await import('./groups.js?v=20261123');
    openGroups();
  });
  body.querySelector('[data-wheel]')?.addEventListener('click', async () => {
    const { openWheel } = await import('./wheel.js?v=20261123');
    openWheel();
  });
  body.querySelector('[data-leaderboard]')?.addEventListener('click', async () => {
    const { openLeaderboard } = await import('./leaderboard.js?v=20261123');
    openLeaderboard();
  });
  body.querySelector('[data-events]')?.addEventListener('click', async () => {
    const { openEvents } = await import('./leaderboard.js?v=20261123');
    openEvents();
  });
  body.querySelector('[data-widgets]')?.addEventListener('click', async () => {
    const { openWidgets } = await import('./widgets.js?v=20261123');
    openWidgets();
  });
  body.querySelector('[data-pixel]')?.addEventListener('click', async () => {
    const { openPixelBattle } = await import('./pixel-battle.js?v=20261123');
    openPixelBattle();
  });
  body.querySelector('[data-profile-buy]')?.addEventListener('click', async () => {
    const { openStudioShop } = await import('./studio-gifts.js?v=market6');
    openStudioShop(() => render(root));
  });
  for (const button of body.querySelectorAll('[data-gifts], [data-profile-gifts]')) {
    button.onclick = async () => {
      const { openMyGifts } = await import('./gifts.js?v=market6');
      openMyGifts(fresh.id, true);
    };
  }
  body.querySelector('[data-shop]')?.addEventListener('click', async () => {
    const { openGiftShop } = await import('./gifts.js?v=market6');
    openGiftShop(null, () => openProfile());
  });
  body.querySelector('[data-wallet]')?.addEventListener('click', async () => {
    const { openWallet } = await import('./gifts.js?v=market6');
    openWallet();
  });
  body.querySelector('[data-notes]').onclick = async () => {
    const { openNotifications } = await import('./notifications.js?v=20261123');
    openNotifications();
  };
  body.querySelector('[data-contacts]').onclick = openContacts;
  body.querySelector('[data-accounts]').onclick = () => openAccounts();

  body.querySelector('[data-logout]').onclick = async () => {
    if (!(await confirmSheet({ title: 'Выйти из аккаунта', text: 'Сессия на этом устройстве закроется', confirm: 'Выйти', danger: true }))) return;
    const { forget } = await import('../accounts.js?v=20261123');
    forget(state.user?.id);
    await api.logout();
    setUser(null);
    location.reload();
  };
}

async function openZonePicker(done) {
  const { MODES } = await import('./safe.js?v=20261123');
  const body = el(`<div class="col" style="gap:6px">${Object.entries(MODES)
    .map(([key, mode]) => `<button class="list-item" data-zone="${key}" style="${moodStyle(key)}">
      <span class="mood-tag" style="${moodStyle(key)}"><i class="mood-dot"></i>${esc(MOODS[key]?.label || key)}</span>
      <div class="grow"><div class="small strong">${esc(mode.title)}</div><div class="tiny muted">${esc(mode.note)}</div></div>
    </button>`)
    .join('')}</div>`);
  const sheet = openSheet('Куда зайти', body);
  body.querySelectorAll('[data-zone]').forEach((button) => {
    button.onclick = () => {
      sheet.close();
      enterSafeZone(button.dataset.zone, done);
    };
  });
}

function openBannerMenu(user, done) {
  const bannerOptions = isPremium(user) ? `
    <div class="card" style="padding:12px">
      <div class="strong small" style="margin-bottom:8px">Премиум-обложки</div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px">
        ${PREMIUM_BANNER_PRESETS.map(({ label, hue }) => `<button class="btn btn-sm" type="button" data-banner-hue="${hue}" style="background:linear-gradient(135deg,hsl(${hue} 30% 26%),hsl(${(hue + 50) % 360} 28% 16%));color:#fff;border:1px solid rgba(255,255,255,.16)">${esc(label)}</button>`).join('')}
      </div>
      <div class="tiny muted" style="margin-top:7px">Обложку можно сменить в любой момент.</div>
    </div>` : `<button class="list-item" data-premium-banners>${icon('spark', 18)}<span>6 премиум-обложек</span></button>`;
  const body = el(`
    <div class="col" style="gap:6px">
      ${bannerOptions}
      <button class="list-item" data-pick>${icon('image', 18)}<span>Загрузить картинку</span></button>
      ${user?.banner ? `<button class="list-item" data-clear style="color:#c98b8b">${icon('trash', 18)}<span>Убрать баннер</span></button>` : ''}
      <p class="tiny muted" style="margin:6px 4px 0">Баннер виден всем в вашем профиле. Лучше широкая картинка.</p>
    </div>`);
  const sheet = openSheet('Баннер профиля', body);

  const apply = async (banner) => {
    try {
      const result = await api.updateMe({ banner });
      const updated = result?.user;
      if (!updated) throw new Error('Не удалось сохранить баннер');
      setUser(updated);
      sheet.close();
      toast(banner ? 'Баннер обновлён' : 'Баннер убран');
      done?.();
    } catch (error) {
      toast(error?.message || 'Не удалось сохранить баннер', 'err');
    }
  };

  const pickBtn = body.querySelector('[data-pick]');
  pickBtn.onclick = async () => {
    if (pickBtn.disabled) return;
    pickBtn.disabled = true;
    try {
      const image = await pickImage(1400);
      if (image) await apply(image);
    } catch (error) {
      toast(error?.message || 'Не удалось загрузить картинку', 'err');
    } finally {
      pickBtn.disabled = false;
    }
  };
  body.querySelectorAll('[data-banner-hue]').forEach((button) => {
    button.onclick = async () => {
      try {
        const result = await api.updateMe({ hue: Number(button.dataset.bannerHue), banner: null });
        if (!result?.user) throw new Error('Не удалось сохранить обложку');
        setUser(result.user);
        sheet.close();
        toast('Обложка обновлена');
        done?.();
      } catch (error) {
        toast(error?.message || 'Не удалось сохранить обложку', 'err');
      }
    };
  });
  body.querySelector('[data-premium-banners]')?.addEventListener('click', async () => {
    sheet.close();
    const { openBilling } = await import('./settings.js?v=20261123');
    openBilling?.();
  });
  const clearBtn = body.querySelector('[data-clear]');
  if (clearBtn) clearBtn.onclick = () => apply(null);
}

function openPinEditor(user, done) {
  let pins = (Array.isArray(user.pins) ? user.pins : []).map((pin) => ({ ...pin }));

  const body = el(`
    <div class="col">
      <div class="banner" data-stage style="${bannerStyle(user)};border-radius:16px;overflow:hidden">
        <div class="banner-inner" data-layer></div>
        <div class="banner-hint">Перетаскивайте пины</div>
      </div>
      <div class="row" style="gap:8px">
        <button class="btn grow" data-add>${icon('plus', 16)} Добавить пин</button>
        <button class="btn btn-sm btn-danger" data-clear>${icon('trash', 15)}</button>
      </div>
      <p class="tiny muted" style="margin:0">До четырёх пинов. Долгое нажатие на пин удаляет его.</p>
      <button class="btn btn-primary" data-save>Сохранить</button>
    </div>`);
  const sheet = openSheet('Пины на баннере', body);

  const stage = body.querySelector('[data-stage]');
  const layer = body.querySelector('[data-layer]');

  const draw = () => {
    layer.innerHTML = pins
      .map((pin, index) => `<img class="banner-pin draggable" data-index="${index}" src="${esc(pin.image)}" alt="" style="left:${pin.x}%;top:${pin.y}%">`)
      .join('');

    layer.querySelectorAll('[data-index]').forEach((node) => {
      const index = Number(node.dataset.index);
      let hold = null;
      let moved = false;

      const move = (event) => {
        moved = true;
        const rect = stage.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width) * 100;
        const y = ((event.clientY - rect.top) / rect.height) * 100;
        pins[index].x = Math.min(94, Math.max(6, x));
        pins[index].y = Math.min(88, Math.max(12, y));
        node.style.left = `${pins[index].x}%`;
        node.style.top = `${pins[index].y}%`;
      };

      const release = (event) => {
        clearTimeout(hold);
        node.classList.remove('dragging');
        node.releasePointerCapture?.(event.pointerId);
        node.removeEventListener('pointermove', move);
      };

      node.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        moved = false;
        node.classList.add('dragging');
        node.setPointerCapture?.(event.pointerId);
        node.addEventListener('pointermove', move);
        hold = setTimeout(() => {
          if (moved) return;
          pins.splice(index, 1);
          draw();
        }, 650);
      });
      node.addEventListener('pointerup', release);
      node.addEventListener('pointercancel', release);
    });
  };

  body.querySelector('[data-add]').onclick = async () => {
    if (pins.length >= 4) return toast('Больше четырёх нельзя', 'err');
    const image = await pickImage(200);
    if (!image) return;
    pins.push({ image, x: 20 + pins.length * 18, y: 45 });
    draw();
  };

  body.querySelector('[data-clear]').onclick = () => {
    pins = [];
    draw();
  };

  body.querySelector('[data-save]').onclick = async () => {
    try {
      const { user: updated } = await api.updateMe({ pins });
      setUser(updated);
      sheet.close();
      toast('Пины сохранены');
      done?.();
    } catch (error) {
      toast(error.message, 'err');
    }
  };

  draw();
}

function shapeAvatar(seed, hue) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  let value = seed;
  const next = () => {
    value = (value * 1103515245 + 12345) % 2147483648;
    return value / 2147483648;
  };
  const back = ctx.createLinearGradient(0, 0, size, size);
  back.addColorStop(0, `hsl(${hue} 44% 26%)`);
  back.addColorStop(1, `hsl(${(hue + 60) % 360} 40% 16%)`);
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, size, size);
  const count = 4 + Math.floor(next() * 4);
  for (let i = 0; i < count; i++) {
    const shade = `hsla(${(hue + 30 + i * 37) % 360}, ${45 + next() * 30}%, ${52 + next() * 26}%, ${0.35 + next() * 0.45})`;
    ctx.fillStyle = shade;
    const kind = Math.floor(next() * 3);
    const x = next() * size;
    const y = next() * size;
    const r = 30 + next() * 90;
    ctx.beginPath();
    if (kind === 0) {
      ctx.arc(x, y, r, 0, Math.PI * 2);
    } else if (kind === 1) {
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.lineTo(x - r, y + r);
      ctx.closePath();
    } else {
      ctx.roundRect(x - r / 2, y - r / 2, r, r, 18);
    }
    ctx.fill();
  }
  return canvas.toDataURL('image/png');
}

function openShapes(done) {
  let hue = Number(state.user?.hue) || 220;
  let seed = Math.floor(Math.random() * 100000) + 1;
  const body = el(`<div class="col">
    <p class="small" style="margin:0;line-height:1.55">Аватар из фигур для тех, кто не хочет ставить фото. Каждый раз получается новый.</p>
    <div class="row" style="justify-content:center"><img data-shot class="shape-avatar" alt=""></div>
    <div><div class="tiny muted" style="margin-bottom:6px">Цвет</div><input type="range" class="range" data-hue min="0" max="359" value="${hue}"></div>
    <button class="btn" data-roll>${icon('refresh', 16)} Другой набор</button>
    <button class="btn btn-primary" data-use>${icon('check', 17)} Поставить</button>
  </div>`);
  const sheet = openSheet('Аватар из фигур', body);
  const shot = body.querySelector('[data-shot]');
  const paint = () => {
    shot.src = shapeAvatar(seed, hue);
  };
  body.querySelector('[data-roll]').onclick = () => {
    seed = Math.floor(Math.random() * 100000) + 1;
    paint();
  };
  body.querySelector('[data-hue]').addEventListener('input', (event) => {
    hue = Number(event.target.value);
    paint();
  });
  body.querySelector('[data-use]').onclick = () => {
    done(shot.src);
    sheet.close();
    toast('Аватар собран, не забудьте сохранить профиль');
  };
  paint();
}

function openEditor(done) {
  const user = state.user;
  const body = el(`
    <div class="col">
      <div class="row">
        <div data-avatar>${avatar(user, 54)}</div>
        <div class="col grow" style="gap:6px">
          <button class="btn btn-sm" data-pick>${icon('image', 16)} Сменить фото</button>
          <button class="btn btn-sm" data-shapes>${icon('palette', 15)} Собрать из фигур</button>
          <button class="btn btn-sm btn-danger hidden" data-clear>${icon('trash', 15)} Убрать фото</button>
        </div>
      </div>
      <div><div class="tiny muted" style="margin-bottom:6px">Имя</div><input class="input" data-name maxlength="40" value="${esc(user.displayName)}"></div>
      <div>
        <div class="tiny muted" style="margin-bottom:6px">О себе</div>
        <div class="row" style="gap:4px;margin-bottom:6px;flex-wrap:wrap">
          <button class="btn btn-sm" data-fmt="bold" title="Жирный"><strong>Ж</strong></button>
          <button class="btn btn-sm" data-fmt="italic" title="Курсив"><em>К</em></button>
          <button class="btn btn-sm" data-fmt="br" title="С новой строки">↵</button>
        </div>
        <textarea class="textarea" data-bio maxlength="300" placeholder="Пара слов о себе. Используйте **ж** для жирного, *к* для курсива." style="min-height:120px">${esc(user.bio || '')}</textarea>
        <div class="tiny muted" style="margin-top:4px;line-height:1.5">Поддерживаются **жирный**, *курсив* и переносы строк.</div>
      </div>
      <div>
        <div class="tiny muted" style="margin-bottom:6px">Соцсети</div>
        <div class="col" style="gap:6px">
          <input class="input" data-social="telegram" placeholder="Telegram (@username, ссылка или телефон)" value="${esc(user.socialLinks?.telegram || '')}" maxlength="120">
          <input class="input" data-social="tiktok" placeholder="TikTok (@username или ссылка)" value="${esc(user.socialLinks?.tiktok || '')}" maxlength="120">
          <input class="input" data-social="vk" placeholder="VK (id или ссылка)" value="${esc(user.socialLinks?.vk || '')}" maxlength="120">
        </div>
      </div>
      <div><div class="tiny muted" style="margin-bottom:6px">Цвет аватара</div><input type="range" min="0" max="360" value="${Number(user.hue) || 220}" data-hue style="width:100%"></div>
      ${isPremium(user) ? `
      <div class="divider"></div>
      <div class="row between"><span class="small strong">Статус возле ника</span>
        <div class="row" style="gap:6px">
          <div data-status-preview></div>
          <button class="btn btn-sm" data-status-pick>${icon('image', 15)} Выбрать</button>
        </div>
      </div>` : ''}
      <button class="btn btn-primary" data-save>Сохранить</button>
    </div>`);
  const sheet = openSheet('Редактировать профиль', body);
  let avatarData = user.avatar;
  let hue = Number(user.hue) || 220;
  const preview = body.querySelector('[data-avatar]');
  const clearButton = body.querySelector('[data-clear]');
  const redraw = () => {
    preview.innerHTML = avatar({ ...user, avatar: avatarData, hue }, 54);
    clearButton.classList.toggle('hidden', !avatarData);
  };
  redraw();
  body.querySelector('[data-hue]').oninput = (event) => {
    hue = Number(event.target.value);
    redraw();
  };
  body.querySelector('[data-pick]').onclick = async () => {
    const image = await pickImage(360);
    if (image) {
      avatarData = image;
      redraw();
    }
  };
  body.querySelector('[data-shapes]')?.addEventListener('click', () => {
    openShapes((picture) => {
      avatarData = picture;
      redraw();
    });
  });
  clearButton.addEventListener('click', () => {
    avatarData = null;
    redraw();
  });

  const bioField = body.querySelector('[data-bio]');
  const wrap = (open, close = open) => {
    const start = bioField.selectionStart;
    const end = bioField.selectionEnd;
    const before = bioField.value.slice(0, start);
    const sel = bioField.value.slice(start, end);
    const after = bioField.value.slice(end);
    bioField.value = before + open + sel + close + after;
    const cursor = before.length + open.length + sel.length + close.length;
    bioField.focus();
    bioField.setSelectionRange(cursor, cursor);
  };
  body.querySelectorAll('[data-fmt]').forEach((btn) => {
    btn.onclick = () => {
      const kind = btn.dataset.fmt;
      if (kind === 'bold') wrap('**');
      else if (kind === 'italic') wrap('*');
      else if (kind === 'br') {
        const start = bioField.selectionStart;
        bioField.value = bioField.value.slice(0, start) + '\n' + bioField.value.slice(start);
        bioField.focus();
        bioField.setSelectionRange(start + 1, start + 1);
      }
    };
  });

  let statusIcon = user.statusIcon || null;
  const statusPreview = body.querySelector('[data-status-preview]');

  const drawStatus = () => {
    if (!statusPreview) return;
    statusPreview.innerHTML = statusIcon
      ? `<img class="status-icon" style="width:26px;height:26px" src="${esc(statusIcon)}" alt="">`
      : `<span class="tiny muted">нет</span>`;
  };

  body.querySelector('[data-status-pick]')?.addEventListener('click', async () => {
    const image = await pickImage(120);
    if (image) {
      statusIcon = image;
      drawStatus();
    }
  });

  drawStatus();
  body.querySelector('[data-save]').onclick = async () => {
    try {
      const socialLinks = {};
      body.querySelectorAll('[data-social]').forEach((input) => {
        const key = input.dataset.social;
        const value = input.value.trim();
        if (value) socialLinks[key] = value;
      });
      const patch = {
        displayName: body.querySelector('[data-name]').value,
        bio: body.querySelector('[data-bio]').value,
        hue,
        avatar: avatarData,
        socialLinks
      };
      if (isPremium(user)) patch.statusIcon = statusIcon;
      const { user: updated } = await api.updateMe(patch);
      setUser(updated);
      sheet.close();
      toast('Профиль обновлён');
      done?.();
    } catch (error) {
      toast(error.message, 'err');
    }
  };
}

export function openUsernames(done) {
  const body = el(`<div class="col">
    <div class="col" data-list style="gap:6px"></div>
    <div class="row" style="gap:8px">
      <input class="input grow" data-new placeholder="новый юзернейм" maxlength="20">
      <button class="btn btn-primary btn-icon" data-add>${icon('plus', 18)}</button>
    </div>
    <p class="tiny muted" style="margin:0;line-height:1.5">Все ваши юзернеймы ведут на один аккаунт: по любому из них можно войти, найти вас в поиске и открыть профиль. Основной показывается людям.</p>
  </div>`);
  const sheet = openSheet('Мои юзернеймы', body, { onClose: done });
  const list = body.querySelector('[data-list]');
  const input = body.querySelector('[data-new]');
  const addButton = body.querySelector('[data-add]');

  const draw = async () => {
    list.innerHTML = '<div class="card" style="height:52px;opacity:.3"></div>';
    try {
      const { names, limit } = await api.myUsernames();
      const main = state.user?.username;
      list.innerHTML = names
        .map(
          (name) => `<div class="list-item" data-row="${esc(name)}" style="background:var(--surface);border-radius:var(--r-md)">
            <span class="grow strong small">@${esc(name)}</span>
            ${name === main
              ? '<span class="pill good">основной</span>'
              : `<button class="btn btn-sm" data-main="${esc(name)}">Сделать основным</button>
                 <button class="btn btn-icon btn-ghost" data-drop="${esc(name)}">${icon('trash', 16)}</button>`}
          </div>`
        )
        .join('') + `<div class="tiny muted" style="padding:4px 2px">Занято ${names.length} из ${limit}${limit < 8 ? '. С премиумом до 8' : ''}</div>`;

      addButton.disabled = names.length >= limit;
      input.placeholder = names.length >= limit ? 'лимит исчерпан' : 'новый юзернейм';

      list.querySelectorAll('[data-main]').forEach((button) => {
        button.onclick = async () => {
          button.disabled = true;
          try {
            const { user } = await api.setMainUsername(button.dataset.main);
            if (user) setUser(user);
            else setUser((await api.me()).user);
            toast('Основной юзернейм обновлён');
            draw();
          } catch (error) {
            button.disabled = false;
            toast(error.message, 'err');
          }
        };
      });

      list.querySelectorAll('[data-drop]').forEach((button) => {
        button.onclick = async () => {
          if (!(await confirmSheet({ title: `Убрать @${button.dataset.drop}`, text: 'Имя освободится, его сможет занять кто-то другой', confirm: 'Убрать', danger: true }))) return;
          try {
            await api.dropUsername(button.dataset.drop);
            toast('Юзернейм убран');
            draw();
          } catch (error) {
            toast(error.message, 'err');
          }
        };
      });
    } catch (error) {
      list.innerHTML = emptyState('warn', 'Не загрузилось', error.message);
    }
  };

  const add = async () => {
    const wanted = input.value.trim().toLowerCase().replace(/^@/, '');
    if (!wanted) return;
    if (!/^[a-z0-9_]{3,20}$/.test(wanted)) return toast('Юзернейм: 3-20 символов, латиница, цифры и _', 'err');
    addButton.disabled = true;
    try {
      await api.addUsername(wanted);
      input.value = '';
      toast(`@${wanted} теперь ваш`);
      draw();
    } catch (error) {
      toast(error.message, 'err');
    } finally {
      addButton.disabled = false;
    }
  };

  addButton.onclick = add;
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    add();
  });

  draw();
}

export async function openAccounts() {
  const { savedAccounts, switchTo, forget, rememberCurrent, ACCOUNT_LIMIT } = await import('../accounts.js?v=20261123');
  await rememberCurrent();

  const body = el('<div class="col" style="gap:8px"></div>');
  const sheet = openSheet('Мои аккаунты', body);

  const draw = () => {
    const list = savedAccounts();
    const others = list.filter((row) => String(row.id) !== String(state.user?.id));
    body.innerHTML = `
      ${list
        .map((row) => {
          const here = String(row.id) === String(state.user?.id);
          return `<div class="card list-item" style="padding:10px" data-row="${esc(String(row.id))}">
            ${avatar(row, 46)}
            <div class="grow" style="min-width:0">
              <div class="strong small truncate">${esc(row.displayName || row.username)}</div>
              <div class="tiny muted truncate">@${esc(row.username)}</div>
            </div>
            ${here
              ? '<span class="pill good">сейчас здесь</span>'
              : `<button class="btn btn-sm" data-use="${esc(String(row.id))}">Войти</button>
                 <button class="btn btn-icon btn-ghost" data-drop="${esc(String(row.id))}">${icon('close', 16)}</button>`}
          </div>`;
        })
        .join('')}
      ${list.length < ACCOUNT_LIMIT
        ? `<button class="btn" data-add style="width:100%">${icon('add_user', 17)} Добавить аккаунт</button>`
        : '<div class="tiny muted center">Больше пяти аккаунтов не поместится</div>'}
      <p class="tiny muted" style="margin:0;line-height:1.5">Аккаунты хранятся только на этом устройстве. Переключение мгновенное, вводить пароль заново не нужно. Всего можно держать ${ACCOUNT_LIMIT}, сейчас ${list.length}.</p>`;

    body.querySelectorAll('[data-use]').forEach((button) => {
      button.onclick = async () => {
        button.disabled = true;
        button.textContent = 'Входим';
        try {
          const user = await switchTo(button.dataset.use);
          setUser(user);
          toast(`Вы в аккаунте @${user.username}`);
          sheet.close();
          location.reload();
        } catch (error) {
          button.disabled = false;
          button.textContent = 'Войти';
          toast(error.message, 'err');
        }
      };
    });

    body.querySelectorAll('[data-drop]').forEach((button) => {
      button.onclick = async () => {
        if (!(await confirmSheet({ title: 'Убрать аккаунт', text: 'С устройства пропадёт быстрый вход. Сам аккаунт останется цел', confirm: 'Убрать', danger: true }))) return;
        forget(button.dataset.drop);
        draw();
      };
    });

    body.querySelector('[data-add]')?.addEventListener('click', async () => {
      sheet.close();
      await api.logout();
      setUser(null);
      location.reload();
    });

    if (!others.length && list.length <= 1) {
      body.insertAdjacentHTML(
        'beforeend',
        '<p class="tiny muted" style="margin:0;line-height:1.5">Чтобы добавить второй аккаунт, нажмите «Добавить аккаунт» - откроется вход. Текущий никуда не денется, вернуться к нему можно отсюда же.</p>'
      );
    }
  };

  draw();
  return sheet;
}

function mediaTabs(chips, list, posts, postCard, refresh) {
  const groups = [
    ['all', 'Всё', () => true],
    ['text', 'Записи', (post) => (post.kind || 'text') === 'text'],
    ['album', 'Альбомы', (post) => post.kind === 'album'],
    ['video', 'Видео', (post) => post.kind === 'video']
  ].filter(([key, , match]) => key === 'all' || posts.some(match));

  let active = 'all';
  const draw = () => {
    chips.innerHTML = groups
      .map(([key, label]) => `<button class="chip" data-kind="${key}" aria-pressed="${key === active}">${label}</button>`)
      .join('');
    chips.querySelectorAll('[data-kind]').forEach((chip) => {
      chip.onclick = () => {
        active = chip.dataset.kind;
        draw();
      };
    });
    const match = groups.find(([key]) => key === active)?.[2] || (() => true);
    const shown = posts.filter(match);
    list.innerHTML = '';
    if (!shown.length) {
      list.innerHTML = emptyState('leaf', 'Пока пусто', 'Здесь появятся записи');
      return;
    }
    shown.forEach((post) => list.appendChild(postCard(post, refresh)));
  };
  if (groups.length < 3) chips.style.display = 'none';
  draw();
}

export async function enterSafeZone(mood, done) {
  const { openSafeZone } = await import('./safe.js?v=20261123');
  openSafeZone(mood, (minutes) => {
    toast(`Вы побыли здесь ${minutes} мин`);
    done?.();
  });
}

function openMoodPicker(done) {
  const body = el(`<div class="col" style="gap:6px">${Object.entries(MOODS)
    .map(([key, m]) => `<button class="list-item" data-mood="${key}" style="${moodStyle(key)}"><span class="mood-tag" style="${moodStyle(key)}"><i class="mood-dot"></i>${esc(m.label)}</span></button>`)
    .join('')}</div>`);
  const sheet = openSheet('Настроение сейчас', body);
  body.querySelectorAll('[data-mood]').forEach((button) => {
    button.onclick = async () => {
      const mood = button.dataset.mood;
      sheet.close();

      const { HEAVY_MOODS } = await import('./safe.js?v=20261123');
      const heavy = HEAVY_MOODS.includes(mood);
      if (heavy) enterSafeZone(mood, done);

      api.updateMe({ mood })
        .then(({ user }) => {
          setUser(user);
          if (!heavy) {
            toast('Записал');
            done?.();
          }
        })
        .catch((error) => {
          if (!heavy) toast(error.message, 'err');
        });
    };
  });
}

async function openContacts() {
  const body = el('<div class="col" data-list style="gap:4px"></div>');
  const sheet = openSheet('Контакты', body);
  const { contacts } = await api.contacts();
  body.innerHTML = contacts.length
    ? contacts
        .map(
          (c) => `<div class="list-item">${avatar(c, 40)}<div class="grow"><div class="row" style="gap:6px"><span class="strong small">${esc(c.displayName)}</span>${badges(c)}</div><div class="tiny muted">@${esc(c.username)}</div></div><button class="btn btn-sm" data-open="${esc(c.username)}">Открыть</button></div>`
        )
        .join('')
    : emptyState('users', 'Контактов нет', 'Найди людей в разделе Чаты');
  body.querySelectorAll('[data-open]').forEach((button) => {
    button.onclick = () => {
      sheet.close();
      openProfile(button.dataset.open);
    };
  });
}

export async function openProfile(username) {
  if (state.user && username === state.user.username) {
    document.querySelector('[data-tab="profile"]')?.click();
    return;
  }
  const view = el('<div class="chat-view"><div class="chat-head"><button class="btn btn-icon btn-ghost" data-back></button><div class="grow"><div class="strong">Профиль</div></div></div><div class="chat-body" data-body style="display:block"></div></div>');
  view.querySelector('[data-back]').innerHTML = icon('back', 20);
  view.querySelector('[data-back]').onclick = () => view.remove();
  document.body.appendChild(view);
  const body = view.querySelector('[data-body]');
  body.innerHTML = '<div class="card" style="height:180px;opacity:.4"></div>';

  try {
    const { user, posts } = await api.getUser(username);
    if (api.recordProfileView && user?.id && state.user?.id !== user.id) {
      api.recordProfileView(user.id).catch(() => {});
    }
    if (user?.id && state.user?.id !== user.id) {
      import('./visitors.js?v=20261123').then(({ recordVisit }) => {
        recordVisit(user.id, user.username, user.displayName);
      }).catch(() => {});
    }
    const mood = MOODS[user.mood] || MOODS.calm;
    const days = Math.max(1, Math.round((Date.now() - user.createdAt) / 86400000));
    body.innerHTML = `
      <div class="card profile-card">
        <div class="banner" style="${bannerStyle(user)}"><div class="banner-inner">${bannerPins(user)}</div></div>
        <div class="profile-body" style="text-align:center">
        <div style="display:flex;justify-content:center">${hasStory(user) ? `<button data-open-story style="display:contents">${avatar(user, 88)}</button>` : avatar(user, 88)}</div>
        <div class="row" style="justify-content:center;gap:6px;margin-top:14px">
          <span class="strong" style="font-size:19px">${esc(user.displayName)}</span>${badges(user)}
        </div>
        ${document.documentElement.hasAttribute('data-studio') ? profileIdentifiers(user) : `<div class="small muted">@${esc(user.username)}</div>
        ${Array.isArray(user.aliases) && user.aliases.length ? `<div class="tiny muted" style="margin-top:3px">Также: ${user.aliases.map((name) => `@${esc(name)}`).join(', ')}</div>` : ''}
        ${Array.isArray(user.collectionNumbers) && user.collectionNumbers.length ? `<div class="tiny muted" style="margin-top:3px">Номер: ${user.collectionNumbers.map(formatCollectionNumber).map(esc).join(' · ')}</div>` : ''}`}
        ${user.isModerator ? `<div style="display:flex;justify-content:center;margin-top:8px"><span class="rank-pill">${icon('shield', 13)}<span>${esc(rankName(user))}</span></span></div>` : ''}
        <div data-shelf></div>
        <div data-likes></div>
        ${dayWordChip(user)}
        ${user.bio ? `<p class="small" style="margin:12px 0 0;line-height:1.5">${formatBio(user.bio)}</p>` : ''}
        ${socialLinksRow(user)}
        <div style="display:flex;justify-content:center;margin-top:12px"><span class="mood-tag" style="${moodStyle(user.mood)}"><i class="mood-dot"></i>${esc(mood.label)}</span></div>
        <div class="stat-grid" style="margin-top:16px">
          <div class="stat"><div class="v">${user.posts}</div><div class="k">постов</div></div>
          <div class="stat"><div class="v">${user.likes}</div><div class="k">лайков</div></div>
          <div class="stat"><div class="v">${days}</div><div class="k">дней здесь</div></div>
        </div>
        ${user.bannedUntil > Date.now() ? '<div class="pill bad" style="margin-top:12px">Заблокирован</div>' : ''}
        <div class="row" style="margin-top:14px;gap:8px">
          <button class="btn btn-primary grow" data-write>${icon('chats', 17)} Написать</button>
          <button class="btn btn-icon" data-report title="Пожаловаться">${icon('flag', 17)}</button>
        </div>
        <div class="row" style="margin-top:8px;gap:8px">
          <button class="btn grow" data-follow>${icon('plus', 17)} Подписаться</button>
          ${user.isModerator ? `<button class="btn grow" data-thank>${icon('heart', 17)} Спасибо</button>` : ''}
        </div>
        <div class="row" style="margin-top:8px;gap:8px">
          <button class="btn grow" data-contact>${icon('add_user', 17)} В контакты</button>
          <button class="btn grow" data-note>${icon('edit', 17)} Заметка</button>
        </div>
        <div class="tiny muted" data-note-text style="margin-top:8px;text-align:left;line-height:1.5;display:none"></div>
        <div class="row" style="margin-top:8px;gap:8px">
          <button class="btn grow" data-gift>${icon('gift', 17)} Подарить</button>
          <button class="btn grow" data-their-gifts>${icon('star', 17)} Подарки</button>
        </div>
        <div class="row" style="margin-top:8px;gap:8px">
          <button class="btn grow" data-block style="color:#c98b8b">${icon('ban', 17)} Заблокировать</button>
        </div>
        ${state.user?.username  && api.friendRequest ? `<div class="row" style="margin-top:8px;gap:8px">
          <button class="btn btn-primary grow" data-add-friend>${icon('plus', 17)} В друзья</button>
        </div>` : ''}
        ${state.user?.isModerator || state.user?.isAdmin ? `<div class="col" style="margin-top:8px;gap:8px">
          <button class="btn" data-info style="width:100%">${icon('device', 17)} Информация о человеке</button>
          <button class="btn" data-punish style="width:100%;color:#c98b8b">${icon('warn', 17)} Наказать</button>
        </div>` : ''}
        <div class="tiny muted" style="margin-top:10px">В СпокУм с ${fullDate(user.createdAt).split(',')[0]}</div>
        </div>
      </div>
      <div data-music-host></div>
      <div class="row between" style="margin:20px 2px 10px"><div class="strong small">Записи</div></div>
      <div class="chips" data-kinds style="margin-bottom:10px"></div>
      <div class="col" data-posts></div>`;

    {
      try {
        const { gifts } = await api.gifts(user.id);
        const { giftShelf, renderGiftShelf } = await import('./gifts.js?v=market6');
        const shelf = body.querySelector('[data-shelf]');
        if (shelf && document.documentElement.hasAttribute('data-studio')) renderGiftShelf(shelf, gifts, user.id, false);
        else if (shelf) shelf.innerHTML = giftShelf(gifts);
      } catch {}
      drawShelf(body, user, false);
    }

    {
      const musicHost = body.querySelector('[data-music-host]');
      if (musicHost) {
        import('./profile-music.js?v=20261123').then(({ profileMusicWidget, bindMusicWidget }) => {
          musicHost.innerHTML = profileMusicWidget({ isMine: false, music: user.music || null });
          bindMusicWidget(musicHost, null);
        }).catch(() => {});
      }
    }

    const list = body.querySelector('[data-posts]');
    const { postCard } = await import('./feed.js?v=20261126');
    mediaTabs(body.querySelector('[data-kinds]'), list, posts, postCard, () => openProfile(username));

    body.querySelector('[data-contact]').onclick = async () => {
      try {
        await api.addContact(user.id);
        toast('Добавлен в контакты');
      } catch (error) {
        toast(error.message, 'err');
      }
    };
    const followBtn = body.querySelector('[data-follow]');
    if (followBtn) {
      const paintFollow = (data) => {
        followBtn.innerHTML = `${icon(data.following ? 'check' : 'plus', 17)} ${data.following ? 'Вы подписаны' : 'Подписаться'}${data.followers ? ' · ' + data.followers : ''}`;
        followBtn.classList.toggle('btn-primary', !data.following);
      };
      api.followState?.(user.id).then(paintFollow).catch(() => {});
      followBtn.onclick = async () => {
        try {
          const state_ = await api.followState(user.id);
          paintFollow(await api.follow(user.id, !state_.following));
        } catch (error) {
          toast(error.message, 'err');
        }
      };
    }

    const thankBtn = body.querySelector('[data-thank]');
    if (thankBtn) {
      api.modThanks?.(user.id).then((data) => {
        thankBtn.innerHTML = `${icon('heart', 17)} Спасибо${data.total ? ' · ' + data.total : ''}`;
        if (data.mine) thankBtn.disabled = true;
      }).catch(() => {});
      thankBtn.onclick = async () => {
        const { promptSheet } = await import('../ui.js?v=20261123');
        const note = await promptSheet({ title: 'Спасибо модератору', label: 'За что', placeholder: 'Можно оставить пустым', multiline: true, confirm: 'Отправить' });
        if (note === null) return;
        try {
          const result = await api.thankMod(user.id, note || '');
          thankBtn.innerHTML = `${icon('heart', 17)} Спасибо · ${result.total}`;
          thankBtn.disabled = true;
          toast('Модератор это увидит');
        } catch (error) {
          toast(error.message, 'err');
        }
      };
    }

    body.querySelector('[data-gift]')?.addEventListener('click', async () => {
      const { openGiftShop } = await import('./gifts.js?v=market6');
      openGiftShop(user, () => openProfile(username));
    });
    body.querySelector('[data-their-gifts]')?.addEventListener('click', async () => {
      const { openMyGifts } = await import('./gifts.js?v=market6');
      openMyGifts(user.id, false);
    });
    body.querySelector('[data-info]')?.addEventListener('click', async () => {
      const { openUserInfo } = await import('./userinfo.js?v=20261123');
      openUserInfo(user.id);
    });
    body.querySelector('[data-punish]')?.addEventListener('click', async () => {
      const { openPunish } = await import('./mod.js?v=20261123');
      openPunish(user, () => openProfile(username));
    });
    body.querySelector('[data-block]')?.addEventListener('click', async () => {
      const ok = await confirmSheet({
        title: 'Заблокировать пользователя',
        text: `@${user.username} не сможет писать вам, видеть ваши посты и профиль. В любой момент можно разблокировать в Настройках.`,
        confirm: 'Заблокировать',
        danger: true
      });
      if (!ok) return;
      try {
        await api.blockUser(user.id);
        toast(`@${user.username} заблокирован`);
        sheet?.close?.();
      } catch (error) {
        toast(error.message, 'err');
      }
    });
    body.querySelector('[data-add-friend]')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      try {
        await api.friendRequest(user.id);
        toast('Заявка отправлена');
        if (button) {
          button.disabled = true;
          button.classList.remove('btn-primary');
          button.innerHTML = `${icon('check', 17)} Заявка отправлена`;
        }
      } catch (error) {
        toast(error.message, 'err');
      }
    });
    const noteBox = body.querySelector('[data-note-text]');
    const paintNote = (text) => {
      if (!noteBox) return;
      if (text) {
        noteBox.style.display = 'block';
        noteBox.innerHTML = `${icon('edit', 12)} <span style="opacity:.85">${esc(text)}</span><br><span style="opacity:.55">видно только вам</span>`;
      } else {
        noteBox.style.display = 'none';
        noteBox.innerHTML = '';
      }
    };
    if (api.noteAbout) {
      api.noteAbout(user.id).then((row) => paintNote(row.note)).catch(() => {});
    }
    const noteButton = body.querySelector('[data-note]');
    if (noteButton) {
      noteButton.onclick = async () => {
        let current = '';
        try {
          current = (await api.noteAbout(user.id)).note || '';
        } catch {}
        const { promptSheet } = await import('../ui.js?v=20261123');
        const text = await promptSheet({
          title: 'Заметка о человеке',
          label: 'Подсказка для себя: где познакомились, о чём говорили. Видно только вам, человек не узнает',
          placeholder: 'познакомились у костра',
          value: current,
          multiline: true,
          confirm: 'Сохранить'
        });
        if (text === null) return;
        try {
          const saved = await api.noteSave(user.id, text);
          paintNote(saved.note || '');
          toast(saved.note ? 'Заметка сохранена' : 'Заметка убрана', 'ok');
        } catch (error) {
          toast(error.message, 'err');
        }
      };
    }

    body.querySelector('[data-report]').onclick = async () => {
      const { openReport } = await import('./feed.js?v=20261126');
      openReport('user', user.id);
    };
    if (hasStory(user)) {
      body.querySelector('[data-open-story]')?.addEventListener('click', () => openStories(user.id));
    }

    body.querySelector('[data-write]').onclick = async () => {
      try {
        const { chat } = await api.createChat({ kind: 'dm', members: [user.id] });
        view.remove();
        const { openChat } = await import('./chats.js?v=20261123');
        document.querySelector('[data-tab="chats"]')?.click();
        setTimeout(() => openChat(chat.id), 60);
      } catch (error) {
        toast(error.message, 'err');
      }
    };
  } catch (error) {
    body.innerHTML = emptyState('warn', 'Не открылось', error.message);
  }
}

