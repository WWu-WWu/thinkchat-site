'use strict';

const el = id => document.getElementById(id);
const kinds = { human: '疑似真人', bot: '疑似爬虫', unknown: '未确定' };
const numbers = new Intl.NumberFormat('zh-CN');
const time = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});
const date = new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit' });
const emptyQuery = () => ({ page: 1, ip: '', country: '', kind: '', path: '', reveal: false });

let query = emptyQuery();
let paused = null;
let totalPages = 1;
let busy = false;

async function send(payload) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch('/api/admin', {
      method: 'POST',
      mode: 'same-origin',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'X-ThinkChat': 'panel' },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.ok !== true) {
      const error = new Error(data?.error || '服务器未能完成请求，请稍后再试。');
      error.status = response.status;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.status) throw error;
    throw new Error('连接超时或网络不可用，请检查网络后重试。');
  } finally {
    clearTimeout(timer);
  }
}

function setControls() {
  for (const control of document.querySelectorAll('button, input, select')) {
    control.disabled = busy;
  }
  el('change').disabled = busy || paused === null;
  el('country').disabled = busy || el('country').length === 1;
  el('prev').disabled = busy || query.page <= 1;
  el('next').disabled = busy || query.page >= totalPages;
  el('panel').setAttribute('aria-busy', String(busy));
  el('login').setAttribute('aria-busy', String(busy));
}

function setState(value) {
  paused = value;
  el('status').textContent = value === null ? '状态待确认' : value ? '已暂停' : '运行中';
  el('status').className = 'state ' + (value === null ? '' : value ? 'paused' : 'online');
  el('change-label').textContent = value === null ? '网站状态' : value ? '恢复网站' : '暂停网站';
  el('change').className = value === null ? '' : value ? 'primary' : 'warning';
  el('pause').toggleAttribute('hidden', value !== false);
  el('play').toggleAttribute('hidden', value !== true);
}

function updateMask() {
  el('reveal').setAttribute('aria-pressed', String(query.reveal));
  el('reveal-label').textContent = query.reveal ? '隐藏完整 IP' : '显示完整 IP';
  el('slash').toggleAttribute('hidden', query.reveal);
}

function clearRecords() {
  el('rows').replaceChildren();
  el('empty').hidden = true;
  el('count').textContent = '';
  el('pages').textContent = '';
  totalPages = 1;
}

function showLogin(message = '') {
  el('dialog').close();
  el('initial').hidden = true;
  el('logout').hidden = true;
  el('panel').hidden = true;
  el('gate').hidden = false;
  el('login').reset();
  el('filters').reset();
  el('country').length = 1;
  el('login-error').textContent = message;
  el('notice').textContent = '';
  el('updated').textContent = '';
  query = emptyQuery();
  updateMask();
  clearRecords();
  setState(null);
  for (const cell of document.querySelectorAll('dd')) cell.textContent = '';
}

function cell(row, label, value) {
  const td = row.insertCell();
  td.dataset.label = label;
  td.textContent = value ?? '—';
  return td;
}

function recordRow(record) {
  const row = document.createElement('tr');
  const at = new Date(record.at);
  const valid = Number.isFinite(at.getTime());
  const stamp = cell(row, '本地时间', valid ? date.format(at) + ' ' + time.format(at) : '—');
  stamp.className = 'stamp';
  cell(row, 'IP 地址', record.ip).className = 'address';
  cell(row, '国家/地区', record.country || '未知');
  const kind = Object.hasOwn(kinds, record.kind) ? record.kind : 'unknown';
  const marker = document.createElement('span');
  marker.className = kind;
  marker.textContent = kinds[kind];
  cell(row, '分类', '').append(marker);
  cell(row, '浏览器或爬虫', record.agent);
  cell(row, '路径', record.path);
  cell(row, '判断依据', record.reason);
  return row;
}

function updateCountries(countries) {
  const select = el('country');
  const selected = select.selectedOptions[0];
  select.length = 1;
  if (Array.isArray(countries)) {
    for (const { code, name, count } of countries) {
      const option = new Option(name + '（' + numbers.format(count) + '）', code);
      option.dataset.name = name;
      select.add(option);
    }
  }
  // Keep a pending filter selectable even if its last request aged out.
  if (selected?.value) {
    select.value = selected.value;
    if (!select.value) {
      selected.textContent = selected.dataset.name + '（0）';
      select.add(selected);
      select.value = selected.value;
    }
  }
}

async function load(request) {
  const result = await send({ action: 'list', ...request });
  const { stats, records, total, page, pageSize } = result;
  if (!stats || !Array.isArray(records) || typeof result.paused !== 'boolean' ||
      !(pageSize > 0) || !(page >= 1) || !(total >= 0)) {
    throw new Error('未能读取访问记录，请重新刷新。');
  }
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (page > pages && request.page > pages) {
    return load({ ...request, page: pages });
  }
  const rows = records.map(recordRow);
  for (const key of ['all', 'unique', 'human', 'bot', 'unknown']) {
    el(key).textContent = numbers.format(stats[key]);
  }
  query = { ...request, page };
  totalPages = pages;
  setState(result.paused);
  updateMask();
  updateCountries(result.countries);
  el('rows').replaceChildren(...rows);
  el('empty').hidden = rows.length > 0;
  el('empty').textContent = query.ip || query.country || query.path || query.kind
    ? '没有匹配的记录，试试其他条件或重置筛选。'
    : '近 7 日还没有访问记录。';
  el('count').textContent = '共 ' + numbers.format(total) + ' 条';
  el('pages').textContent = page + ' / ' + pages;
  el('updated').textContent = '更新于 ' + time.format(new Date());
  el('initial').hidden = true;
  el('gate').hidden = true;
  el('panel').hidden = false;
  el('logout').hidden = false;
}

async function run(action, operation) {
  if (busy) return;
  busy = true;
  setControls();
  el('login-error').textContent = '';
  el('notice').textContent = '';
  try {
    await operation();
  } catch (error) {
    if (error.status === 401 || el('panel').hidden) {
      const silent = error.status === 401 && (action === 'initial' || action === 'logout');
      showLogin(silent ? '' : error.message);
    } else {
      if (action === 'state') setState(null);
      el('notice').textContent = error.message + (action === 'state' ? ' 请刷新以确认网站状态。' : '');
      if (!el('rows').childElementCount) {
        el('empty').hidden = false;
        el('empty').textContent = '请点上方「刷新」重新获取访问记录。';
      }
    }
  } finally {
    busy = false;
    setControls();
    if (!el('gate').hidden) el('key').focus({ preventScroll: true });
  }
}

el('login').addEventListener('submit', event => {
  event.preventDefault();
  const key = el('key').value;
  el('key').value = '';
  run('login', async () => {
    await send({ action: 'login', key });
    await load(emptyQuery());
  });
});

el('logout').addEventListener('click', () => run('logout', async () => {
  clearRecords();
  query = emptyQuery();
  el('filters').reset();
  updateMask();
  await send({ action: 'logout' });
  showLogin();
}));

el('change').addEventListener('click', () => {
  el('confirm-title').textContent = paused ? '恢复网站访问？' : '暂停网站访问？';
  el('confirm-info').textContent = paused
    ? '确认后，访客可以重新访问 thinkchat.site 的公开页面。管理页 /panel 仍可使用。'
    : '确认后，访客将无法查看 thinkchat.site 的公开页面。你随时可以通过管理页 /panel 恢复网站。';
  el('confirm').textContent = paused ? '确认恢复' : '确认暂停';
  el('confirm').className = paused ? 'primary' : 'warning';
  el('dialog').showModal();
});
el('cancel').addEventListener('click', () => el('dialog').close());
el('confirm').addEventListener('click', () => {
  el('dialog').close();
  if (paused === null) return;
  run('state', async () => {
    await send({ action: 'state', paused: !paused });
    await load(query);
  });
});

el('refresh').addEventListener('click', () => run('list', () => load(query)));
el('reveal').addEventListener('click', () => run('list', () => {
  // Remove visible full addresses immediately, even if fetching the masked list fails.
  if (query.reveal) {
    clearRecords();
    query.reveal = false;
    updateMask();
    return load(query);
  }
  return load({ ...query, reveal: true });
}));

el('filters').addEventListener('submit', event => {
  event.preventDefault();
  run('list', () => load({
    page: 1, reveal: query.reveal,
    ip: el('ip').value.trim(), country: el('country').value, kind: el('kind').value, path: el('path').value
  }));
});
el('clear').addEventListener('click', () => {
  el('filters').reset();
  run('list', () => load({ ...emptyQuery(), reveal: query.reveal }));
});

function turnPage(step) {
  run('list', async () => {
    await load({ ...query, page: query.page + step });
    el('records-title').scrollIntoView({ block: 'start' });
  });
}
el('prev').addEventListener('click', () => turnPage(-1));
el('next').addEventListener('click', () => turnPage(1));

window.addEventListener('pagehide', () => showLogin());
window.addEventListener('pageshow', event => {
  if (event.persisted) run('initial', () => load(emptyQuery()));
});
run('initial', () => load(emptyQuery()));
