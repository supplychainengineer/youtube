'use strict';

let settings = { apiKey: '', filterEnabled: false, allowedChannels: [], allowedTopics: [] };

// ─── Boot ─────────────────────────────────────────────────────────────────────

async function load() {
  const data = await chrome.storage.local.get('settings');
  if (data.settings) settings = data.settings;

  document.getElementById('api-key').value = settings.apiKey || '';
  document.getElementById('filter-enabled').checked = !!settings.filterEnabled;
  renderTags('channel-list', settings.allowedChannels || [], removeChannel);
  renderTags('topic-list', settings.allowedTopics || [], removeTopic);
}

async function save() {
  await chrome.storage.local.set({ settings });
}

// ─── Tags ─────────────────────────────────────────────────────────────────────

function renderTags(containerId, items, onRemove) {
  const el = document.getElementById(containerId);
  el.innerHTML = items.length
    ? items.map((item, i) => `
        <span class="tag">
          ${esc(item)}
          <button class="tag-x" data-i="${i}" title="Remove">×</button>
        </span>`).join('')
    : '';
  el.querySelectorAll('.tag-x').forEach(btn => {
    btn.addEventListener('click', () => onRemove(parseInt(btn.dataset.i)));
  });
}

async function removeChannel(i) {
  settings.allowedChannels.splice(i, 1);
  await save();
  renderTags('channel-list', settings.allowedChannels, removeChannel);
}

async function removeTopic(i) {
  settings.allowedTopics.splice(i, 1);
  await save();
  renderTags('topic-list', settings.allowedTopics, removeTopic);
}

// ─── Events ───────────────────────────────────────────────────────────────────

document.getElementById('save-key').addEventListener('click', async () => {
  settings.apiKey = document.getElementById('api-key').value.trim();
  await save();
  const btn = document.getElementById('save-key');
  btn.textContent = 'Saved ✓';
  setTimeout(() => { btn.textContent = 'Save'; }, 1800);
});

document.getElementById('filter-enabled').addEventListener('change', async e => {
  settings.filterEnabled = e.target.checked;
  await save();
});

document.getElementById('add-channel').addEventListener('click', async () => {
  const input = document.getElementById('channel-input');
  const val = input.value.trim();
  if (!val) return;
  if (!settings.allowedChannels) settings.allowedChannels = [];
  if (settings.allowedChannels.includes(val)) { input.value = ''; return; }
  settings.allowedChannels.push(val);
  input.value = '';
  await save();
  renderTags('channel-list', settings.allowedChannels, removeChannel);
});

document.getElementById('add-topic').addEventListener('click', async () => {
  const input = document.getElementById('topic-input');
  const val = input.value.trim();
  if (!val) return;
  if (!settings.allowedTopics) settings.allowedTopics = [];
  if (settings.allowedTopics.includes(val)) { input.value = ''; return; }
  settings.allowedTopics.push(val);
  input.value = '';
  await save();
  renderTags('topic-list', settings.allowedTopics, removeTopic);
});

// Enter key submits inputs
document.getElementById('channel-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('add-channel').click();
});
document.getElementById('topic-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('add-topic').click();
});

// ─── Tabs ─────────────────────────────────────────────────────────────────────

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-pane').forEach(p => p.classList.add('hidden'));
    btn.classList.add('active');
    const pane = document.getElementById(`tab-${btn.dataset.tab}`);
    pane.classList.remove('hidden');
    if (btn.dataset.tab === 'history') loadHistory();
  });
});

// ─── History ──────────────────────────────────────────────────────────────────

async function loadHistory() {
  const container = document.getElementById('history-content');
  container.innerHTML = '<p class="empty-msg">Loading…</p>';

  const days = [];
  for (let i = 1; i <= 7; i++) {
    const d = new Date(Date.now() - i * 86400000);
    days.push(d.toISOString().split('T')[0]);
  }

  const data = await chrome.storage.local.get(days.map(d => `day_${d}`));

  const html = days.map(day => {
    const videos = data[`day_${day}`] || [];
    if (!videos.length) return '';
    return `
      <div class="h-day">
        <div class="h-date">${formatDate(day)}</div>
        ${videos.map(v => `
          <div class="h-video">
            <div class="h-vtitle">${esc(v.title)}</div>
            <div class="h-vch">${esc(v.channel)}</div>
            ${v.notes?.length ? `<ul class="h-notes">${v.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
          </div>
        `).join('')}
      </div>`;
  }).filter(Boolean).join('');

  container.innerHTML = html || '<p class="empty-msg">No learning history yet — watch some videos!</p>';
}

function formatDate(str) {
  const d = new Date(str + 'T12:00:00');
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

// ─── Utils ────────────────────────────────────────────────────────────────────

function esc(str) {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

load();
