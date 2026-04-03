const STORAGE_KEY = 'aeonfree_notepad';
const DEFAULT_THEME = {
  bg: '#1e1e1e',
  bg2: '#252526',
  bg3: '#2d2d30',
  bg4: '#333337',
  border: '#3e3e42',
  text: '#d4d4d4',
  text2: '#9d9d9d',
  text3: '#6b6b6b',
  accent: '#569cd6',
  accent2: '#4ec9b0',
  accent3: '#ce9178',
  green: '#6a9955'
};
const THEME_FIELDS = Object.keys(DEFAULT_THEME);
const TEXT_EXTENSIONS = ['txt', 'md', 'markdown', 'js', 'ts', 'json', 'html', 'css', 'py', 'sql', 'csv', 'xml', 'yml', 'yaml', 'sh', 'rb', 'java', 'go', 'rs', 'cpp', 'c', 'h'];

let state = {
  folders: [],
  notes: {},
  openTabs: [],
  activeTab: null,
  fontSize: 13,
  wordWrap: false,
  showLineNums: true,
  customTheme: null,
  markdownPreview: false,
  unfiledOpen: true
};

let autosaveTimer = null;
let dragNoteId = null;
let modalCallback = null;
let confirmCallback = null;
let _id = Date.now();

const editor = document.getElementById('editor');
const lineNums = document.getElementById('line-numbers');
const emptyState = document.getElementById('empty-state');
const highlightLayer = document.getElementById('highlight-layer');
const highlightContent = document.getElementById('highlight-content');
const sidebar = document.getElementById('sidebar');
const sidebarTree = document.getElementById('sidebar-tree');
const sidebarSearch = document.getElementById('sidebar-search');
const tabsBar = document.getElementById('tabs-bar');
const modalOverlay = document.getElementById('modal-overlay');
const themeSelect = document.getElementById('theme-select');
const aboutOverlay = document.getElementById('about-overlay');
const confirmOverlay = document.getElementById('confirm-overlay');
const themeOverlay = document.getElementById('theme-overlay');
const resizeHandle = document.getElementById('resize-handle');
const statusLang = document.getElementById('status-lang');
const markdownToggle = document.getElementById('markdown-toggle');
const renameActiveNoteButton = document.getElementById('rename-active-note');
const exportSelectedMenu = document.getElementById('export-selected-menu');
const editorWrapper = document.getElementById('editor-wrapper');
const markdownPreview = document.getElementById('markdown-preview');
const dropOverlay = document.getElementById('drop-overlay');
const sidebarContextMenu = document.getElementById('sidebar-context-menu');

let sidebarContextTarget = null;

function uid() {
  return (++_id).toString(36);
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function load() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (stored) state = { ...state, ...stored };
  } catch (_) {}
  if (!state.folders) state.folders = [];
  if (!state.notes) state.notes = {};
  if (!state.openTabs) state.openTabs = [];
  if (state.fontSize === undefined) state.fontSize = 13;
  if (state.wordWrap === undefined) state.wordWrap = false;
  if (state.showLineNums === undefined) state.showLineNums = true;
  if (state.customTheme === undefined) state.customTheme = null;
  if (state.markdownPreview === undefined) state.markdownPreview = false;
  if (state.unfiledOpen === undefined) state.unfiledOpen = true;
}

function esc(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function getPrismLanguage(lang) {
  const lower = String(lang || 'Plain Text').toLowerCase();
  const map = {
    'plain text': 'plain',
    markdown: 'plain',
    javascript: 'javascript',
    typescript: 'typescript',
    python: 'python',
    html: 'markup',
    xml: 'markup',
    svg: 'markup',
    css: 'css',
    json: 'javascript',
    bash: 'bash',
    shell: 'bash',
    sql: 'sql',
    go: 'go',
    rust: 'rust',
    'c++': 'cpp',
    c: 'c',
    'c#': 'csharp',
    java: 'java',
    ruby: 'ruby',
    php: 'php',
    yaml: 'yaml',
    yml: 'yaml',
    csv: 'csv'
  };
  return map[lower] || 'plain';
}

function supportsResultPreview(lang) {
  return lang === 'Markdown' || lang === 'HTML';
}

function getActiveNote() {
  return state.notes[state.activeTab] || null;
}

function getLanguageFromName(name) {
  const ext = String(name).split('.').pop().toLowerCase();
  const map = {
    md: 'Markdown',
    markdown: 'Markdown',
    js: 'JavaScript',
    ts: 'TypeScript',
    py: 'Python',
    html: 'HTML',
    css: 'CSS',
    json: 'JSON',
    sh: 'Bash',
    sql: 'SQL',
    go: 'Go',
    rs: 'Rust',
    cpp: 'C++',
    java: 'Java',
    rb: 'Ruby'
  };
  return map[ext] || 'Plain Text';
}

function getNoteMeta(name, fallbackLang = 'Plain Text') {
  const trimmed = String(name || '').trim();
  if (!trimmed) {
    return { name: 'Untitled', lang: fallbackLang };
  }
  const detectedLang = getLanguageFromName(trimmed);
  return {
    name: trimmed,
    lang: detectedLang !== 'Plain Text' ? detectedLang : fallbackLang
  };
}

function getExtensionForLanguage(lang) {
  const map = {
    'Plain Text': 'txt',
    Markdown: 'md',
    JavaScript: 'js',
    TypeScript: 'ts',
    Python: 'py',
    HTML: 'html',
    CSS: 'css',
    JSON: 'json',
    Bash: 'sh',
    SQL: 'sql',
    Go: 'go',
    Rust: 'rs',
    'C++': 'cpp',
    Java: 'java',
    Ruby: 'rb'
  };
  return map[lang] || 'txt';
}

function syncActiveLangUI(lang) {
  const nextLang = lang || 'Plain Text';
  statusLang.textContent = nextLang;
  document.querySelectorAll('.lang-opt').forEach(opt => {
    opt.classList.toggle('active', opt.dataset.lang === nextLang);
  });
  const canPreview = supportsResultPreview(nextLang);
  markdownToggle.classList.toggle('visible', canPreview);
  if (!canPreview) {
    state.markdownPreview = false;
    editorWrapper.classList.remove('split');
    markdownToggle.classList.remove('active');
    markdownToggle.textContent = 'Show Result';
  } else {
    editorWrapper.classList.toggle('split', !!state.markdownPreview);
    markdownToggle.classList.toggle('active', !!state.markdownPreview);
    markdownToggle.textContent = state.markdownPreview ? 'Hide Result' : 'Show Result';
  }
}

function iconMarkup(src, alt = '') {
  return `<span class="icon-mask" aria-hidden="true" style="--icon:url('${src}')"></span>`;
}

function syncHeaderTitle() {
  const note = getActiveNote();
  document.getElementById('menubar-title').textContent = note ? note.name : 'Notepad by Aeonfree';
  renameActiveNoteButton.style.display = note ? 'inline-flex' : 'none';
}

function syncExportMenuLabel() {
  const note = getActiveNote();
  const extension = getExtensionForLanguage(note ? (note.lang || 'Plain Text') : 'Plain Text');
  exportSelectedMenu.innerHTML = `Export As .${extension} <span class="shortcut">Ctrl+Shift+E</span>`;
}

function renameNoteById(nid) {
  const note = state.notes[nid];
  if (!note) return;
  showModal('Rename Note', note.name, name => {
    if (name) {
      note.name = name;
      renderSidebar(sidebarSearch.value);
      renderTabs();
      if (state.activeTab === note.id) {
        syncHeaderTitle();
        syncExportMenuLabel();
      }
      save();
    }
  });
}

function renderSidebar(filter = '') {
  sidebarTree.innerHTML = '';
  const q = filter.toLowerCase();

  state.folders.forEach(folder => {
    const notes = Object.values(state.notes)
      .filter(note => note.folderId === folder.id && (!q || note.name.toLowerCase().includes(q)));
    if (q && !notes.length && !folder.name.toLowerCase().includes(q)) return;

    const folderEl = document.createElement('div');
    folderEl.className = 'folder';
    folderEl.innerHTML = `
      <div class="folder-header ${folder.open ? 'open' : ''}" data-fid="${folder.id}">
        <span class="folder-arrow">${iconMarkup('assets/icons/chevron.svg')}</span>
        <span class="folder-icon">${iconMarkup('assets/icons/folder.svg')}</span>
        <span class="folder-name">${esc(folder.name)}</span>
        <span class="folder-actions">
          <button title="Add note" data-action="add-note-to-folder" data-fid="${folder.id}">${iconMarkup('assets/icons/plus.svg')}</button>
          <button title="Rename" data-action="rename-folder" data-fid="${folder.id}">${iconMarkup('assets/icons/pencil.svg')}</button>
          <button title="Delete" data-action="delete-folder" data-fid="${folder.id}">${iconMarkup('assets/icons/x.svg')}</button>
        </span>
      </div>
      <div class="folder-children ${folder.open ? 'open' : ''}" data-fid="${folder.id}"></div>
    `;
    const children = folderEl.querySelector('.folder-children');
    notes.forEach(note => children.appendChild(buildNoteEl(note)));
    sidebarTree.appendChild(folderEl);
  });

  const unfiled = Object.values(state.notes)
    .filter(note => !note.folderId && (!q || note.name.toLowerCase().includes(q)));

  if (unfiled.length || !q) {
    const section = document.createElement('div');
    section.className = 'folder';
    section.innerHTML = `
      <div class="folder-header ${state.unfiledOpen ? 'open' : ''}" data-fid="__unfiled__">
        <span class="folder-arrow">${iconMarkup('assets/icons/chevron.svg')}</span>
        <span class="folder-icon">${iconMarkup('assets/icons/notes.svg')}</span>
        <span class="folder-name">Notes</span>
        <span class="folder-actions">
          <button title="Add note" data-action="add-note-to-folder" data-fid="__unfiled__">${iconMarkup('assets/icons/plus.svg')}</button>
        </span>
      </div>
      <div class="folder-children ${state.unfiledOpen ? 'open' : ''}" data-fid="__unfiled__"></div>
    `;
    const children = section.querySelector('.folder-children');
    unfiled.forEach(note => children.appendChild(buildNoteEl(note)));
    sidebarTree.appendChild(section);
  }
}

function buildNoteEl(note) {
  const el = document.createElement('div');
  el.className = `note-item${state.activeTab === note.id ? ' active' : ''}`;
  el.setAttribute('draggable', 'true');
  el.dataset.nid = note.id;
  el.innerHTML = `
    <span class="note-icon">${iconMarkup('assets/icons/note.svg')}</span>
    <span class="note-name">${esc(note.name)}</span>
    <span class="note-item-actions">
      <button title="Rename" data-action="rename-note" data-nid="${note.id}">${iconMarkup('assets/icons/pencil.svg')}</button>
      <button title="Delete" data-action="delete-note" data-nid="${note.id}">${iconMarkup('assets/icons/x.svg')}</button>
    </span>
  `;
  return el;
}

function renderTabs() {
  tabsBar.innerHTML = '';
  state.openTabs.forEach(nid => {
    const note = state.notes[nid];
    if (!note) return;
    const tab = document.createElement('div');
    tab.className = `tab${nid === state.activeTab ? ' active' : ''}${note.modified ? ' modified' : ''}`;
    tab.dataset.nid = nid;
    tab.innerHTML = `
      <span class="tab-dot"></span>
      <span class="tab-name">${esc(note.name)}</span>
      <button class="tab-close" data-nid="${nid}">${iconMarkup('assets/icons/x.svg')}</button>
    `;
    tabsBar.appendChild(tab);
  });
}

function showEmpty() {
  editor.style.display = 'none';
  highlightLayer.style.display = 'none';
  lineNums.style.display = 'none';
  markdownPreview.style.display = 'none';
  emptyState.style.display = 'flex';
  state.activeTab = null;
  syncHeaderTitle();
  syncExportMenuLabel();
  syncActiveLangUI('Plain Text');
}

function loadNote(nid) {
  const note = state.notes[nid];
  if (!note) {
    showEmpty();
    return;
  }

  state.activeTab = nid;
  editor.value = note.content || '';
  editor.style.display = '';
  highlightLayer.style.display = '';
  emptyState.style.display = 'none';
  lineNums.style.display = state.showLineNums ? '' : 'none';
  syncHeaderTitle();
  syncExportMenuLabel();
  syncActiveLangUI(note.lang || 'Plain Text');
  renderTabs();
  renderSidebar(sidebarSearch.value);
  updateLineNumbers();
  updateStatus();
  renderHighlight();
  renderMarkdownPreview();
  save();
}

function updateLineNumbers() {
  if (!state.showLineNums) {
    lineNums.textContent = '';
    return;
  }
  const lines = editor.value.split('\n');
  lineNums.innerHTML = lines.map((_, i) => `<div>${i + 1}</div>`).join('');
  lineNums.scrollTop = editor.scrollTop;
}

function updateStatus() {
  const value = editor.value;
  const lines = value.split('\n');
  const pos = editor.selectionStart;
  let line = 1;
  let col = 1;
  let count = 0;

  for (let i = 0; i < lines.length; i += 1) {
    if (count + lines[i].length >= pos) {
      line = i + 1;
      col = pos - count + 1;
      break;
    }
    count += lines[i].length + 1;
  }

  const words = value.trim() ? value.trim().split(/\s+/).length : 0;
  document.getElementById('st-pos').textContent = `Ln ${line}, Col ${col}`;
  document.getElementById('st-words').textContent = `${words} word${words !== 1 ? 's' : ''}`;
  document.getElementById('st-chars').textContent = `${value.length} char${value.length !== 1 ? 's' : ''}`;
  document.getElementById('st-lines').textContent = `${lines.length} line${lines.length !== 1 ? 's' : ''}`;
}

function formatHighlightedText(text, lang) {
  const prismLang = getPrismLanguage(lang);
  if (window.Prism && prismLang !== 'plain' && window.Prism.languages && window.Prism.languages[prismLang]) {
    try {
      return window.Prism.highlight(text, window.Prism.languages[prismLang], prismLang);
    } catch (error) {
      return esc(text);
    }
  }
  return esc(text);
}

function renderHighlight() {
  const note = getActiveNote();
  if (!note) {
    highlightContent.innerHTML = '';
    return;
  }
  highlightContent.innerHTML = formatHighlightedText(editor.value, note.lang) + (editor.value.endsWith('\n') ? '\n' : '');
  highlightLayer.scrollTop = editor.scrollTop;
  highlightLayer.scrollLeft = editor.scrollLeft;
}

function renderMarkdown(source) {
  if (window.marked && typeof window.marked.parse === 'function') {
    return window.marked.parse(source || '');
  }
  return esc(source || '').replace(/\n/g, '<br>');
}

function renderMarkdownPreview() {
  const note = getActiveNote();
  const showPreview = !!note && supportsResultPreview(note.lang) && !!state.markdownPreview;
  editorWrapper.classList.toggle('split', showPreview);
  markdownToggle.classList.toggle('active', showPreview);
  markdownToggle.textContent = showPreview ? 'Hide Result' : 'Show Result';
  markdownPreview.style.display = showPreview ? 'block' : 'none';
  if (!showPreview) {
    markdownPreview.innerHTML = '';
    return;
  }
  if (note.lang === 'HTML') {
    markdownPreview.innerHTML = `<iframe id="html-result-frame" title="HTML result" sandbox="allow-scripts" srcdoc="${esc(editor.value).replace(/"/g, '&quot;')}"></iframe>`;
    return;
  }
  markdownPreview.innerHTML = renderMarkdown(editor.value);
}

function createNote(folderId = null, name = null, content = '', lang = 'Plain Text') {
  const id = uid();
  const noteMeta = getNoteMeta(name, lang);
  state.notes[id] = {
    id,
    folderId: folderId === '__unfiled__' ? null : folderId,
    name: noteMeta.name,
    content,
    lang: noteMeta.lang,
    modified: false
  };
  if (!state.openTabs.includes(id)) state.openTabs.push(id);
  loadNote(id);
}

function createFolder(name) {
  const id = uid();
  state.folders.push({ id, name, open: true });
  renderSidebar(sidebarSearch.value);
  save();
}

function showModal(title, placeholder, cb) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-input').value = '';
  document.getElementById('modal-input').placeholder = placeholder;
  modalCallback = cb;
  modalOverlay.classList.add('open');
  document.getElementById('modal-input').focus();
}

function closeModal() {
  modalOverlay.classList.remove('open');
  modalCallback = null;
}

function showConfirm(title, text, cb) {
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-text').textContent = text;
  confirmCallback = cb;
  confirmOverlay.classList.add('open');
}

function closeConfirm(runCallback = false) {
  confirmOverlay.classList.remove('open');
  const next = confirmCallback;
  confirmCallback = null;
  if (runCallback && next) next();
}

function openSidebarContextMenu(x, y, target) {
  sidebarContextTarget = target;
  const items = Array.from(sidebarContextMenu.querySelectorAll('button'));
  items.forEach(button => {
    const action = button.dataset.contextAction;
    if (target.type === 'folder') {
      button.style.display = action === 'new-note' || action === 'rename' || action === 'delete' ? '' : 'none';
    } else if (target.type === 'empty') {
      button.style.display = action === 'new-note' || action === 'new-folder' ? '' : 'none';
    } else {
      button.style.display = action === 'new-note' || action === 'new-folder' ? 'none' : '';
    }
  });
  sidebarContextMenu.style.left = `${x}px`;
  sidebarContextMenu.style.top = `${y}px`;
  sidebarContextMenu.classList.add('open');
}

function closeSidebarContextMenu() {
  sidebarContextMenu.classList.remove('open');
  sidebarContextTarget = null;
}

function openOverlay(id) {
  document.getElementById(id).classList.add('open');
}

function closeOverlay(id) {
  document.getElementById(id).classList.remove('open');
}

function currentThemeSnapshot() {
  const styles = getComputedStyle(document.documentElement);
  const theme = {};
  THEME_FIELDS.forEach(name => {
    theme[name] = styles.getPropertyValue(`--${name}`).trim() || DEFAULT_THEME[name];
  });
  return theme;
}

function fillThemeEditor(theme) {
  const source = theme || currentThemeSnapshot();
  THEME_FIELDS.forEach(name => {
    const input = document.getElementById(`theme-${name}`);
    if (input) input.value = source[name];
  });
}

function getThemeEditorData() {
  const theme = {};
  THEME_FIELDS.forEach(name => {
    theme[name] = document.getElementById(`theme-${name}`).value;
  });
  return theme;
}

function applyCustomTheme(theme) {
  if (!theme) return;
  THEME_FIELDS.forEach(name => {
    document.documentElement.style.setProperty(`--${name}`, theme[name]);
  });
}

function clearCustomTheme() {
  THEME_FIELDS.forEach(name => {
    document.documentElement.style.removeProperty(`--${name}`);
  });
}

function isTextFile(file) {
  const ext = String(file.name).split('.').pop().toLowerCase();
  return file.type.startsWith('text/') || TEXT_EXTENSIONS.includes(ext);
}

async function importDroppedFiles(fileList) {
  const files = Array.from(fileList).filter(isTextFile);
  for (const file of files) {
    const content = await file.text();
    createNote(null, file.name, content, getLanguageFromName(file.name));
  }
  if (files.length) save();
}

function isFileDrag(event) {
  return !!event.dataTransfer && Array.from(event.dataTransfer.types || []).includes('Files');
}

function showDropOverlay() {
  dropOverlay.classList.add('open');
}

function hideDropOverlay() {
  dropOverlay.classList.remove('open');
}

function saveCurrentNote() {
  const note = getActiveNote();
  if (!note) return;
  clearTimeout(autosaveTimer);
  note.modified = false;
  save();
  renderTabs();
}

function saveAllNotes() {
  Object.values(state.notes).forEach(note => {
    note.modified = false;
  });
  save();
  renderTabs();
}

function exportCurrentNote() {
  const note = getActiveNote();
  if (!note) return;
  const extension = getExtensionForLanguage(note.lang || 'Plain Text');
  const safeName = String(note.name || 'untitled').replace(/[\\/:*?"<>|]+/g, '-').replace(/\.[^.]+$/, '');
  const blob = new Blob([note.content || ''], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName}.${extension}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function closeTab(nid, silent = false) {
  if (!nid) return;
  const note = state.notes[nid];
  const shouldDeleteEmptyNote = !!note && !note.modified && !String(note.content || '').trim();
  if (shouldDeleteEmptyNote) {
    state.openTabs = state.openTabs.filter(id => id !== nid);
    delete state.notes[nid];
    if (state.activeTab === nid) {
      const last = state.openTabs[state.openTabs.length - 1];
      if (last) loadNote(last);
      else showEmpty();
    }
    renderTabs();
    renderSidebar(sidebarSearch.value);
    save();
    return;
  }
  if (note && note.modified && !silent) {
    if (!confirm('Close without saving?')) return;
  }
  state.openTabs = state.openTabs.filter(id => id !== nid);
  if (state.activeTab === nid) {
    const last = state.openTabs[state.openTabs.length - 1];
    if (last) loadNote(last);
    else showEmpty();
  }
  renderTabs();
  renderSidebar(sidebarSearch.value);
  save();
}

function toggleSidebar() {
  sidebar.classList.toggle('collapsed');
}

function toggleLineNums() {
  state.showLineNums = !state.showLineNums;
  lineNums.style.display = state.showLineNums ? '' : 'none';
  if (state.showLineNums) updateLineNumbers();
  save();
}

function toggleWordWrap() {
  state.wordWrap = !state.wordWrap;
  const whiteSpace = state.wordWrap ? 'pre-wrap' : 'pre';
  const overflowWrap = state.wordWrap ? 'break-word' : 'normal';
  editor.style.whiteSpace = whiteSpace;
  editor.style.overflowWrap = overflowWrap;
  highlightLayer.style.whiteSpace = whiteSpace;
  highlightLayer.style.overflowWrap = overflowWrap;
  save();
}

function changeFontSize(delta) {
  if (delta === 0) state.fontSize = 13;
  else state.fontSize = Math.max(9, Math.min(24, state.fontSize + delta));
  editor.style.fontSize = `${state.fontSize}px`;
  highlightLayer.style.fontSize = `${state.fontSize}px`;
  markdownPreview.style.fontSize = `${state.fontSize}px`;
  lineNums.style.fontSize = `${state.fontSize}px`;
  editor.style.lineHeight = '1.6';
  highlightLayer.style.lineHeight = '1.6';
  markdownPreview.style.lineHeight = '1.7';
  lineNums.style.lineHeight = '1.6';
  updateLineNumbers();
  renderHighlight();
  renderMarkdownPreview();
  save();
}

function duplicateLine() {
  const start = editor.selectionStart;
  const lines = editor.value.split('\n');
  let count = 0;
  let lineIdx = 0;
  for (let i = 0; i < lines.length; i += 1) {
    if (count + lines[i].length >= start) {
      lineIdx = i;
      break;
    }
    count += lines[i].length + 1;
  }
  lines.splice(lineIdx + 1, 0, lines[lineIdx]);
  editor.value = lines.join('\n');
  editor.dispatchEvent(new Event('input'));
}

function handleAction(action) {
    switch (action) {
    case 'new-note':
      createNote();
      break;
    case 'new-folder':
      showModal('New Folder', 'Folder name...', name => { if (name) createFolder(name); });
      break;
    case 'save':
      saveCurrentNote();
      break;
      case 'save-all':
        saveAllNotes();
        break;
      case 'export-selected':
        exportCurrentNote();
        break;
      case 'close-tab':
        closeTab(state.activeTab);
        break;
      case 'open-about':
        openOverlay('about-overlay');
        break;
      case 'undo':
        editor.focus();
        document.execCommand('undo');
        break;
    case 'redo':
      editor.focus();
      document.execCommand('redo');
      break;
    case 'select-all':
      editor.select();
      break;
    case 'duplicate':
      duplicateLine();
      break;
    case 'open-theme-editor':
      fillThemeEditor(state.customTheme);
      openOverlay('theme-overlay');
      break;
    case 'open-about':
      openOverlay('about-overlay');
      break;
    case 'toggle-word-wrap':
      toggleWordWrap();
      break;
    case 'toggle-sidebar':
      toggleSidebar();
      break;
    case 'toggle-linenums':
      toggleLineNums();
      break;
    case 'font-bigger':
      changeFontSize(1);
      break;
    case 'font-smaller':
      changeFontSize(-1);
      break;
    case 'font-reset':
      changeFontSize(0);
      break;
  }
}

function bindEvents() {
  document.querySelectorAll('.menu-item').forEach(item => {
    item.addEventListener('click', e => {
      e.stopPropagation();
      document.querySelectorAll('.menu-item').forEach(other => {
        if (other !== item) other.classList.remove('open');
      });
      item.classList.toggle('open');
    });
  });

  document.addEventListener('click', e => {
    document.querySelectorAll('.menu-item.open').forEach(item => item.classList.remove('open'));
    if (!e.target.closest('#lang-picker') && !e.target.closest('#status-lang')) {
      document.getElementById('lang-picker').classList.remove('open');
    }
    if (!e.target.closest('#sidebar-context-menu')) closeSidebarContextMenu();
  });

  document.querySelectorAll('.menu-dropdown li[data-action]').forEach(item => {
    item.addEventListener('click', e => {
      e.stopPropagation();
      document.querySelectorAll('.menu-item.open').forEach(openItem => openItem.classList.remove('open'));
      handleAction(item.dataset.action);
    });
  });

  document.addEventListener('keydown', e => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key === 'n' && !e.shiftKey) { e.preventDefault(); createNote(); }
    if (mod && e.key === 'N') { e.preventDefault(); showModal('New Folder', 'Folder name...', name => { if (name) createFolder(name); }); }
    if (mod && e.key === 's' && !e.shiftKey) { e.preventDefault(); saveCurrentNote(); }
    if (mod && e.key === 'S') { e.preventDefault(); saveAllNotes(); }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'e') { e.preventDefault(); exportCurrentNote(); }
    if (mod && e.key === 'w') { e.preventDefault(); closeTab(state.activeTab); }
    if (mod && e.key === 'b') { e.preventDefault(); toggleSidebar(); }
    if (mod && e.key === '=') { e.preventDefault(); changeFontSize(1); }
    if (mod && e.key === '-') { e.preventDefault(); changeFontSize(-1); }
    if (mod && e.key === '0') { e.preventDefault(); changeFontSize(0); }
      if (e.key === 'Escape') {
        closeModal();
        closeConfirm();
        closeOverlay('about-overlay');
        closeOverlay('theme-overlay');
        hideDropOverlay();
      }
    });

  editor.addEventListener('input', () => {
    const note = getActiveNote();
    if (!note) return;
    note.content = editor.value;
    note.modified = true;
    updateLineNumbers();
    updateStatus();
    renderHighlight();
    renderMarkdownPreview();
    renderTabs();
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
      if (getActiveNote()) {
        note.modified = false;
        save();
        renderTabs();
      }
    }, 1500);
  });

  editor.addEventListener('keydown', e => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = editor.selectionStart;
      const end = editor.selectionEnd;
      editor.value = `${editor.value.substring(0, start)}    ${editor.value.substring(end)}`;
      editor.selectionStart = editor.selectionEnd = start + 4;
      editor.dispatchEvent(new Event('input'));
    }
  });

  editor.addEventListener('scroll', () => {
    lineNums.scrollTop = editor.scrollTop;
    highlightLayer.scrollTop = editor.scrollTop;
    highlightLayer.scrollLeft = editor.scrollLeft;
  });

  ['click', 'keyup'].forEach(eventName => {
    editor.addEventListener(eventName, () => {
      updateStatus();
      renderHighlight();
      renderMarkdownPreview();
    });
  });

  sidebarTree.addEventListener('click', e => {
    const folderHeader = e.target.closest('.folder-header');
    const actionEl = e.target.closest('[data-action]');
    if (folderHeader && !actionEl) {
      const fid = folderHeader.dataset.fid;
      const folderEl = folderHeader.closest('.folder');
      const childrenEl = folderEl ? folderEl.querySelector('.folder-children') : null;
      const nextOpen = !folderHeader.classList.contains('open');
      folderHeader.classList.toggle('open', nextOpen);
      if (childrenEl) childrenEl.classList.toggle('open', nextOpen);
      if (fid === '__unfiled__') {
        state.unfiledOpen = nextOpen;
        save();
      } else {
        const folder = state.folders.find(item => item.id === fid);
        if (folder) folder.open = nextOpen;
        save();
      }
      return;
    }

    const noteItem = e.target.closest('.note-item');
    if (noteItem && !e.target.closest('.note-item-actions')) {
      const nid = noteItem.dataset.nid;
      if (!state.openTabs.includes(nid)) state.openTabs.push(nid);
      loadNote(nid);
      return;
    }

    const action = actionEl ? actionEl.dataset.action : '';
    if (!action) return;
    e.stopPropagation();

    if (action === 'add-note-to-folder') {
      showModal('New Note', 'Note name...', name => { if (name) createNote(actionEl.dataset.fid, name); });
    } else if (action === 'rename-folder') {
      const folder = state.folders.find(item => item.id === actionEl.dataset.fid);
      if (!folder) return;
      showModal('Rename Folder', folder.name, name => {
        if (name) {
          folder.name = name;
          renderSidebar(sidebarSearch.value);
          save();
        }
      });
    } else if (action === 'rename-note') {
        renameNoteById(actionEl.dataset.nid);
      } else if (action === 'delete-folder') {
      const fid = actionEl.dataset.fid;
      showConfirm('Delete Folder', 'Delete this folder and all its notes?', () => {
        Object.values(state.notes).filter(note => note.folderId === fid).forEach(note => {
          closeTab(note.id, true);
          delete state.notes[note.id];
        });
        state.folders = state.folders.filter(folder => folder.id !== fid);
        renderSidebar(sidebarSearch.value);
        renderTabs();
        save();
      });
    } else if (action === 'delete-note') {
      const nid = actionEl.dataset.nid;
      showConfirm('Delete Note', 'Delete this note?', () => {
        closeTab(nid, true);
        delete state.notes[nid];
        renderSidebar(sidebarSearch.value);
        save();
      });
    }
  });

  sidebarTree.addEventListener('contextmenu', e => {
    const folderHeader = e.target.closest('.folder-header');
    const noteItem = e.target.closest('.note-item');
    e.preventDefault();
    if (folderHeader) {
      openSidebarContextMenu(e.clientX, e.clientY, { type: 'folder', id: folderHeader.dataset.fid });
    } else if (noteItem) {
      openSidebarContextMenu(e.clientX, e.clientY, { type: 'note', id: noteItem.dataset.nid });
    } else {
      openSidebarContextMenu(e.clientX, e.clientY, { type: 'empty' });
    }
  });

  sidebarTree.addEventListener('dragstart', e => {
    const noteItem = e.target.closest('.note-item');
    if (!noteItem) return;
    dragNoteId = noteItem.dataset.nid;
    noteItem.classList.add('dragging');
  });

  sidebarTree.addEventListener('dragend', () => {
    document.querySelectorAll('.note-item.dragging').forEach(el => el.classList.remove('dragging'));
    document.querySelectorAll('.folder-header.dragging-over').forEach(el => el.classList.remove('dragging-over'));
  });

  sidebarTree.addEventListener('dragover', e => {
    e.preventDefault();
    const folderHeader = e.target.closest('.folder-header');
    document.querySelectorAll('.folder-header.dragging-over').forEach(el => el.classList.remove('dragging-over'));
    if (folderHeader) folderHeader.classList.add('dragging-over');
  });

  sidebarTree.addEventListener('drop', e => {
    e.preventDefault();
    const folderHeader = e.target.closest('.folder-header');
    document.querySelectorAll('.folder-header.dragging-over').forEach(el => el.classList.remove('dragging-over'));
    if (!dragNoteId) return;
    const note = state.notes[dragNoteId];
    if (!note) return;
    const fid = folderHeader ? folderHeader.dataset.fid : null;
    note.folderId = fid && fid !== '__unfiled__' ? fid : null;
    dragNoteId = null;
    if (fid && fid !== '__unfiled__') {
      const folder = state.folders.find(item => item.id === fid);
      if (folder) folder.open = true;
    }
    renderSidebar(sidebarSearch.value);
    save();
  });

  tabsBar.addEventListener('click', e => {
    const closeBtn = e.target.closest('.tab-close');
    if (closeBtn) {
      closeTab(closeBtn.dataset.nid);
      return;
    }
    const tab = e.target.closest('.tab');
    if (!tab) return;
    if (!state.openTabs.includes(tab.dataset.nid)) state.openTabs.push(tab.dataset.nid);
    loadNote(tab.dataset.nid);
  });

  document.getElementById('btn-new-note').addEventListener('click', () => createNote());
  document.getElementById('btn-tabs-new-note').addEventListener('click', () => createNote());
  document.getElementById('btn-new-folder').addEventListener('click', () => {
    showModal('New Folder', 'Folder name...', name => { if (name) createFolder(name); });
  });
  document.getElementById('sidebar-toggle-btn').addEventListener('click', () => toggleSidebar());
  renameActiveNoteButton.addEventListener('click', () => {
    if (state.activeTab) renameNoteById(state.activeTab);
  });
  document.getElementById('m-about').addEventListener('click', e => {
    e.stopPropagation();
    openOverlay('about-overlay');
  });
  sidebarContextMenu.addEventListener('click', e => {
    const button = e.target.closest('[data-context-action]');
    if (!button || !sidebarContextTarget) return;
    const action = button.dataset.contextAction;
    const target = sidebarContextTarget;
    closeSidebarContextMenu();
    if (target.type === 'folder') {
      if (action === 'new-note') {
        showModal('New Note', 'Note name...', name => { if (name) createNote(target.id, name); });
      } else if (action === 'new-folder') {
        showModal('New Folder', 'Folder name...', name => { if (name) createFolder(name); });
      } else if (action === 'rename') {
        const folder = state.folders.find(item => item.id === target.id);
        if (!folder) return;
        showModal('Rename Folder', folder.name, name => {
          if (name) {
            folder.name = name;
            renderSidebar(sidebarSearch.value);
            save();
          }
        });
      } else if (action === 'delete') {
        showConfirm('Delete Folder', 'Delete this folder and all its notes?', () => {
          Object.values(state.notes).filter(note => note.folderId === target.id).forEach(note => {
            closeTab(note.id, true);
            delete state.notes[note.id];
          });
          state.folders = state.folders.filter(folder => folder.id !== target.id);
          renderSidebar(sidebarSearch.value);
          renderTabs();
          save();
        });
      }
    } else if (target.type === 'empty') {
      if (action === 'new-note') {
        showModal('New Note', 'Note name...', name => { if (name) createNote(null, name); });
      } else if (action === 'new-folder') {
        showModal('New Folder', 'Folder name...', name => { if (name) createFolder(name); });
      }
      } else if (target.type === 'note') {
        if (action === 'rename') {
          renameNoteById(target.id);
        } else if (action === 'delete') {
        showConfirm('Delete Note', 'Delete this note?', () => {
          closeTab(target.id, true);
          delete state.notes[target.id];
          renderSidebar(sidebarSearch.value);
          save();
        });
      }
    }
  });

  document.getElementById('modal-cancel').addEventListener('click', closeModal);
  document.getElementById('modal-ok').addEventListener('click', () => {
    const value = document.getElementById('modal-input').value.trim();
    if (modalCallback) modalCallback(value);
    closeModal();
  });
  document.getElementById('modal-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('modal-ok').click();
    if (e.key === 'Escape') closeModal();
  });
  modalOverlay.addEventListener('click', e => {
    if (e.target === modalOverlay) closeModal();
  });
  document.getElementById('confirm-no').addEventListener('click', () => closeConfirm());
  document.getElementById('confirm-yes').addEventListener('click', () => closeConfirm(true));
  confirmOverlay.addEventListener('click', e => {
    if (e.target === confirmOverlay) closeConfirm();
  });

  document.getElementById('about-close').addEventListener('click', () => closeOverlay('about-overlay'));
  document.getElementById('theme-cancel').addEventListener('click', () => closeOverlay('theme-overlay'));
  document.getElementById('theme-reset').addEventListener('click', () => {
    state.customTheme = null;
    clearCustomTheme();
    document.documentElement.dataset.theme = '';
    themeSelect.value = '';
    localStorage.setItem('notepad_theme', '');
    fillThemeEditor(DEFAULT_THEME);
    save();
    closeOverlay('theme-overlay');
  });
  document.getElementById('theme-save').addEventListener('click', () => {
    state.customTheme = getThemeEditorData();
    applyCustomTheme(state.customTheme);
    document.documentElement.dataset.theme = 'custom';
    themeSelect.value = 'custom';
    localStorage.setItem('notepad_theme', 'custom');
    save();
    closeOverlay('theme-overlay');
  });

  [aboutOverlay, themeOverlay].forEach(overlay => {
    overlay.addEventListener('click', e => {
      if (e.target === overlay) overlay.classList.remove('open');
    });
  });

  sidebarSearch.addEventListener('input', e => renderSidebar(e.target.value));

  statusLang.addEventListener('click', e => {
    e.stopPropagation();
    document.getElementById('lang-picker').classList.toggle('open');
  });

  document.querySelectorAll('.lang-opt').forEach(opt => {
    opt.addEventListener('click', e => {
      e.stopPropagation();
      const note = getActiveNote();
      const nextLang = opt.dataset.lang;
      if (note) note.lang = nextLang;
      syncActiveLangUI(nextLang);
      syncExportMenuLabel();
      document.getElementById('lang-picker').classList.remove('open');
      renderHighlight();
      renderMarkdownPreview();
      save();
    });
  });

  markdownToggle.addEventListener('click', () => {
    const note = getActiveNote();
    if (!note || !supportsResultPreview(note.lang)) return;
    state.markdownPreview = !state.markdownPreview;
    renderMarkdownPreview();
    syncActiveLangUI(note.lang);
    save();
  });

  themeSelect.addEventListener('change', e => {
    const theme = e.target.value;
    document.documentElement.dataset.theme = theme;
    if (theme === 'custom') {
      const customTheme = state.customTheme || getThemeEditorData();
      state.customTheme = customTheme;
      applyCustomTheme(customTheme);
      fillThemeEditor(customTheme);
      save();
    } else {
      clearCustomTheme();
    }
    localStorage.setItem('notepad_theme', theme);
  });

  window.addEventListener('dragenter', e => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    showDropOverlay();
  });

  window.addEventListener('dragover', e => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    showDropOverlay();
  });

  window.addEventListener('dragleave', e => {
    if (!isFileDrag(e)) return;
    if (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight) {
      hideDropOverlay();
    }
  });

  dropOverlay.addEventListener('dragenter', e => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    showDropOverlay();
  });

  dropOverlay.addEventListener('dragover', e => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    showDropOverlay();
  });

  dropOverlay.addEventListener('drop', async e => {
    if (!e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault();
    hideDropOverlay();
    await importDroppedFiles(e.dataTransfer.files);
  });

  window.addEventListener('drop', async e => {
    if (!e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault();
    hideDropOverlay();
    await importDroppedFiles(e.dataTransfer.files);
  });

  window.addEventListener('blur', () => {
    hideDropOverlay();
  });

  let isResizing = false;
  let resizeStartX = 0;
  let resizeStartW = 0;

  resizeHandle.addEventListener('mousedown', e => {
    isResizing = true;
    resizeStartX = e.clientX;
    resizeStartW = sidebar.offsetWidth;
    resizeHandle.classList.add('resizing');
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  });

  document.addEventListener('mousemove', e => {
    if (!isResizing) return;
    const width = Math.max(140, Math.min(400, resizeStartW + e.clientX - resizeStartX));
    sidebar.style.width = `${width}px`;
    document.documentElement.style.setProperty('--sidebar-w', `${width}px`);
  });

  document.addEventListener('mouseup', () => {
    if (!isResizing) return;
    isResizing = false;
    resizeHandle.classList.remove('resizing');
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  });
}

function initDefaults() {
  if (state.folders.length || Object.keys(state.notes).length) return;
  const fid = uid();
  const nid = uid();
  state.folders.push({ id: fid, name: 'Personal', open: true });
  state.notes[nid] = {
    id: nid,
    folderId: fid,
    name: 'Welcome',
    content: '# Welcome to Notepad by Aeonfree\n\nA clean, minimal code editor and notepad.\n\nFeatures:\n  - Folders with drag-and-drop notes\n  - Multiple tabs\n  - Autosave after typing stops\n  - Word count, line and column in the status bar\n  - Language selector and lightweight syntax highlighting\n  - Theme presets plus a custom theme editor\n  - Markdown split preview for result viewing\n  - Drag and drop text or markdown file import\n\nWebsite:\n  https://aeonfree.com',
    lang: 'Markdown',
    modified: false
  };
  state.openTabs = [nid];
  state.activeTab = nid;
  save();
}

function applyInitialSettings() {
  const savedTheme = localStorage.getItem('notepad_theme') || '';
  document.documentElement.dataset.theme = savedTheme;
  themeSelect.value = savedTheme;
  if (savedTheme === 'custom' && state.customTheme) applyCustomTheme(state.customTheme);
  fillThemeEditor(state.customTheme || DEFAULT_THEME);

  const whiteSpace = state.wordWrap ? 'pre-wrap' : 'pre';
  const overflowWrap = state.wordWrap ? 'break-word' : 'normal';
  editor.style.whiteSpace = whiteSpace;
  editor.style.overflowWrap = overflowWrap;
  highlightLayer.style.whiteSpace = whiteSpace;
  highlightLayer.style.overflowWrap = overflowWrap;

  editor.style.fontSize = `${state.fontSize || 13}px`;
  highlightLayer.style.fontSize = `${state.fontSize || 13}px`;
  markdownPreview.style.fontSize = `${state.fontSize || 13}px`;
  lineNums.style.fontSize = `${state.fontSize || 13}px`;
  editor.style.lineHeight = '1.6';
  highlightLayer.style.lineHeight = '1.6';
  markdownPreview.style.lineHeight = '1.7';
  lineNums.style.lineHeight = '1.6';
}

load();
initDefaults();
bindEvents();
applyInitialSettings();

if (state.openTabs.length > 0 && state.activeTab && state.notes[state.activeTab]) {
  loadNote(state.activeTab);
} else if (state.openTabs.length > 0) {
  const first = state.openTabs.find(id => state.notes[id]);
  if (first) loadNote(first);
  else showEmpty();
} else {
  showEmpty();
}

renderSidebar();
renderTabs();
updateStatus();
updateLineNumbers();
renderHighlight();
renderMarkdownPreview();
