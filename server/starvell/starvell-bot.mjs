import { setTimeout as sleep } from 'node:timers/promises';

const START = process.env.STARVELL_ACCEPT_FROM || '';
const acceptedFrom = Date.parse(START);
const stateUrl = process.env.SPOKUM_SUPABASE_URL || 'https://api.spokum.ru';
const sellerSession = process.env.STARVELL_SESSION || '';
const sellerId = process.env.STARVELL_SELLER_ID || '';
const service = process.env.SPOKUM_SUPABASE_SERVICE_KEY || '';
const createdIsPaid = process.env.STARVELL_CREATED_IS_PAID === '1';
const defaultOffers = {
  "3a54511b-c190-4c7d-9015-dfb58f55bcb0": 1,
  "7d1adbce-f0ef-4866-b0ab-a55a2f070078": 2,
  "844436c1-3270-4ee3-98de-69bc22d0cf10": 3,
  "4b8a7a4d-35d7-48f5-9679-1aa6b66e5ee2": 7,
  "57687a1d-0535-4658-9fe5-515ef41d5260": 30,
  "ed93c598-1a01-4211-9bde-89a907a6a130": 90,
  "e3cdba29-6052-4819-a4ca-52580f70d6ee": 180,
  "f433ac85-b532-461d-af32-63aaea7d3694": 365
};
const panel = new Map(Object.entries(process.env.STARVELL_OFFERS ? JSON.parse(process.env.STARVELL_OFFERS) : defaultOffers));
const dry = process.argv.includes('--dry-run');

if (!sellerId || !sellerSession || !Number.isFinite(acceptedFrom) || !panel.size ||
    ![...panel.values()].every((days) => Number.isInteger(days) && days > 0 && days <= 365)) {
  throw new Error('Заполните STARVELL_SELLER_ID, STARVELL_SESSION, STARVELL_ACCEPT_FROM.');
}
if (!/^[\x21-\x7E]+$/.test(sellerSession) || /[;,]/.test(sellerSession)) throw new Error('Неверный формат STARVELL_SESSION.');
if (!dry && !service) throw new Error('Не задан SPOKUM_SUPABASE_SERVICE_KEY.');

function record(data, singular) {
  const enclosed = data?.[singular] ?? data?.data?.[singular] ?? data?.data ?? data;
  return enclosed && !Array.isArray(enclosed) ? enclosed : null;
}

function rows(data, plural) {
  const value = data?.[plural] ?? data?.items ?? data?.data?.[plural] ?? data?.data?.items ?? data?.data ?? data;
  if (!Array.isArray(value)) throw new Error('Starvell вернул неизвестный формат списка ' + plural);
  return value;
}

function id(value) {
  if (typeof value === 'string' && value.trim() && value.length < 160) return value;
  if (Number.isSafeInteger(value) && value > 0) return String(value);
  return '';
}

function identity(value) {
  return id(value?.id ?? value?.userId ?? value?.profileId ?? value?.publicId);
}

async function request(url, options, label, expectJson = true) {
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(label + ' HTTP ' + response.status);
  if (!expectJson || response.status === 204) return null;
  try { return await response.json(); } catch { throw new Error(label + ' вернул ответ без JSON'); }
}

const nextMessageCall = new Map();

async function star(path, body, expectJson = true) {
  if (path === '/messages/list-v2' || path === '/messages/send') {
    const now = Date.now();
    const scheduled = Math.max(now, nextMessageCall.get(path) || 0);
    nextMessageCall.set(path, scheduled + 1100);
    if (scheduled > now) await sleep(scheduled - now);
  }
  return request('https://starvell.com/api' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Cookie: 'session=' + sellerSession, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  }, 'Starvell ' + path.replace(/\/[^/]+$/, '/…'), expectJson);
}

function db(action, input = {}) {
  return request(stateUrl.replace(/\/$/, '') + '/rest/v1/rpc/starvell_bot', {
    method: 'POST',
    headers: { apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, input })
  }, 'Supabase ' + action);
}

async function authenticate() {
  const me = record(await star('/profiles/me'), 'profile');
  if (me?.isImitated || identity(me?.user ?? me) !== sellerId) throw new Error('Сессия не соответствует профилю продавца.');
}

const pathId = encodeURIComponent;
const orderId = (row) => id(row?.id ?? row?.orderId ?? row?.publicId);
const stamp = (value) => typeof value === 'number'
  ? (value > 1e11 ? value : value * 1000)
  : Date.parse(value || '');

let openChatCache = [];
let openChatTime = 0;
async function buyerChat(buyer, seller) {
  if (!buyer || seller !== sellerId || buyer === seller) return '';
  if (Date.now() - openChatTime >= 20000) {
    const open = [];
    for (let offset = 0; offset <= 600; offset += 50) {
      const page = rows(await star('/chats/list-open-order', { limit: 50, offset }), 'chats');
      open.push(...page);
      if (page.length < 50) break;
    }
    openChatCache = open;
    openChatTime = Date.now();
  }
  const matches = openChatCache.filter((chat) => {
    const members = Array.isArray(chat.participants) ? chat.participants.map(identity) : [];
    return members.length === 2 && members.includes(seller) && members.includes(buyer);
  });
  const ids = [...new Set(matches.map((chat) => id(chat.id ?? chat.chatId)).filter(Boolean))];
  return ids.length === 1 ? ids[0] : '';
}

async function loadOrder(key, { resolveChat = true } = {}) {
  const order = record(await star('/orders/' + pathId(key)), 'order');
  if (!order || orderId(order) !== key) throw new Error('Не удалось сверить ID заказа Starvell.');
  const seller = id(order.sellerId ?? order.sellerUserId) || identity(order.seller);
  const buyer = id(order.buyerId ?? order.buyerUserId) || identity(order.buyer);
  const directChat = id(order.chatId ?? order.chatPublicId) || identity(order.chat);
  const offer = id(order.offerPublicId ?? order.offerId ?? order.offerSnapshot?.offerPublicId ??
    order.offer?.publicId ?? order.offer?.id);
  const status = String(order.status || '').toUpperCase();
  const paymentStatus = String(order.paymentStatus ?? order.payment?.status ?? '').toUpperCase();
  const paidTime = stamp(order.paidAt ?? order.payment?.paidAt);
  const opened = stamp(order.createdAt ?? order.paidAt);
  const quantity = Number(order.quantity ?? order.amountOfItems ?? 1);
  const days = panel.get(offer) * quantity;
  // A contradictory payment state takes precedence over a historical paidAt.
  const paid = paymentStatus ? ['PAID', 'SUCCEEDED', 'CAPTURED'].includes(paymentStatus)
    : Number.isFinite(paidTime) || (createdIsPaid && status === 'CREATED');
  const eligible = status === 'CREATED' && paid && seller === sellerId && !!buyer && buyer !== seller &&
    panel.has(offer) && Number.isInteger(quantity) && quantity > 0 &&
    Number.isInteger(days) && days > 0 && days <= 365 && opened >= acceptedFrom && opened <= Date.now() + 30000;
  const chat = eligible && resolveChat ? (directChat || await buyerChat(buyer, seller)) : '';
  const sellerCompleted = order.isSellerCompleted === true || Number.isFinite(stamp(order.sellerCompletedAt));
  return {
    order_id: key, offer_id: offer, buyer_id: buyer, seller_id: seller, chat_id: chat, days,
    opened_at: Number.isFinite(opened) ? new Date(opened).toISOString() : '',
    status, eligible, seller_completed: sellerCompleted, valid: eligible && !!chat
  };
}

function message(row) {
  return {
    id: id(row?.id ?? row?.messageId ?? row?.publicId),
    author: id(row?.authorId ?? row?.senderId ?? row?.userId) || identity(row?.author ?? row?.sender ?? row?.user),
    text: typeof (row?.content ?? row?.text) === 'string' ? (row.content ?? row.text) : '',
    at: stamp(row?.createdAt),
    replyTo: id(row?.replyToMessageId ?? row?.replyTo?.id)
  };
}

async function messages(item, after = '') {
  const result = await star('/messages/list-v2', {
    chatId: item.chat_id, limit: 50, ...(after ? { afterId: after } : {})
  });
  return rows(result, 'messages').map(message)
    .filter((entry) => entry.id && entry.author && Number.isFinite(entry.at))
    .sort((a, b) => a.at - b.at);
}

function change(item, action, extra = {}) {
  return db(action, { order_id: item.order_id, version: item.version, ...extra });
}

function sameOrder(item, order) {
  return order.valid && item.offer_id === order.offer_id && item.buyer_id === order.buyer_id &&
    item.chat_id === order.chat_id && item.days === order.days;
}

async function completeOrder(item) {
  const order = await loadOrder(item.order_id, { resolveChat: false });
  if (order.seller_id !== sellerId || order.buyer_id !== item.buyer_id || order.offer_id !== item.offer_id) {
    throw new Error('Не удалось сверить участников и лот для отметки выполнения.');
  }
  if (!order.seller_completed && !['COMPLETED', 'REFUND', 'FAILED'].includes(order.status)) {
    if (!order.eligible || order.days !== item.days) {
      throw new Error('Заказ не подходит для отметки выполнения.');
    }
    await star('/orders/' + pathId(item.order_id) + '/mark-seller-completed', {}, false);
  }
  return change(item, 'finish_completion');
}

async function recordDelivery(item, messageId) {
  const updated = await change(item, 'delivered', { message_id: messageId });
  if (updated?.completion_pending) await completeOrder(updated);
}

async function deliver(item) {
  const { text, queued_at: queuedAt, reply_to: replyTo } = item.pending;
  // Reconcile an earlier send before retrying an ambiguous network result.
  if (item.pending.attempt_at) {
    const confirmed = (await messages(item)).find((entry) => entry.author === sellerId &&
      entry.at >= stamp(item.pending.attempt_at) - 5000 && entry.at >= stamp(queuedAt) - 5000 &&
      entry.text === text && (!replyTo || !entry.replyTo || entry.replyTo === replyTo));
    if (confirmed) return recordDelivery(item, confirmed.id);
  }
  const attempt = await change(item, 'start_delivery');
  if (!attempt) return;
  const reply = record(await star('/messages/send', {
    chatId: item.chat_id, content: text, ...(replyTo ? {replyToMessageId: replyTo} : {})
  }), 'message');
  const sent = message(reply);
  if (sent.id && sent.author === sellerId && sent.text === text) {
    await recordDelivery(attempt, sent.id);
  }
}

async function advance(item, action, input) {
  const updated = await change(item, action, input);
  if (updated?.pending) await deliver(updated);
}

async function handle(item) {
  if (item.stage === 'granted') {
    if (item.pending) return deliver(item);
    if (item.completion_pending) return completeOrder(item);
    return;
  }
  const order = await loadOrder(item.order_id);
  if (['COMPLETED', 'REFUND', 'FAILED'].includes(order.status)) return change(item, 'close');
  if (!sameOrder(item, order)) return;
  if (item.pending) return deliver(item);
  if (!item.cursor) return;
  const replies = await messages(item, item.cursor);
  const first = replies.find((entry) => entry.author === item.buyer_id && entry.at >= stamp(item.opened_at) && entry.id !== item.cursor);
  if (!first) return;
  const input = { message_id: first.id, buyer_id: item.buyer_id };
  const clean = first.text.trim();
  if (clean.toLowerCase() === '!верно') {
    if (item.stage === 'confirm') await advance(item, 'confirm', input);
    else await change(item, 'cursor', input);
    return;
  }
  const username = /^@?[a-zA-Z0-9_]{3,20}$/.test(clean) ? clean.replace(/^@/, '').toLowerCase() : '';
  if (item.stage === 'username' || username) await advance(item, 'username', {...input, username});
  else await change(item, 'cursor', input);
}

let offset = 0;
async function discover(known) {
  const chunk = 20;
  const answer = await star('/orders/list', { filter: { userType: 'seller', status: 'CREATED' }, limit: chunk, offset });
  const orders = rows(answer, 'orders');
  offset = orders.length < chunk ? 0 : offset + chunk;
  if (!dry && orders.length) {
    const seen = await db('seen', { ids: orders.map(orderId).filter(Boolean) });
    if (!Array.isArray(seen)) throw new Error('Supabase: неверный формат списка обработанных заказов.');
    for (const key of seen) known.add(key);
  }
  for (const raw of orders) {
    const key = orderId(raw);
    if (!key || known.has(key)) continue;
    const listedOffer = id(raw.offerPublicId ?? raw.offerId ?? raw.offer?.publicId ?? raw.offer?.id);
    if (listedOffer && !panel.has(listedOffer)) continue;
    const order = await loadOrder(key);
    if (dry) {
      // Only show presence or absence of required fields. Do not output buyer IDs, chat IDs or payment data.
      console.log('Starvell: поля заказа', {
        offerConfigured: panel.has(order.offer_id), hasBuyer: !!order.buyer_id,
        hasChat: !!order.chat_id, hasTimestamp: !!order.opened_at, ready: order.valid
      });
    } else if (order.valid) {
      const enrolled = await db('enroll', order);
      if (enrolled?.pending) await deliver(enrolled);
    }
  }
  return orders.length;
}

await authenticate();
if (dry) {
  console.log('Starvell: сессия продавца подтверждена.');
  console.log('Starvell: открытых заказов на странице: ' + await discover(new Set()));
} else {
  let round = 0;
  const pollMs = 5000;
  const discoverMs = 10000;
  let delay = pollMs;
  let nextDiscovery = 0;
  while (true) {
    try {
      const current = await db('list');
      if (!Array.isArray(current)) throw new Error('Supabase: неверный формат очереди.');
      if (current.length) {
        const batch = Math.min(12, current.length);
        for (let index = 0; index < batch; index++) {
          const item = current[(round + index) % current.length];
          try { await handle(item); }
          catch (error) {
            if (/\bHTTP (?:401|403|429)\b/.test(error.message)) throw error;
            console.error('Starvell: обработка отложена.', error.message);
          }
        }
        round = (round + batch) % current.length;
      }
      if (Date.now() >= nextDiscovery) {
        await discover(new Set(current.map((item) => item.order_id)));
        nextDiscovery = Date.now() + discoverMs;
      }
      delay = pollMs;
    } catch (error) {
      console.error('Starvell: пауза.', error.message);
      delay = Math.min(Math.max(15000, delay * 2), 300000);
    }
    await sleep(delay);
  }
}
