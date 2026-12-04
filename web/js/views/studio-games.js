import { el } from '../util.js';
import { start3D } from './studio-3d.js?v=market6';

const games = [
  { id: 'garden', name: 'Кристальный сад 3D', rules: 'Найди пять кристаллов среди каменных стен.', art: 'garden', unit: 'кристаллов', high: true, play: (board,say,score) => start3D(board,'garden',say,score) },
  { id: 'runner', name: 'Неоновый тоннель 3D', rules: 'Перестраивайся между дорожками и обходи препятствия.', art: 'runner', unit: 'препятствий', high: true, play: (board,say,score) => start3D(board,'runner',say,score) },
  { id: 'slide', name: 'Квадраты', rules: 'Собери числа по порядку, сдвигая плитки в пустую клетку.', art: 'pairs', unit: 'ходов', play: slide },
  { id: 'sequence', name: 'Эхо', rules: 'Повтори последовательность, которая растёт с каждым раундом.', art: 'lights', unit: 'раундов', high: true, play: sequence },
  { id: 'reaction', name: 'Маяк', rules: 'Нажми сразу после смены сигнала.', art: 'orbit', unit: 'мс', play: reaction },
  { id: 'pairs', name: 'Пары', rules: 'Найди 8 пар за минимум ходов.', art: 'pairs', unit: 'ходов', play: pairs },
  { id: 'lights', name: 'Светлячки', rules: 'Погаси все клетки. Нажатие меняет свет в соседних клетках.', art: 'lights', unit: 'ходов', play: lights },
  { id: 'orbit', name: 'Орбита', rules: 'Останови метку в зелёной зоне пять раз подряд.', art: 'orbit', unit: 'попаданий', high: true, play: orbit }
];

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function scoreKey(id, game) { return `spokum.studio.games.${id}.${game}`; }
function best(id, game) {
  try { return Number(localStorage.getItem(scoreKey(id, game))) || 0; } catch { return 0; }
}
function record(id, game, score) {
  const previous = best(id, game);
  if (!score || (previous && (games.find(({id}) => id === game)?.high ? score <= previous : score >= previous))) return;
  try { localStorage.setItem(scoreKey(id, game), String(score)); } catch {}
}

export function render(root, user) {
  const catalog = () => {
    root.innerHTML = `<div class="topbar"><div><h1>Игры</h1></div></div><div class="recode-games"></div>`;
    const list = root.querySelector('.recode-games');
    for (const game of games) {
      const score = best(user.id, game.id);
      const button = el(`<button class="recode-game" type="button">
        <span class="recode-game-art art-${game.art}" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <span class="recode-game-text"><strong>${game.name}</strong><span>${game.rules}</span>
        ${score ? `<small>Рекорд: ${score} ${game.unit}</small>` : ''}</span>
      </button>`);
      button.onclick = () => start(game);
      list.append(button);
    }
  };
  function start(game) {
    root.innerHTML = `<div class="topbar"><div><h1>${game.name}</h1></div><button class="btn" type="button" data-catalog>К играм</button></div>
      <section class="recode-game-room" data-game="${game.id}" aria-label="${game.name}">
        <p>${game.rules}</p><div data-board></div>
        <p data-status role="status"></p><button class="btn" type="button" data-restart>Начать заново</button>
      </section>`;
    root.querySelector('[data-catalog]').onclick = catalog;
    root.querySelector('[data-restart]').onclick = () => start(game);
    const board = root.querySelector('[data-board]');
    const status = root.querySelector('[data-status]');
    game.play(board, (text) => { status.textContent = text; }, (score) => record(user.id, game.id, score));
  }
  catalog();
}

function pairs(board, say, finish) {
  const symbols = ['●', '◆', '▲', '✦', '☾', '✚', '■', '✿'];
  const deck = shuffle([...symbols, ...symbols]);
  const grid = el('<div class="recode-puzzle pairs-grid" role="group" aria-label="Карточки"></div>');
  let first = null, moves = 0, found = 0, waiting = false;
  function hide(button) {
    button.textContent = '·';
    button.dataset.open = 'false';
    button.setAttribute('aria-label', 'Закрытая карточка ' + button.dataset.index);
  }
  deck.forEach((symbol, index) => {
    const button = el(`<button type="button" data-index="${index + 1}" data-shape="${symbols.indexOf(symbol)}"></button>`);
    hide(button);
    button.onclick = () => {
      if (waiting || button === first || button.disabled) return;
      button.textContent = symbol;
      button.dataset.open = 'true';
      button.setAttribute('aria-label', 'Открыта карточка ' + symbol);
      if (!first) { first = button; return; }
      const other = first;
      first = null;
      moves++;
      if (other.textContent === symbol) {
        other.disabled = button.disabled = true;
        found++;
        if (found === 8) {
          say('Все пары найдены. Ходов: ' + moves);
          finish(moves);
        } else say(`Найдено пар: ${found} из 8. Ходов: ${moves}`);
        return;
      }
      waiting = true;
      say(`Пара не совпала. Ходов: ${moves}`);
      setTimeout(() => { hide(button); hide(other); waiting = false; }, 600);
    };
    grid.append(button);
  });
  board.append(grid);
  say('Найдено пар: 0 из 8');
}

function lights(board, say, finish) {
  const size = 5;
  const cells = Array(size * size).fill(false);
  function toggle(index) {
    const row = Math.floor(index / size);
    const column = index % size;
    for (const [dx, dy] of [[0,0], [0,1], [0,-1], [1,0], [-1,0]]) {
      const x = column + dx, y = row + dy;
      if (x >= 0 && x < size && y >= 0 && y < size) cells[y * size + x] = !cells[y * size + x];
    }
  }
  do { shuffle([...cells.keys()]).slice(0, 6).forEach(toggle); } while (!cells.some(Boolean));
  const grid = el('<div class="recode-puzzle lights-grid" role="group" aria-label="Поле светлячков"></div>');
  let moves = 0;
  function paint() {
    const remaining = cells.filter(Boolean).length;
    [...grid.children].forEach((cell, index) => {
      cell.setAttribute('aria-pressed', String(cells[index]));
      cell.textContent = cells[index] ? '✦' : '·';
      cell.disabled = remaining === 0;
    });
    say(remaining ? `Горят: ${remaining}. Ходов: ${moves}` : `Поле погашено. Ходов: ${moves}`);
    if (!remaining) finish(moves);
  }
  cells.forEach((_, index) => {
    const cell = el(`<button type="button" aria-label="Строка ${Math.floor(index / size) + 1}, клетка ${index % size + 1}"></button>`);
    cell.onclick = () => { toggle(index); moves++; paint(); };
    grid.append(cell);
  });
  board.append(grid);
  paint();
}

function orbit(board, say, finish) {
  const play = el(`<div class="recode-orbit">
    <div class="orbit-ring" aria-hidden="true"><div class="orbit-target"></div><div class="orbit-hand"><i></i></div></div>
    <button class="btn btn-primary" type="button">Запустить</button></div>`);
  const ring = play.querySelector('.orbit-ring');
  const hand = play.querySelector('.orbit-hand');
  const trigger = play.querySelector('button');
  let hits = 0, startAt = 0, target = Math.floor(Math.random() * 360), running = false;
  const speed = () => 180 + 40 * hits;
  const angle = (now) => ((now - startAt) * speed() / 1000) % 360;
  function paintTarget() { ring.style.setProperty('--orbit-target', target + 'deg'); }
  function tick(now) {
    if (!running || !board.isConnected) return;
    hand.style.transform = `rotate(${angle(now)}deg)`;
    requestAnimationFrame(tick);
  }
  function launch() {
    trigger.textContent = 'Стоп';
    startAt = performance.now();
    running = true;
    requestAnimationFrame(tick);
  }
  trigger.onclick = () => {
    if (!running) {
      hits = 0;
      say('Попаданий подряд: 0 из 5');
      launch();
      return;
    }
    const value = angle(performance.now());
    const distance = Math.abs((value - target + 540) % 360 - 180);
    if (distance > 27) {
      running = false;
      recordResult();
      say('Промах. Попаданий подряд: ' + hits);
      return;
    }
    hits++;
    finish(hits);
    if (hits === 5) {
      running = false;
      recordResult();
      say('Пять попаданий подряд');
      return;
    }
    target = (target + 95 + Math.floor(Math.random() * 100)) % 360;
    paintTarget();
    startAt = performance.now();
    say(`Попаданий подряд: ${hits} из 5`);
  };
  function recordResult() { trigger.textContent = 'Играть снова'; }
  paintTarget();
  board.append(play);
}

function slide(board, say, finish) {
  const size = 3;
  const tiles = Array.from({length: 9}, (_, i) => (i + 1) % 9);
  let empty = 8, moves = 0, solved = false;
  function neighbors(i) {
    return tiles.map((_,j)=>j).filter(j=>Math.abs(i % size - j % size) + Math.abs(Math.floor(i/size) - Math.floor(j/size)) === 1);
  }
  function move(i) { [tiles[i], tiles[empty]] = [0, tiles[i]]; empty = i; }
  let previous = -1;
  for (let step=0; step<25; step++) {
    const choices = neighbors(empty).filter(i=>i!==previous);
    previous=empty;
    move(choices[Math.floor(Math.random()*choices.length)]);
  }
  const grid = el('<div class="recode-puzzle slide-grid" aria-label="Поле пятнашек"></div>');
  const buttons = tiles.map((_, i) => {
    const button = el('<button type="button"></button>');
    button.onclick = () => {
      if (solved || !neighbors(empty).includes(i)) return;
      move(i);
      moves++;
      solved = tiles.every((value,j)=>value===(j+1)%9);
      paint();
      if (solved) finish(moves);
    };
    grid.append(button);
    return button;
  });
  function paint() {
    buttons.forEach((button,i)=>{
      button.textContent=tiles[i] || '';
      button.disabled=solved || !tiles[i];
      button.setAttribute('aria-label', tiles[i] ? 'Плитка '+tiles[i] : 'Пустая клетка');
    });
    say(solved ? 'Порядок восстановлен. Ходов: '+moves : 'Ходов: '+moves);
  }
  board.append(grid);
  paint();
}

function sequence(board, say, finish) {
  const group = el('<div class="recode-puzzle echo-grid" aria-label="Кнопки последовательности"></div>');
  const start = el('<button class="btn btn-primary" type="button">Начать раунд</button>');
  const values = ['▲','●','◆','✦'];
  const keys = values.map((value,i)=>el(`<button type="button" disabled data-echo="${i}">${value}</button>`));
  group.append(...keys);
  board.append(group,start);
  let order=[], guess=0, accepting=false;
  const pause = (time)=>new Promise(resolve=>setTimeout(resolve,time));
  async function show() {
    accepting=false;
    start.disabled=true;
    keys.forEach(key=>key.disabled=true);
    say('Запомните последовательность.');
    for(const i of order){
      if(!board.isConnected)return;
      keys[i].classList.add('flash');
      say('Сигнал: '+values[i]);
      await pause(390);
      keys[i].classList.remove('flash');
      await pause(140);
    }
    if(!board.isConnected)return;
    guess=0;
    accepting=true;
    keys.forEach(key=>key.disabled=false);
    say('Повторите последовательность.');
  }
  start.onclick=()=>{order.push(Math.floor(Math.random()*4));show();};
  keys.forEach((key,i)=>key.onclick=()=>{
    if(!accepting)return;
    if(order[guess]!==i){
      say('Ошибка. Завершено раундов: '+(order.length-1));
      order=[];
      accepting=false;
      start.disabled=false;
      keys.forEach(item=>item.disabled=true);
      return;
    }
    if(++guess===order.length){
      finish(order.length);
      say('Верно. Завершено раундов: '+order.length);
      accepting=false;
      start.disabled=false;
      keys.forEach(item=>item.disabled=true);
    }
  });
  say('Начните первый раунд.');
}

function reaction(board,say,finish) {
  const button=el('<button class="btn beacon-target" type="button">Начать</button>');
  let waiting=false, signal=0, timer;
  button.onclick=()=>{
    if(signal) {
      const ms=Math.max(1,Math.round(performance.now()-signal));
      signal=0;
      button.dataset.lit='false';
      say('Время реакции: '+ms+' мс');
      finish(ms);
      button.textContent='Ещё раз';
    } else if(waiting) {
      waiting=false;
      clearTimeout(timer);
      say('Рано. Дождитесь сигнала.');
      button.textContent='Ещё раз';
    } else {
      waiting=true;
      button.textContent='Ждите';
      timer=setTimeout(()=>{
        if(!board.isConnected)return;
        waiting=false;
        signal=performance.now();
        button.dataset.lit='true';
        button.textContent='Сейчас!';
      },1100+Math.random()*2400);
    }
  };
  board.append(button);
}
