const cardValues = [1, 2, 3, 4, 5];

const cardFacePools = {
  1: [
    { id: 'Ram-x1', name: '大角天使', amount: 1, art: 'source' },
    { id: 'Mudflow-x2', name: '浊流天使', amount: 2, art: 'source' },
    { id: 'Firemist-Originium-Slug-x2', name: '火雾源石虫', amount: 2, art: 'source' },
  ],
  2: [
    { id: 'Hedron-x2', name: '晶锥天使', amount: 2, art: 'source' },
    { id: 'Archer-x2', name: '穿林箭', amount: 2, art: 'enemy' },
    { id: 'Waterlamp-x2', name: '水灯虫', amount: 2, art: 'wild' },
  ],
  3: [
    { id: 'Prism-x2', name: '棱镜天使', amount: 2, art: 'source' },
    { id: 'Heavy-Ram-x1', name: '刚角天使', amount: 1, art: 'source' },
    { id: 'Vanguard-x2', name: '碾骨先锋', amount: 2, art: 'enemy' },
  ],
  4: [
    { id: 'Arsonist-x1', name: '碾骨清道夫', amount: 1, art: 'enemy' },
    { id: 'Pyromancer-x1', name: '碾骨焰术师', amount: 1, art: 'enemy' },
    { id: 'Elite-Executioner-x1', name: '精锐行刑人', amount: 1, art: 'enemy' },
    { id: 'Tunneling-Nidwyrm-x1', name: '潜地虬兽', amount: 1, art: 'wild' },
  ],
  5: [
    { id: 'Siegeknuckles-x1', name: '碾骨破城者', amount: 1, art: 'enemy' },
    { id: 'Effigy-x1', name: '肖像天使', amount: 1, art: 'source' },
    { id: 'Ripptusk-x2', name: '碾骨撕裂牙兽', amount: 2, art: 'enemy'},
    { id: 'Ballista-x1', name: '碾骨射手', amount: 1, art: 'enemy'},
  ],
};

const simulator = {
  status: 'idle',
  drawnCards: [],
  nextCardId: 1,
};

function clampInteger(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.floor(number));
}

function randomItem(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function createDrawnCard(value, faceId = null) {
  const faces = cardFacePools[value] || [];
  const face = faces.find((item) => item.id === faceId) || randomItem(faces) || {
    id: `value-${value}`,
    name: `${value}点铭牌`,
    amount: value,
    art: 'other',
  };
  return {
    uid: simulator.nextCardId++,
    value,
    faceId: face.id,
    name: face.name,
    amount: face.amount,
    art: face.art,
  };
}

function encodeDrawnCards(cards) {
  return cards.map((card) => card.faceId ? `${card.value}:${card.faceId}` : String(card.value)).join(',');
}

function parseDrawnCards(raw) {
  const text = raw.trim();
  if (!text) return [];
  return text.split(/[，,\s]+/).filter(Boolean).map((part) => {
    const [valueText, faceId] = part.split(':');
    const value = Number(valueText);
    if (!Number.isInteger(value) || value < 1 || value > 5) {
      throw new Error(`已抽序列里只能包含 1~5 的整数，发现：${part}`);
    }
    return createDrawnCard(value, faceId || null);
  });
}

function syncStateFromInput() {
  simulator.drawnCards = parseDrawnCards(document.getElementById('drawn').value);
}

function syncInputFromState() {
  document.getElementById('drawn').value = encodeDrawnCards(simulator.drawnCards);
}

function transition(nextStatus, payload = {}) {
  simulator.status = nextStatus;
  if (nextStatus === 'append') {
    simulator.drawnCards.push(createDrawnCard(payload.value, payload.faceId || null));
    syncInputFromState();
    calculate();
    return;
  }
  if (nextStatus === 'undo') {
    syncStateFromInput();
    simulator.drawnCards.pop();
    syncInputFromState();
    calculate();
    return;
  }
  if (nextStatus === 'clear') {
    simulator.drawnCards = [];
    syncInputFromState();
    calculate();
    return;
  }
  if (nextStatus === 'manual-sync') {
    calculate();
  }
}

function scoreTotal(total, carryPenalty) {
  const effective = total % 11;
  const carries = Math.floor(total / 11);
  return { total, effective, carries, round: carries + 1, score: effective - carries * carryPenalty };
}

function stateKey(counts, total, drawsUsed, maxDraws, carryPenalty) {
  return `${counts.join(',')}|${total}|${drawsUsed}|${maxDraws}|${carryPenalty}`;
}

function solveOptimalState(counts, total, drawsUsed, maxDraws, carryPenalty, memo) {
  const key = stateKey(counts, total, drawsUsed, maxDraws, carryPenalty);
  if (memo.has(key)) return memo.get(key);
  const stop = scoreTotal(total, carryPenalty);
  const cardsLeft = counts.reduce((sum, count) => sum + count, 0);
  const drawsLeft = maxDraws - drawsUsed;
  if (drawsLeft <= 0 || cardsLeft <= 0) {
    const terminal = { bestValue: stop.score, stopValue: stop.score, continueValue: null, shouldDraw: false, outcomes: [] };
    memo.set(key, terminal);
    return terminal;
  }
  const outcomes = [];
  let continueValue = 0;
  for (const value of cardValues) {
    const index = value - 1;
    const count = counts[index];
    if (count <= 0) continue;
    const nextCounts = counts.slice();
    nextCounts[index] -= 1;
    const nextTotal = total + value;
    const nextState = solveOptimalState(nextCounts, nextTotal, drawsUsed + 1, maxDraws, carryPenalty, memo);
    const immediate = scoreTotal(nextTotal, carryPenalty);
    const probability = count / cardsLeft;
    const causedCarry = Math.floor(nextTotal / 11) > Math.floor(total / 11);
    continueValue += probability * nextState.bestValue;
    outcomes.push({ value, count, probability, effective: immediate.effective, round: immediate.round, immediateScore: immediate.score, optimalValue: nextState.bestValue, nextAction: nextState.shouldDraw ? '继续' : '停牌', causedCarry });
  }
  const shouldDraw = continueValue > stop.score;
  const solved = { bestValue: Math.max(stop.score, continueValue), stopValue: stop.score, continueValue, shouldDraw, outcomes };
  memo.set(key, solved);
  return solved;
}

function riskSummary(outcomes, stopValue) {
  let carryRisk = 0, dropRisk = 0, zeroRisk = 0, perfectChance = 0;
  for (const outcome of outcomes) {
    if (outcome.causedCarry) carryRisk += outcome.probability;
    if (outcome.immediateScore < stopValue) dropRisk += outcome.probability;
    if (outcome.effective === 0) zeroRisk += outcome.probability;
    if (outcome.effective === 10) perfectChance += outcome.probability;
  }
  return { carryRisk, dropRisk, zeroRisk, perfectChance };
}

function formatPercent(value) { return `${(value * 100).toFixed(1)}%`; }
function formatNumber(value) { return value === null || value === undefined ? '-' : Number(value).toFixed(3).replace(/\.000$/, ''); }

function tagClass(outcome, stopValue) {
  if (outcome.effective === 10 && !outcome.causedCarry) return 'good';
  if (outcome.causedCarry || outcome.immediateScore < stopValue) return 'bad';
  if (outcome.effective >= 8) return 'good';
  if (outcome.effective >= 5) return 'warn';
  return 'neutral';
}

function tagText(outcome, stopValue) {
  if (outcome.effective === 10 && !outcome.causedCarry) return '最佳命中';
  if (outcome.causedCarry) return '计数进位';
  if (outcome.immediateScore < stopValue) return '战力下降';
  if (outcome.effective >= 8) return '接近目标';
  return '普通结果';
}

function readInputs() {
  const counts = cardValues.map((value) => clampInteger(document.getElementById(`count${value}`).value, 0));
  const maxDraws = clampInteger(document.getElementById('maxDraws').value, 5);
  const carryPenalty = Math.max(0, Number(document.getElementById('carryPenalty').value) || 0);
  const epsilon = Math.max(0, Number(document.getElementById('epsilon').value) || 0);
  syncStateFromInput();
  const drawn = simulator.drawnCards;
  if (maxDraws < 1) throw new Error('最多抽卡次数至少为 1。');
  if (drawn.length > maxDraws) throw new Error(`已抽 ${drawn.length} 张，超过最多抽卡次数 ${maxDraws}。`);
  const remainingCounts = counts.slice();
  for (const card of drawn) {
    remainingCounts[card.value - 1] -= 1;
    if (remainingCounts[card.value - 1] < 0) throw new Error(`${card.value} 点铭牌的已抽数量超过了牌库总量。`);
  }
  return { counts: remainingCounts, maxDraws, carryPenalty, epsilon, drawn, total: drawn.reduce((sum, card) => sum + card.value, 0) };
}

function renderSlots(drawn, maxDraws) {
  const slots = document.getElementById('slots');
  const cells = [];
  for (let index = 0; index < maxDraws; index += 1) {
    const card = drawn[index];
    if (card) {
      const rings = Array.from({ length: card.value }, (_, pipIndex) => `<span class="ring ${pipIndex === Math.floor(card.value / 2) ? 'hot' : ''}"></span>`).join('');
      cells.push(`<div class="card-slot"><article class="card"><div class="card-value">${card.value}</div><div class="card-art ${card.art}"></div><div class="rings">${rings}</div><div class="card-name"><small>Lv.60</small>${card.name}×${card.amount}</div></article></div>`);
    } else {
      cells.push('<div class="card-slot empty"><div class="empty-card"><div class="empty-mark">發<br><small>■ 000000</small></div></div></div>');
    }
  }
  slots.innerHTML = cells.join('');
}

function renderTrack(effective) {
  document.getElementById('track').innerHTML = Array.from({ length: 11 }, (_, value) => `<div class="tick ${value === effective ? 'active' : ''}">${value}</div>`).join('');
}

function renderDeck(counts, cardsLeft, locked = false) {
  document.getElementById('deckTotal').textContent = locked ? `${cardsLeft} 张 · 已锁定` : `${cardsLeft} 张`;
  document.getElementById('deckList').innerHTML = cardValues.map((value) => {
    const count = counts[value - 1];
    const pips = Array.from({ length: value }, (_, index) => `<span class="pip ${index === Math.floor(value / 2) ? 'hot' : ''}"></span>`).join('');
    return `<button class="deck-card" type="button" data-draw="${value}" ${count <= 0 || locked ? 'disabled' : ''}><span class="pips">${pips}</span><b>×${value}</b><strong>${count}</strong></button>`;
  }).join('');
}

function renderOutcomes(outcomes, stopValue) {
  if (!outcomes.length) return '<p class="small">没有可继续抽取的铭牌。</p>';
  return `<table><thead><tr><th>铭牌</th><th>概率</th><th>抽后战力</th><th>轮次</th><th>即时态势</th><th>后续最优</th><th>系统标记</th></tr></thead><tbody>${outcomes.map((outcome) => `<tr><td>×${outcome.value}（${outcome.count}张）</td><td>${formatPercent(outcome.probability)}</td><td>${outcome.effective} / 10</td><td>第 ${outcome.round} 轮</td><td>${formatNumber(outcome.immediateScore)}</td><td>${formatNumber(outcome.optimalValue)} · ${outcome.nextAction}</td><td><span class="tag ${tagClass(outcome, stopValue)}">${tagText(outcome, stopValue)}</span></td></tr>`).join('')}</tbody></table>`;
}

function updateVisualState(current, adviceClass, done) {
  const battlefield = document.getElementById('battlefield');
  const drawButton = document.getElementById('calculateBtn');
  const stopButton = document.getElementById('clearBtn');
  const toast = document.getElementById('stateToast');
  const isPerfect = current.effective === 10;
  const isPenalty = current.carries > 0 && current.effective < 10;
  battlefield.classList.toggle('state-perfect', isPerfect);
  battlefield.classList.toggle('state-penalty', isPenalty);
  drawButton.classList.toggle('is-recommended', adviceClass === 'keep' && !done);
  stopButton.classList.toggle('is-recommended', (adviceClass === 'stop' && !done) || isPerfect);
  drawButton.classList.toggle('is-muted', adviceClass === 'stop' || done || isPerfect);
  stopButton.classList.toggle('is-muted', adviceClass === 'keep' && !isPerfect);
  toast.className = 'state-toast';
  if (isPerfect) {
    toast.textContent = '战力点之和达到最高';
    toast.classList.add('show', 'perfect');
  } else if (isPenalty) {
    toast.textContent = '数据溢出，开启惩罚';
    toast.classList.add('show', 'penalty');
  } else if (adviceClass === 'keep' && !done) {
    toast.textContent = '系统建议继续抽取';
    toast.classList.add('show', 'perfect');
  } else if (adviceClass === 'stop') {
    toast.textContent = '系统建议停手结算';
    toast.classList.add('show');
  }
}

function calculate() {
  const error = document.getElementById('error');
  const result = document.getElementById('result');
  const recommend = document.getElementById('recommend');
  const reason = document.getElementById('reason');
  error.style.display = 'none';
  error.textContent = '';
  try {
    const input = readInputs();
    const memo = new Map();
    const current = scoreTotal(input.total, input.carryPenalty);
    const solved = solveOptimalState(input.counts, input.total, input.drawn.length, input.maxDraws, input.carryPenalty, memo);
    const risks = riskSummary(solved.outcomes, solved.stopValue);
    const cardsLeft = input.counts.reduce((sum, count) => sum + count, 0);
    const drawsLeft = input.maxDraws - input.drawn.length;
    const edge = solved.continueValue === null ? 0 : solved.continueValue - solved.stopValue;
    const recommendDraw = solved.continueValue !== null && edge > input.epsilon;
    const done = drawsLeft <= 0 || cardsLeft <= 0;
    const adviceText = done ? '演算结束：已无抽取空间' : (recommendDraw ? '系统建议：抽取铭牌' : '系统建议：停手结算');
    const adviceClass = done ? 'done' : (recommendDraw ? 'keep' : 'stop');
    const adviceReason = solved.continueValue === null ? '已经达到抽取上限，或铭牌库没有剩余铭牌。' : `抽取期望 ${formatNumber(solved.continueValue)} / 停手评分 ${formatNumber(solved.stopValue)} / 优势差 ${formatNumber(edge)}。`;

    renderSlots(input.drawn, input.maxDraws);
    renderTrack(current.effective);
    renderDeck(input.counts, cardsLeft, drawsLeft <= 0);
    document.getElementById('trackCaption').textContent = `第 ${current.round} 轮 · 累计 ${current.total} · 惩罚等级 ${current.carries}`;
    recommend.className = `recommend ${adviceClass}`;
    recommend.textContent = adviceText;
    reason.textContent = adviceReason;
    updateVisualState(current, adviceClass, done);

    result.innerHTML = `
      <div class="status-grid">
        <div class="metric"><span>累计点数</span><strong>${current.total}</strong></div>
        <div class="metric"><span>战力点</span><strong>${current.effective}/10</strong></div>
        <div class="metric"><span>当前轮次</span><strong>第 ${current.round} 轮</strong></div>
        <div class="metric"><span>停手评分</span><strong>${formatNumber(solved.stopValue)}</strong></div>
      </div>
      <div class="risk-grid">
        <div class="risk"><span>进位风险</span><b>${formatPercent(risks.carryRisk)}</b></div>
        <div class="risk"><span>战力下降</span><b>${formatPercent(risks.dropRisk)}</b></div>
        <div class="risk"><span>归零风险</span><b>${formatPercent(risks.zeroRisk)}</b></div>
        <div class="risk"><span>满分机会</span><b>${formatPercent(risks.perfectChance)}</b></div>
      </div>
      <h3>下一张铭牌预演</h3>
      ${renderOutcomes(solved.outcomes, solved.stopValue)}
    `;
  } catch (err) {
    result.innerHTML = '';
    renderSlots([], clampInteger(document.getElementById('maxDraws').value, 5));
    renderTrack(0);
    renderDeck([0, 0, 0, 0, 0], 0);
    recommend.className = 'recommend done';
    recommend.textContent = '演算参数异常';
    reason.textContent = err.message;
    updateVisualState(scoreTotal(0, 0), 'done', true);
    error.textContent = err.message;
    error.style.display = 'block';
  }
}

function appendDraw(value) {
  let currentState;
  try {
    currentState = readInputs();
  } catch (err) {
    calculate();
    return false;
  }

  if (currentState.drawn.length >= currentState.maxDraws) {
    showDrawError(`已经达到最多抽取次数 ${currentState.maxDraws}，右侧铭牌库已锁定。`);
    return false;
  }
  if (currentState.counts[value - 1] <= 0) {
    showDrawError(`${value} 点铭牌已经没有剩余，无法继续抽取。`);
    return false;
  }

  transition('append', { value });
  return true;
}

function showDrawError(message) {
  const error = document.getElementById('error');
  error.textContent = message;
  error.style.display = 'block';
  document.getElementById('recommend').className = 'recommend done';
  document.getElementById('recommend').textContent = '无法抽取铭牌';
  document.getElementById('reason').textContent = message;
}

function randomDraw() {
  let input;
  try {
    input = readInputs();
  } catch (err) {
    calculate();
    return;
  }

  const drawsLeft = input.maxDraws - input.drawn.length;
  const cardsLeft = input.counts.reduce((sum, count) => sum + count, 0);
  if (drawsLeft <= 0) {
    showDrawError(`已经达到最多抽取次数 ${input.maxDraws}，无法继续随机抽取。`);
    return;
  }
  if (cardsLeft <= 0) {
    showDrawError('铭牌库已经没有剩余铭牌，无法继续随机抽取。');
    return;
  }

  let roll = Math.random() * cardsLeft;
  for (const value of cardValues) {
    roll -= input.counts[value - 1];
    if (roll < 0) {
      appendDraw(value);
      return;
    }
  }
}

const helpModal = document.getElementById('helpModal');
function setHelpOpen(open) {
  helpModal.classList.toggle('open', open);
  helpModal.setAttribute('aria-hidden', open ? 'false' : 'true');
}
document.getElementById('helpBtn').addEventListener('click', () => setHelpOpen(true));
document.getElementById('helpClose').addEventListener('click', () => setHelpOpen(false));
helpModal.addEventListener('click', (event) => {
  if (event.target === helpModal) setHelpOpen(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') setHelpOpen(false);
});

document.getElementById('calculateBtn').addEventListener('click', randomDraw);
document.getElementById('exampleBtn').addEventListener('click', () => {
  document.getElementById('count1').value = 5;
  document.getElementById('count2').value = 5;
  document.getElementById('count3').value = 5;
  document.getElementById('count4').value = 8;
  document.getElementById('count5').value = 6;
  document.getElementById('maxDraws').value = 5;
  simulator.drawnCards = [createDrawnCard(5, 'bone-beast-x2'), createDrawnCard(1, 'originium-slug-x2'), createDrawnCard(3, 'bone-vanguard-x2')];
  syncInputFromState();
  document.getElementById('carryPenalty').value = 2;
  document.getElementById('epsilon').value = 0.05;
  calculate();
});
document.getElementById('clearBtn').addEventListener('click', () => transition('clear'));
document.getElementById('resetBtn').addEventListener('click', () => transition('clear'));
document.getElementById('undoBtn').addEventListener('click', () => transition('undo'));
document.getElementById('deckList').addEventListener('click', (event) => {
  const button = event.target.closest('[data-draw]');
  if (!button || button.disabled) return;
  appendDraw(Number(button.dataset.draw));
});
for (const input of document.querySelectorAll('input')) input.addEventListener('change', () => transition('manual-sync'));
calculate();
