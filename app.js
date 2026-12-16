import { convert, imageExtensions } from './conversions.js';

const ham = document.getElementById('ham');
const drawer = document.getElementById('drawer');

function setDrawer(open) {
  drawer.classList.toggle('open', open);
  ham.classList.toggle('open', open);
  ham.setAttribute('aria-expanded', String(open));
  document.body.style.overflow = open ? 'hidden' : '';
}

ham.addEventListener('click', () => setDrawer(!drawer.classList.contains('open')));
drawer.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setDrawer(false)));
document.addEventListener('click', event => {
  if (drawer.classList.contains('open') && !drawer.contains(event.target) && !ham.contains(event.target)) {
    setDrawer(false);
  }
});

const labels = {
  merge: 'Merge PDFs →',
  jpg: 'Convert to JPG →',
  word: 'Convert to Word →',
  ppt: 'Convert to PPT →',
  cpdf: 'Compress PDF →',
  cimg: 'Compress Images →',
};

function download({ blob, name }) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function setupTool(tool, label) {
  const element = id => document.getElementById(id + '-' + tool);
  const input = element('in');
  const dropZone = element('dz');
  const list = element('fl');
  const button = element('ab');
  const progressBar = element('pg');
  const fill = element('pf');
  const status = element('st');
  const quality = element('qs');
  const allowedExtensions = tool === 'cimg' ? imageExtensions : ['pdf'];
  let files = [];
  let busy = false;
  let result;

  function showStatus(message, style = '') {
    status.textContent = message;
    status.className = 'status on ' + style;
  }

  function render() {
    result = undefined;
    list.replaceChildren();
    for (const [index, file] of files.entries()) {
      const row = document.createElement('div');
      row.className = 'fitem';
      const name = document.createElement('span');
      name.textContent = (tool === 'cimg' ? '🖼️ ' : '📄 ') + file.name;
      const size = document.createElement('span');
      size.className = 'sz';
      size.textContent = file.size >= 1048576 ? (file.size / 1048576).toFixed(1) + ' MB' : Math.ceil(file.size / 1024) + ' KB';
      const remove = document.createElement('button');
      remove.className = 'frm';
      remove.setAttribute('aria-label', 'Remove');
      remove.textContent = '✕';
      remove.addEventListener('click', () => {
        if (busy) return;
        files.splice(index, 1);
        render();
      });
      row.append(name, size, remove);
      list.append(row);
    }
    const hasFiles = files.length > 0;
    list.classList.toggle('on', hasFiles);
    button.classList.toggle('on', hasFiles);
    element('qr')?.classList.toggle('on', hasFiles);
    progressBar.classList.remove('on');
    status.className = 'status';
    status.textContent = '';
    button.textContent = label;
  }

  function addFiles(selection) {
    if (busy) return;
    const valid = [...selection].filter(file => allowedExtensions.includes(file.name.split('.').pop().toLowerCase()));
    if (valid.length === 0) return;
    files = input.multiple ? files.concat(valid) : valid.slice(0, 1);
    render();
  }

  input.addEventListener('change', () => {
    addFiles(input.files);
    input.value = '';
  });
  dropZone.addEventListener('dragover', event => {
    event.preventDefault();
    dropZone.classList.toggle('over', !busy);
  });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('over'));
  dropZone.addEventListener('drop', event => {
    event.preventDefault();
    dropZone.classList.remove('over');
    addFiles(event.dataTransfer.files);
  });
  dropZone.addEventListener('keydown', event => {
    if (event.target === dropZone && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      if (!busy) input.click();
    }
  });
  quality?.addEventListener('input', () => {
    element('qv').textContent = tool === 'cpdf' ? ['Low', 'Medium', 'High'][Number(quality.value) - 1] : quality.value + '%';
    render();
  });
  button.addEventListener('click', async () => {
    if (busy || files.length === 0) return;
    if (result) {
      download(result);
      return;
    }

    busy = input.disabled = button.disabled = true;
    if (quality) quality.disabled = true;
    for (const remove of list.querySelectorAll('button')) remove.disabled = true;
    button.textContent = 'Processing…';
    progressBar.classList.add('on');
    fill.style.width = '0%';
    showStatus('Processing…');
    try {
      result = await convert(tool, files, quality?.value, (done, total) => {
        fill.style.width = (95 * done / total) + '%';
      });
      fill.style.width = '100%';
      showStatus(result.message, 'ok');
      button.textContent = '⬇ Download File';
    } catch (error) {
      progressBar.classList.remove('on');
      showStatus(error.message || 'Could not process the selected file.', 'err');
      button.textContent = label;
    } finally {
      busy = input.disabled = button.disabled = false;
      if (quality) quality.disabled = false;
      for (const remove of list.querySelectorAll('button')) remove.disabled = false;
    }
  });
}

Object.entries(labels).forEach(([tool, label]) => setupTool(tool, label));

const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      entry.target.classList.add('in');
      observer.unobserve(entry.target);
    }
  }
}, { threshold: 0.08 });
document.querySelectorAll('.reveal').forEach(element => observer.observe(element));
