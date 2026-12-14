const DB_NAME = 'local-drive-v1';
const DB_VERSION = 1;
const $ = id => document.getElementById(id);
const state = { db: null, folders: [], files: [], currentFolder: null, query: '', sortAsc: true, urls: [] };
const dbReady = openDatabase();
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('folders', { keyPath: 'id' });
      db.createObjectStore('files', { keyPath: 'id' });
    };
    request.onsuccess = () => { state.db = request.result; resolve(state.db); };
    request.onerror = () => reject(request.error);
  });
}
function allFrom(storeName) {
  return new Promise((resolve, reject) => {
    const req = state.db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function putRecord(storeName, value) {
  return new Promise((resolve, reject) => {
    const req = state.db.transaction(storeName, 'readwrite').objectStore(storeName).put(value);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}
function removeRecord(storeName, id) {
  return new Promise((resolve, reject) => {
    const req = state.db.transaction(storeName, 'readwrite').objectStore(storeName).delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}
async function refresh() {
  await dbReady;
  [state.folders, state.files] = await Promise.all([allFrom('folders'), allFrom('files')]);
  if (state.currentFolder && !state.folders.some(folder => folder.id === state.currentFolder)) state.currentFolder = null;
  render(); updateStorage();
  if (!state.screenshotSignaled) { state.screenshotSignaled = true; window.websim?.screenshotReady?.(); }
}
function esc(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}
function formatSize(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return (bytes / (1024 ** index)).toFixed(index ? 1 : 0) + ' ' + units[index];
}
function fileGlyph(type = '') {
  if (type.startsWith('image/')) return '▧';
  if (type.startsWith('video/')) return '▷';
  if (type.startsWith('audio/')) return '♫';
  if (type.includes('pdf')) return '▤';
  if (type.includes('text') || type.includes('document')) return '≡';
  if (type.includes('zip') || type.includes('compressed')) return '▦';
  return '◈';
}
function render() {
  state.urls.forEach(url => URL.revokeObjectURL(url)); state.urls = [];
  const searching = !!state.query.trim();
  const activeFiles = (searching ? state.files : state.files.filter(f => f.parentId === state.currentFolder))
    .filter(f => !searching || f.name.toLocaleLowerCase('tr').includes(state.query.trim().toLocaleLowerCase('tr')));
  const visibleFolders = (searching ? state.folders.filter(f => f.name.toLocaleLowerCase('tr').includes(state.query.trim().toLocaleLowerCase('tr')))
    : state.folders.filter(f => f.parentId === state.currentFolder));
  const sort = (a, b) => a.name.localeCompare(b.name, 'tr') * (state.sortAsc ? 1 : -1);
  visibleFolders.sort(sort); activeFiles.sort(sort);
  $('sortButton').innerHTML = (state.sortAsc ? '↑' : '↓') + ' <span>Adı</span>';
  const current = state.folders.find(f => f.id === state.currentFolder);
  $('pageTitle').textContent = searching ? 'Arama sonuçları' : (current ? current.name : 'Dosyalarım');
  $('itemCount').textContent = searching ? (visibleFolders.length + activeFiles.length) + ' sonuç bulundu.' : visibleFolders.length + ' klasör · ' + activeFiles.length + ' dosya';
  renderBreadcrumbs();
  const isEmpty = !visibleFolders.length && !activeFiles.length;
  $('emptyState').hidden = !isEmpty; $('fileArea').hidden = isEmpty;
  $('emptyState').querySelector('h2').textContent = state.query ? 'Sonuç bulunamadı' : 'Burada henüz bir şey yok';
  $('emptyState').querySelector('p').textContent = state.query ? 'Başka bir adla aramayı deneyin.' : 'Dosyaları buraya sürükleyin ya da yükleyerek başlayın.';
  $('folderSectionLabel').hidden = !visibleFolders.length;
  $('folderGrid').innerHTML = visibleFolders.map(f => '<button class="folder-card" data-folder="' + esc(f.id) + '"><span class="folder-glyph">▰</span><span class="folder-name">' + esc(f.name) + '</span><span class="folder-arrow">›</span></button>').join('');
  $('fileSectionLabel').hidden = !activeFiles.length;
  $('fileGrid').innerHTML = activeFiles.map(file => {
    const isImage = file.type && file.type.startsWith('image/');
    const isPdf = (file.type || '').toLowerCase() === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const url = (isImage || isPdf) ? URL.createObjectURL(isPdf ? new Blob([file.blob], { type: 'application/pdf' }) : file.blob) : '';
    if (url) state.urls.push(url);
    const preview = isImage ? '<img src="' + url + '" alt="">' : isPdf ? '<iframe class="pdf-frame" src="' + url + '#page=1&toolbar=0&navpanes=0" title="' + esc(file.name) + ' PDF önizlemesi" loading="lazy"></iframe>' : '<span class="file-type-icon">' + fileGlyph(file.type) + '</span>';
    return '<article class="file-card" data-file-card="' + esc(file.id) + '"><div class="file-preview" data-open="' + esc(file.id) + '" role="button" tabindex="0" aria-label="' + esc(file.name) + ' dosyasını aç">' + preview + '</div><div class="file-details"><span class="file-mini-icon">' + fileGlyph(file.type) + '</span><div class="file-info"><div class="file-name" title="' + esc(file.name) + '">' + esc(file.name) + '</div><div class="file-size">' + formatSize(file.size) + '</div></div></div><div class="file-actions"><button class="file-action" data-download="' + esc(file.id) + '" title="İndir" aria-label="' + esc(file.name) + ' indir">↓</button><button class="file-action context-delete" data-delete="' + esc(file.id) + '" title="Sil" aria-label="' + esc(file.name) + ' sil">×</button></div></article>';
  }).join('');
}
function renderBreadcrumbs() {
  if (state.query) { $('breadcrumbs').innerHTML = '<button class="crumb" data-home>Dosyalarım</button><span class="crumb-sep">›</span><span class="crumb current">Arama</span>'; return; }
  const chain = []; let folder = state.folders.find(item => item.id === state.currentFolder);
  while (folder) { chain.unshift(folder); folder = state.folders.find(item => item.id === folder.parentId); }
  let html = '<button class="crumb ' + (chain.length ? '' : 'current') + '" data-home>Dosyalarım</button>';
  html += chain.map((item, i) => '<span class="crumb-sep">›</span><button class="crumb ' + (i === chain.length - 1 ? 'current' : '') + '" data-folder="' + esc(item.id) + '">' + esc(item.name) + '</button>').join('');
  $('breadcrumbs').innerHTML = html;
}
async function updateStorage() {
  const used = state.files.reduce((sum, file) => sum + (file.size || 0), 0);
  let quota = 0; try { quota = (await navigator.storage?.estimate())?.quota || 0; } catch {}
  const ratio = quota ? Math.min(100, Math.round(used / quota * 100)) : 0;
  $('storageFill').style.width = ratio + '%'; $('storagePercent').textContent = ratio + '%';
  $('storageText').textContent = used ? formatSize(used) + ' kullanılıyor' : 'Henüz dosya eklenmedi';
}
let toastTimer;
function toast(message) {
  const element = $('toast'); element.textContent = message; element.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => element.classList.remove('show'), 2600);
}
function openFolderModal() { $('folderModal').hidden = false; $('folderName').value = ''; setTimeout(() => $('folderName').focus(), 0); }
function closeFolderModal() { $('folderModal').hidden = true; }
function chooseFiles() { $('fileInput').click(); }
async function addFiles(fileList) {
  if (!fileList || !fileList.length) return;
  try {
    await dbReady;
    for (const file of Array.from(fileList)) await putRecord('files', { id: crypto.randomUUID(), name: file.name, type: file.type || '', size: file.size, lastModified: file.lastModified, parentId: state.currentFolder, blob: file });
    await refresh(); toast(fileList.length + ' dosya bu cihaza eklendi');
  } catch (error) { console.error(error); toast('Dosyalar kaydedilemedi. Tarayıcı alanını kontrol edin.'); }
  $('fileInput').value = '';
}
function downloadFile(file) {
  const url = URL.createObjectURL(file.blob); const link = document.createElement('a');
  link.href = url; link.download = file.name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('newButton').addEventListener('click', openFolderModal);
$('uploadButton').addEventListener('click', chooseFiles); $('emptyUpload').addEventListener('click', chooseFiles);
$('fileInput').addEventListener('change', event => addFiles(event.target.files));
$('allFiles').addEventListener('click', () => { state.currentFolder = null; state.query = ''; $('searchInput').value = ''; render(); });
$('searchInput').addEventListener('input', event => { state.query = event.target.value; render(); });
$('sortButton').addEventListener('click', () => { state.sortAsc = !state.sortAsc; render(); });
$('folderForm').addEventListener('submit', async event => {
  event.preventDefault(); const name = $('folderName').value.trim(); if (!name) return;
  try { await putRecord('folders', { id: crypto.randomUUID(), name, parentId: state.currentFolder, createdAt: Date.now() }); closeFolderModal(); await refresh(); toast('Klasör oluşturuldu'); }
  catch { toast('Klasör oluşturulamadı'); }
});
$('closeModal').addEventListener('click', closeFolderModal); $('cancelModal').addEventListener('click', closeFolderModal);
$('folderModal').addEventListener('click', event => { if (event.target === $('folderModal')) closeFolderModal(); });
document.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); $('searchInput').focus(); }
  if ((event.key === 'Enter' || event.key === ' ') && event.target.closest('[data-open]')) { event.preventDefault(); event.target.closest('[data-open]').click(); }
  if (event.key === 'Escape') closeFolderModal();
});
document.addEventListener('click', async event => {
  const folderButton = event.target.closest('[data-folder]');
  if (folderButton) { state.currentFolder = folderButton.dataset.folder; state.query = ''; $('searchInput').value = ''; render(); return; }
  if (event.target.closest('[data-home]')) { state.currentFolder = null; state.query = ''; $('searchInput').value = ''; render(); return; }
  const openButton = event.target.closest('[data-open]');
  if (openButton) {
    const file = state.files.find(item => item.id === openButton.dataset.open);
    if (file) { const url = URL.createObjectURL(file.blob); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000); }
    return;
  }
  const downloadButton = event.target.closest('[data-download]');
  if (downloadButton) { const file = state.files.find(item => item.id === downloadButton.dataset.download); if (file) downloadFile(file); return; }
  const deleteButton = event.target.closest('[data-delete]');
  if (deleteButton) {
    const file = state.files.find(item => item.id === deleteButton.dataset.delete);
    if (file && confirm('“' + file.name + '” dosyası bu cihazdan silinsin mi?')) { await removeRecord('files', file.id); await refresh(); toast('Dosya silindi'); }
  }
});
const dropZone = $('dropZone');
['dragenter', 'dragover'].forEach(type => dropZone.addEventListener(type, event => { event.preventDefault(); $('dropHint').hidden = false; }));
['dragleave', 'dragend'].forEach(type => dropZone.addEventListener(type, event => { if (!dropZone.contains(event.relatedTarget)) $('dropHint').hidden = true; }));
dropZone.addEventListener('drop', event => { event.preventDefault(); $('dropHint').hidden = true; addFiles(event.dataTransfer.files); });
window.addEventListener('unhandledrejection', event => { console.error(event.reason); toast('Bir hata oluştu'); });
refresh().catch(error => { console.error(error); toast('Tarayıcı yerel depolaması açılamadı'); });
