import { api, state, setUser } from '../store.js';
import { el, esc } from '../util.js';
import { confirmSheet } from '../ui.js';

const labels = { gift: 'Подарок', number: 'Номер', premium: 'Премиум' };
const format = (number) => Number(number).toLocaleString('ru-RU');
const numberLabel = (value) => String(value).replace(/^(\+\d{3})(\d{4})(\d{4})$/, '$1 $2 $3');

function describe(lot) {
  if (lot.kind === 'premium') return 'Премиум, дней: ' + lot.days;
  if (lot.kind === 'number') return numberLabel(lot.label);
  return lot.label + ' № ' + lot.gift_id;
}

export async function render(root) {
  root.innerHTML = `<div class="topbar"><h1>Маркет</h1></div>
    <div class="studio-market-grid">
      <section class="market-pane">
        <h2>Лоты</h2>
        <div class="recode-chat-filters" role="group" aria-label="Категория лотов">
          ${[['all','Все'],['gift','Подарки'],['number','Номера'],['premium','Премиум']].map(([value,label]) =>
            `<button class="btn" type="button" data-filter="${value}" aria-pressed="${value==='all'}">${label}</button>`).join('')}
        </div>
        <label class="row"><input type="checkbox" data-mine> Мои лоты</label>
        <div class="market-list" data-list></div>
      </section>
      <section class="market-pane">
        <h2>Выставить лот</h2>
        <form class="col" data-form>
          <label for="market-kind">Что продаёте</label>
          <select class="input" id="market-kind" name="kind">
            ${Object.entries(labels).map(([id,label]) => `<option value="${id}">${label}</option>`).join('')}
          </select>
          <div class="col" data-asset></div>
          <label for="market-price">Цена в монетах</label>
          <input class="input" type="number" inputmode="numeric" id="market-price" name="price" min="1" max="100000000" step="1" required>
          <button type="submit" class="btn btn-primary" disabled>Выставить</button>
        </form>
        <p data-result role="status"></p>
      </section>
    </div>`;
  const form = root.querySelector('form');
  const kind = form.elements.kind;
  const asset = root.querySelector('[data-asset]');
  const list = root.querySelector('[data-list]');
  const info = root.querySelector('[data-result]');
  const mine = root.querySelector('[data-mine]');
  const submit = form.querySelector('button');
  let data, filter = 'all', busy = false;

  function drawAsset() {
    const group = kind.value;
    let valid = false;
    if (group === 'premium') {
      const limit = data?.max_days || 0;
      valid = limit > 0;
      asset.innerHTML = valid ? `<label for="market-days">Дни премиума (до ${limit})</label>
        <input class="input" type="number" name="days" id="market-days" inputmode="numeric" min="1" max="${limit}" step="1" required>
        <p class="tiny muted">Дни резервируются при выставлении и вернутся при отмене.</p>` : '<p class="muted">Нет полных дней премиума для продажи.</p>';
    } else {
      const items = group === 'gift' ? data?.gifts : data?.numbers;
      valid = !!items?.length;
      asset.innerHTML = valid ? `<label for="market-asset">${labels[group]}</label>
        <select class="input" id="market-asset" name="asset">${items.map((item) => group === 'gift'
          ? `<option value="${esc(item.id)}">${esc(item.title)} № ${esc(item.id)}</option>`
          : `<option value="${esc(item)}">${esc(numberLabel(item))}</option>`).join('')}</select>`
        : '<p class="muted">Нет доступных экземпляров.</p>';
    }
    submit.disabled = busy || !valid;
  }

  function drawList() {
    const rows = (mine.checked ? data?.mine : data?.listings) || [];
    const shown = rows.filter((lot) => filter === 'all' || lot.kind === filter);
    list.replaceChildren();
    if (!shown.length) list.append(el('<p class="muted">Лотов нет.</p>'));
    for (const lot of shown) {
      const own = lot.mine || lot.seller === state.user?.id;
      const title = describe(lot);
      const row = el(`<article class="market-lot">
        <div><strong>${esc(title)}</strong>${own ? '' : `<small>@${esc(lot.username)}</small>`}</div>
        <span>${format(lot.price)} монет</span>
        <button class="btn" type="button">${own ? 'Отменить' : 'Купить'}</button>
      </article>`);
      row.querySelector('button').onclick = async () => {
        if (busy) return;
        busy = true;
        submit.disabled = true;
        try {
          const yes = await confirmSheet({ title: own ? 'Снять лот?' : 'Купить лот?',
            text: own ? (lot.kind === 'premium' ? 'Дни вернутся на ваш аккаунт.' : title) : `${title}. Спишется ${format(lot.price)} монет.`,
            confirm: own ? 'Снять' : 'Купить' });
          if (!yes) return;
          await api.studioMarketResolve(lot.id, !own);
          info.textContent = own ? 'Лот снят.' : 'Покупка завершена.';
          await reload();
        } catch (error) { info.textContent = error.message; }
        finally { busy = false; if (root.isConnected) drawAsset(); }
      };
      list.append(row);
    }
  }

  async function reload() {
    data = await api.studioMarketData();
    if (!root.isConnected) return;
    drawList();
    drawAsset();
    api.me().then(({user}) => { if (user && user.id === state.user?.id) setUser(user); }).catch(() => {});
  }

  kind.onchange = drawAsset;
  mine.onchange = drawList;
  for (const button of root.querySelectorAll('[data-filter]')) button.onclick = () => {
    filter = button.dataset.filter;
    for (const item of root.querySelectorAll('[data-filter]')) item.setAttribute('aria-pressed', String(item === button));
    drawList();
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (busy || !form.reportValidity()) return;
    busy = true;
    submit.disabled = true;
    try {
      const fields = { lot_kind: kind.value, lot_price: Number(form.elements.price.value) };
      if (kind.value === 'gift') fields.instance = Number(form.elements.asset.value);
      else if (kind.value === 'number') fields.chosen_number = form.elements.asset.value;
      else fields.premium_days = Number(form.elements.days.value);
      await api.studioMarketCreate(fields);
      info.textContent = 'Лот выставлен.';
      form.elements.price.value = '';
      await reload();
    } catch (error) { info.textContent = error.message; }
    finally { busy = false; if (root.isConnected) drawAsset(); }
  };
  await reload();
}
