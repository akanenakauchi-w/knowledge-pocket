const STORAGE_KEY = 'personal-knowledge-base-data';

const INSIGHT_TYPES = {
  insight: '知見',
  realization: '気づき',
  takeaway: '得られたこと',
};

let notes = loadNotes();
let activeTag = null;
let searchQuery = '';
let editingId = null;
let pendingInsights = [];
let editingInsights = [];
let reportOpen = false;

const form = document.getElementById('add-note-form');
const titleInput = document.getElementById('note-title');
const contentInput = document.getElementById('note-content');
const urlInput = document.getElementById('note-url');
const tagsInput = document.getElementById('note-tags');
const insightTypeSelect = document.getElementById('insight-type');
const insightTextInput = document.getElementById('insight-text');
const insightAddBtn = document.getElementById('insight-add-btn');
const insightPendingListEl = document.getElementById('insight-pending-list');
const searchInput = document.getElementById('search-input');
const tagFiltersEl = document.getElementById('tag-filters');
const notesListEl = document.getElementById('notes-list');
const emptyStateEl = document.getElementById('empty-state');
const notesCountEl = document.getElementById('notes-count');
const clearFiltersBtn = document.getElementById('clear-filters');
const reportBtn = document.getElementById('report-btn');
const reportPanelEl = document.getElementById('report-panel');
const reportOutputEl = document.getElementById('report-output');
const reportCloseBtn = document.getElementById('report-close-btn');
const reportCopyBtn = document.getElementById('report-copy-btn');
const reportDownloadBtn = document.getElementById('report-download-btn');
const reportDownloadHtmlBtn = document.getElementById('report-download-html-btn');

function loadNotes() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return parsed.map((n) => ({
      sourceUrl: '',
      insights: [],
      ...n,
    }));
  } catch (e) {
    return [];
  }
}

function saveNotes() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
}

function parseTags(raw) {
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    )
  );
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function highlight(text, query) {
  const escaped = escapeHtml(text);
  if (!query) return escaped;
  const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escapedQuery})`, 'gi');
  return escaped.replace(regex, '<mark>$1</mark>');
}

function formatDate(iso) {
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}/${m}/${day} ${hh}:${mm}`;
}

function allTags() {
  const set = new Set();
  notes.forEach((n) => n.tags.forEach((t) => set.add(t)));
  return Array.from(set).sort();
}

function getFilteredNotes() {
  const q = searchQuery.trim().toLowerCase();
  return notes
    .filter((n) => {
      if (activeTag && !n.tags.includes(activeTag)) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.sourceUrl.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q)) ||
        n.insights.some((i) => i.text.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function renderTagFilters() {
  const tags = allTags();
  tagFiltersEl.innerHTML = tags
    .map(
      (t) =>
        `<button class="tag-chip${t === activeTag ? ' active' : ''}" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`
    )
    .join('');
}

function renderInsightList(container, list, removable) {
  container.innerHTML = list
    .map(
      (item, idx) => `
        <div class="insight-pending-item">
          <span class="insight-badge type-${item.type}">${INSIGHT_TYPES[item.type]}</span>
          <span>${escapeHtml(item.text)}</span>
          ${removable ? `<button type="button" class="insight-remove-btn" data-idx="${idx}">✕</button>` : ''}
        </div>
      `
    )
    .join('');
}

function renderNotes() {
  const filtered = getFilteredNotes();
  const q = searchQuery.trim();

  notesCountEl.textContent = `${filtered.length}件のノート`;
  clearFiltersBtn.hidden = !(activeTag || q);

  if (filtered.length === 0) {
    notesListEl.innerHTML = '';
    emptyStateEl.hidden = notes.length !== 0;
    if (notes.length > 0) {
      notesListEl.innerHTML = `<p class="empty-state">条件に一致するノートがありません。</p>`;
    }
    return;
  }
  emptyStateEl.hidden = true;

  notesListEl.innerHTML = filtered
    .map((note) => {
      if (note.id === editingId) return renderEditForm(note);

      const titleHtml = note.title
        ? `<p class="note-title">${highlight(note.title, q)}</p>`
        : '';
      const tagsHtml = note.tags
        .map((t) => `<span class="note-tag">${escapeHtml(t)}</span>`)
        .join('');
      const sourceHtml = note.sourceUrl
        ? `<a class="note-source" href="${escapeHtml(note.sourceUrl)}" target="_blank" rel="noopener noreferrer">🔗 ${escapeHtml(note.sourceUrl)}</a>`
        : '';
      const insightsHtml = note.insights.length
        ? `<div class="note-insights">${note.insights
            .map(
              (i) =>
                `<div class="note-insight-item"><span class="insight-badge type-${i.type}">${INSIGHT_TYPES[i.type]}</span><span>${highlight(i.text, q)}</span></div>`
            )
            .join('')}</div>`
        : '';

      return `
        <div class="note-card" data-id="${note.id}">
          <div class="note-card-header">
            ${titleHtml || '<span></span>'}
            <div class="note-actions">
              <button class="icon-btn edit-btn" title="編集">✎</button>
              <button class="icon-btn delete-btn" title="削除">🗑</button>
            </div>
          </div>
          ${sourceHtml}
          ${note.content ? `<p class="note-content">${highlight(note.content, q)}</p>` : ''}
          ${insightsHtml}
          <div class="note-footer">
            <div class="note-tags">${tagsHtml}</div>
            <span class="note-date">${formatDate(note.updatedAt)}</span>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderEditForm(note) {
  return `
    <div class="note-card" data-id="${note.id}">
      <form class="note-edit-form" data-edit-id="${note.id}">
        <input type="text" name="title" placeholder="タイトル(任意)" value="${escapeHtml(note.title)}">
        <textarea name="content" rows="3" placeholder="自分の考えやメモ(任意)">${escapeHtml(note.content)}</textarea>
        <input type="url" name="sourceUrl" placeholder="参照記事URL(任意)" value="${escapeHtml(note.sourceUrl)}">

        <div class="insight-builder">
          <div class="insight-builder-row">
            <select class="edit-insight-type">
              <option value="insight">知見</option>
              <option value="realization">気づき</option>
              <option value="takeaway">得られたこと</option>
            </select>
            <input type="text" class="edit-insight-text" placeholder="内容を入力して「追加」…">
            <button type="button" class="edit-insight-add-btn">追加</button>
          </div>
          <div class="insight-pending-list edit-insight-pending-list"></div>
        </div>

        <input type="text" name="tags" placeholder="タグをカンマ区切りで" value="${escapeHtml(note.tags.join(', '))}">
        <div class="note-edit-actions">
          <button type="button" class="cancel-edit-btn">キャンセル</button>
          <button type="submit" class="primary">保存</button>
        </div>
      </form>
    </div>
  `;
}

function render() {
  renderTagFilters();
  renderNotes();
  if (editingId !== null) {
    const container = notesListEl.querySelector('.edit-insight-pending-list');
    if (container) renderInsightList(container, editingInsights, true);
  }
}

insightAddBtn.addEventListener('click', () => {
  const text = insightTextInput.value.trim();
  if (!text) return;
  pendingInsights.push({ type: insightTypeSelect.value, text });
  insightTextInput.value = '';
  insightTextInput.focus();
  renderInsightList(insightPendingListEl, pendingInsights, true);
});

insightTextInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    insightAddBtn.click();
  }
});

insightPendingListEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.insight-remove-btn');
  if (!btn) return;
  pendingInsights.splice(Number(btn.dataset.idx), 1);
  renderInsightList(insightPendingListEl, pendingInsights, true);
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const content = contentInput.value.trim();
  if (!content && pendingInsights.length === 0) {
    contentInput.focus();
    return;
  }

  const now = new Date().toISOString();
  notes.push({
    id: crypto.randomUUID(),
    title: titleInput.value.trim(),
    content,
    sourceUrl: urlInput.value.trim(),
    insights: pendingInsights.slice(),
    tags: parseTags(tagsInput.value),
    createdAt: now,
    updatedAt: now,
  });

  saveNotes();
  form.reset();
  pendingInsights = [];
  renderInsightList(insightPendingListEl, pendingInsights, true);
  titleInput.focus();
  render();
});

searchInput.addEventListener('input', (e) => {
  searchQuery = e.target.value;
  renderNotes();
});

tagFiltersEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.tag-chip');
  if (!btn) return;
  const tag = btn.dataset.tag;
  activeTag = activeTag === tag ? null : tag;
  render();
});

clearFiltersBtn.addEventListener('click', () => {
  activeTag = null;
  searchQuery = '';
  searchInput.value = '';
  render();
});

notesListEl.addEventListener('click', (e) => {
  const card = e.target.closest('.note-card');
  if (!card) return;
  const id = card.dataset.id;

  if (e.target.closest('.delete-btn')) {
    if (confirm('このノートを削除しますか?')) {
      notes = notes.filter((n) => n.id !== id);
      saveNotes();
      render();
    }
    return;
  }

  if (e.target.closest('.edit-btn')) {
    const note = notes.find((n) => n.id === id);
    editingId = id;
    editingInsights = note.insights.map((i) => ({ ...i }));
    render();
    return;
  }

  if (e.target.closest('.cancel-edit-btn')) {
    editingId = null;
    editingInsights = [];
    renderNotes();
    return;
  }

  if (e.target.closest('.edit-insight-add-btn')) {
    const form = e.target.closest('.note-edit-form');
    const typeSel = form.querySelector('.edit-insight-type');
    const textInput = form.querySelector('.edit-insight-text');
    const text = textInput.value.trim();
    if (!text) return;
    editingInsights.push({ type: typeSel.value, text });
    textInput.value = '';
    textInput.focus();
    renderInsightList(form.querySelector('.edit-insight-pending-list'), editingInsights, true);
    return;
  }

  if (e.target.closest('.insight-remove-btn') && card.contains(e.target)) {
    const form = e.target.closest('.note-edit-form');
    if (!form) return;
    const btn = e.target.closest('.insight-remove-btn');
    editingInsights.splice(Number(btn.dataset.idx), 1);
    renderInsightList(form.querySelector('.edit-insight-pending-list'), editingInsights, true);
  }
});

notesListEl.addEventListener('submit', (e) => {
  const formEl = e.target.closest('.note-edit-form');
  if (!formEl) return;
  e.preventDefault();

  const id = formEl.dataset.editId;
  const note = notes.find((n) => n.id === id);
  if (!note) return;

  const data = new FormData(formEl);
  const content = data.get('content').trim();
  if (!content && editingInsights.length === 0) return;

  note.title = data.get('title').trim();
  note.content = content;
  note.sourceUrl = data.get('sourceUrl').trim();
  note.insights = editingInsights.slice();
  note.tags = parseTags(data.get('tags'));
  note.updatedAt = new Date().toISOString();

  saveNotes();
  editingId = null;
  editingInsights = [];
  render();
});

function buildReportMarkdown() {
  const filtered = getFilteredNotes();
  const lines = [`# 知識ベース レポート`, ``, `生成日時: ${formatDate(new Date().toISOString())} / 対象: ${filtered.length}件`, ``];

  filtered.forEach((note) => {
    lines.push(`## ${note.title || '(無題)'}`);
    lines.push(`_${formatDate(note.updatedAt)}${note.tags.length ? ' / タグ: ' + note.tags.join(', ') : ''}_`);
    lines.push('');
    if (note.sourceUrl) {
      lines.push(`出典: ${note.sourceUrl}`);
      lines.push('');
    }
    if (note.content) {
      lines.push(note.content);
      lines.push('');
    }
    if (note.insights.length) {
      note.insights.forEach((i) => {
        lines.push(`- **${INSIGHT_TYPES[i.type]}**: ${i.text}`);
      });
      lines.push('');
    }
  });

  return lines.join('\n');
}

function buildReportHtml() {
  const filtered = getFilteredNotes();
  const generatedAt = formatDate(new Date().toISOString());

  const articles = filtered
    .map((note) => {
      const tagsHtml = note.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('');
      const sourceHtml = note.sourceUrl
        ? `<p class="source"><a href="${escapeHtml(note.sourceUrl)}" target="_blank" rel="noopener noreferrer">🔗 ${escapeHtml(note.sourceUrl)}</a></p>`
        : '';
      const contentHtml = note.content ? `<p class="content">${escapeHtml(note.content)}</p>` : '';
      const insightsHtml = note.insights.length
        ? `<ul class="insights">${note.insights
            .map((i) => `<li><span class="badge type-${i.type}">${INSIGHT_TYPES[i.type]}</span>${escapeHtml(i.text)}</li>`)
            .join('')}</ul>`
        : '';

      return `
        <article class="note">
          <h2>${escapeHtml(note.title || '(無題)')}</h2>
          <p class="meta">${formatDate(note.updatedAt)}${tagsHtml ? ` / ${tagsHtml}` : ''}</p>
          ${sourceHtml}
          ${contentHtml}
          ${insightsHtml}
        </article>
      `;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Knowledge Pocket レポート</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&display=swap">
<style>
  :root {
    --bg: #f2f2f2;
    --card-bg: #fff;
    --text: #1a1a1a;
    --text-muted: #4d4d4d;
    --border: #ccc;
    --accent: #0017c1;
    --accent-soft: #e8f1fe;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: 'Noto Sans JP', sans-serif;
    background: var(--bg);
    color: var(--text);
    font-size: 16px;
    line-height: 1.7;
    letter-spacing: 0.02em;
    padding: 32px 16px 64px;
  }
  .page { max-width: 760px; margin: 0 auto; }
  h1 { font-size: 1.5rem; font-weight: 700; margin: 0 0 4px; }
  .generated { color: var(--text-muted); font-size: 0.875rem; margin: 0 0 32px; }
  .note {
    background: var(--card-bg);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 20px 24px;
    margin-bottom: 16px;
  }
  .note h2 { font-size: 1.125rem; font-weight: 700; margin: 0 0 6px; }
  .meta { color: var(--text-muted); font-size: 0.8125rem; margin: 0 0 12px; }
  .tag {
    display: inline-block;
    background: var(--accent-soft);
    color: var(--accent);
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 0.75rem;
    margin-right: 4px;
  }
  .source { margin: 0 0 12px; font-size: 0.8125rem; }
  .source a { color: var(--accent); }
  .content { white-space: pre-wrap; margin: 0 0 12px; }
  .insights { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .insights li { display: flex; gap: 10px; align-items: baseline; font-size: 0.9375rem; }
  .badge {
    flex-shrink: 0;
    padding: 2px 10px;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 700;
  }
  .badge.type-insight { background: #c8f8ff; color: #006f83; }
  .badge.type-realization { background: #ecddff; color: #5109ad; }
  .badge.type-takeaway { background: #c2e5d1; color: #197a4b; }
</style>
</head>
<body>
  <div class="page">
    <h1>Knowledge Pocket レポート</h1>
    <p class="generated">生成日時: ${generatedAt} / 対象: ${filtered.length}件</p>
    ${articles}
  </div>
</body>
</html>`;
}

reportBtn.addEventListener('click', () => {
  reportOpen = !reportOpen;
  reportPanelEl.hidden = !reportOpen;
  if (reportOpen) {
    reportOutputEl.value = buildReportMarkdown();
  }
});

reportCloseBtn.addEventListener('click', () => {
  reportOpen = false;
  reportPanelEl.hidden = true;
});

reportCopyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(reportOutputEl.value);
    reportCopyBtn.textContent = 'コピーしました';
    setTimeout(() => (reportCopyBtn.textContent = 'クリップボードにコピー'), 1500);
  } catch (e) {
    reportOutputEl.select();
    document.execCommand('copy');
  }
});

reportDownloadBtn.addEventListener('click', () => {
  const blob = new Blob([reportOutputEl.value], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `knowledge-report-${stamp}.md`;
  a.click();
  URL.revokeObjectURL(url);
});

reportDownloadHtmlBtn.addEventListener('click', () => {
  const blob = new Blob([buildReportHtml()], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `knowledge-report-${stamp}.html`;
  a.click();
  URL.revokeObjectURL(url);
});

render();
