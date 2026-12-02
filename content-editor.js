(() => {
  'use strict';

  const content = window.DADLABContent;
  const labels = { paper: '论文', news: '学术活动', member: '成员简介', photo: '日常照片' };
  const byId = id => document.getElementById(id);
  const form = byId('edit');
  const fields = form.elements;
  const save = byId('save-entry');
  const generate = byId('generate-entry');
  const generateAll = byId('generate-all');
  const publish = byId('publish-github');
  const generatedPreview = byId('generated-preview');
  const status = byId('status');
  const formStatus = byId('form-status');
  const preview = byId('image-preview');
  const paperFile = byId('paper-file');
  const paperImport = byId('paper-import');
  const imageExtensions = ['jpg', 'jpeg', 'png', 'webp'];
  const imageAccept = imageExtensions.map(extension => '.' + extension).join(',');
  const paperImportStatus = byId('paper-import-status');
  const paperCancel = byId('paper-cancel-import');
  const paperPreview = byId('paper-preview');
  let hasFormattedBody = false;
  let paperPdf = '';
  let selection = 0;
  let busy = false;
  let pendingPaper;
  let catalog;
  let localSession;
  let unsavedSite = false;
  let editing = null;
  let selectedImage = '';
  let previewUrl = '';

  for (const [group, label] of Object.entries(content.groups)) fields.group.add(new Option(label, group));
  for (const key of ['research', 'technology']) {
    for (const category of window.DADLAB.categories[key]) fields[key].add(new Option(category.title, category.id));
  }

  function syncFields() {
    const type = fields.type.value;
    const paper = type === 'paper';
    const article = paper || type === 'news';
    const formatted = type !== 'photo' && hasFormattedBody;
    byId('file-label').textContent = paper ? '选择论文文件' : '导入' + labels[type] + '文件';
    paperFile.accept = type === 'photo' ? imageAccept : '.docx,.pdf,' + imageAccept;
    byId('paper-file-help').textContent = type === 'photo'
      ? '选择或拖入 JPG、PNG 或 WebP。照片上的文字可用于建议标题。'
      : '选择或拖入 Word（.docx）、PDF、JPG、PNG 或 WebP。用本地编辑器可识别图片中的文字。';
    byId('paper-preview-panel').hidden = !formatted;
    const visible = {
      date: article, source: article, group: type === 'member', body: type !== 'photo' && !formatted,
      research: type === 'paper', technology: type === 'paper',
    };
    for (const [name, show] of Object.entries(visible)) {
      form.querySelector('[data-field="' + name + '"]').hidden = !show;
      fields[name].disabled = !show;
      fields[name].required = show && name !== 'source';
    }
    fields.image.required = type !== 'news' && !selectedImage;
  }

  function showPreview(src) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = '';
    if (src instanceof File) {
      previewUrl = URL.createObjectURL(src);
      src = previewUrl;
    }
    preview.hidden = !src;
    if (src) preview.src = src;
    else preview.removeAttribute('src');
  }

  function select(item) {
    selection++;
    finishPaperImport();
    paperImportStatus.textContent = '';
    editing = item;
    form.reset();
    const html = item?.type === 'paper' ? item.paperHtml : item?.formattedHtml;
    hasFormattedBody = Boolean(html);
    paperPdf = item?.pdf || '';
    paperPreview.replaceChildren();
    if (hasFormattedBody) paperPreview.append(...content.normalizeDocument(html, item.type).childNodes);
    fields.type.disabled = Boolean(item);
    selectedImage = item?.image || '';
    if (item) {
      for (const name of ['type', 'title', 'date', 'group', 'research', 'technology', 'body', 'source']) {
        if (item[name]) fields[name].value = item[name];
      }
    }
    showPreview(selectedImage);
    byId('form-heading').textContent = item ? '编辑条目' : '添加条目';
    byId('cancel-edit').hidden = !item;
    formStatus.textContent = '';
    syncFields();
  }

  function renderList() {
    const list = byId('items');
    list.replaceChildren();
    for (const item of catalog.items) {
      const row = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = labels[item.type] + ' · ' + item.title;
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = '编辑';
      edit.setAttribute('aria-label', '编辑 ' + item.title);
      edit.onclick = () => {
        select(item);
        fields.title.focus();
      };
      row.append(label, edit);
      list.append(row);
    }
    byId('empty-list').hidden = Boolean(catalog.items.length);
  }

  function open(value, message, imported = false) {
    catalog = value;
    unsavedSite = imported;
    select(null);
    renderList();
    byId('entries').hidden = false;
    form.hidden = false;
    byId('new-file').hidden = true;
    byId('download').disabled = false;
    status.textContent = message;
    syncPublishing();
  }

  async function prepareImage(file) {
    return file ? window.DADLABPaperImport.resizeImage(file) : selectedImage;
  }

  fields.type.onchange = () => {
    selection++;
    finishPaperImport();
    paperImportStatus.textContent = '';
    hasFormattedBody = false;
    paperPdf = '';
    paperPreview.replaceChildren();
    paperFile.value = '';
    syncFields();
  };

  function syncPublishing() {
    generate.hidden = generateAll.hidden = publish.hidden = !localSession;
    generate.disabled = generateAll.disabled = busy || !catalog;
    publish.disabled = busy || !catalog || unsavedSite;
  }

  async function editorAction(action, payload) {
    const response = await fetch('/_editor/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-DADLab-Editor': localSession.token },
      body: JSON.stringify({ revision: localSession.revision, ...payload }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '本地编辑器操作未完成。');
    return result;
  }

  async function generateSite(item) {
    const items = catalog.items.map(item => item.type === 'paper' ? content.cleanPaperItem(item) : item);
    const next = content.parse({ ...catalog, items });
    const result = await editorAction('generate', { catalog: next });
    localSession.revision = result.revision;
    catalog = content.parse(result.catalog || next);
    unsavedSite = false;
    const previewUrls = {
      paper: 'article.html?id=upload-paper-',
      news: 'article.html?id=upload-news-',
      member: 'member.html?id=',
    };
    generatedPreview.href = previewUrls[item?.type] ? previewUrls[item.type] + encodeURIComponent(item.id) :
      item?.type === 'photo' ? 'life.html#life-gallery' : 'index.html';
    generatedPreview.hidden = false;
    status.textContent = '新版网页已生成，可以预览或发布到 GitHub。';
  }

  generateAll.onclick = async () => {
    if (busy) return;
    setBusy(true);
    status.textContent = '正在生成网页…';
    try { await generateSite(); }
    catch (error) { status.textContent = '生成失败。' + error.message; }
    finally { setBusy(false); }
  };

  publish.onclick = async () => {
    if (busy || unsavedSite) return;
    setBusy(true);
    status.textContent = '正在向 DADLab 的 GitHub 仓库发布，请保留此页面…';
    try {
      const result = await editorAction('publish');
      const link = document.createElement('a');
      link.href = 'https://github.com/DADLab-web/dadlab-website/commit/' + result.commit;
      link.textContent = '查看 GitHub 提交 ↗';
      link.target = '_blank';
      link.rel = 'noopener';
      status.replaceChildren(result.changed ? '已推送到 GitHub，Pages 部署状态可在仓库中查看。 ' : 'GitHub 已是当前版本。 ', link);
    } catch (error) {
      status.textContent = '发布失败。' + error.message;
    } finally {
      setBusy(false);
    }
  };

  function setBusy(value) {
    busy = value;
    save.disabled = value;
    paperFile.disabled = value;
    syncPublishing();
  }

  function finishPaperImport() {
    if (!pendingPaper) return;
    pendingPaper = undefined;
    paperCancel.hidden = true;
    setBusy(false);
  }

  async function importContent(file) {
    if (!file || busy) return;
    const type = fields.type.value;
    const extension = file.name.split('.').pop().toLowerCase();
    const isImage = imageExtensions.includes(extension);
    if (!isImage && (type === 'photo' || !['docx', 'pdf'].includes(extension))) {
      paperImportStatus.textContent = type === 'photo'
        ? '导入失败。请选择 JPG、PNG 或 WebP 图片。'
        : '导入失败。请选择 Word（.docx）、PDF、JPG、PNG 或 WebP 文件。';
      return;
    }

    const request = Symbol();
    pendingPaper = request;
    const editor = window.DADLABPaperImport;
    setBusy(true);
    paperCancel.hidden = false;
    paperImportStatus.textContent = '正在读取 ' + file.name + '…';
    const recognize = localSession ? async image => (await editorAction('ocr', { image })).lines : undefined;

    try {
      let result;
      if (isImage) {
        const image = await prepareImage(file);
        const lines = recognize ? await recognize(image) : [];
        const title = lines[0]?.slice(0, 300) || file.name.replace(/\.[^.]+$/, '');
        const body = editor.textBlock(lines.length > 1 ? lines.slice(1) : lines);
        result = {
          title, html: type === 'photo' ? '' : body.innerHTML,
          image: type === 'member' ? editor.coverFromTitle(title) : image,
          message: lines.length ? '已识别图片文字，请核对标题和内容。' :
            recognize ? '已导入图片，图中未识别出文字。' : '已导入图片。用本地编辑器可以识别图片文字。',
        };
      } else {
        const read = extension === 'docx' ? editor.word : editor.pdf;
        result = await read(file, { type, recognize });
      }
      if (pendingPaper !== request) return;

      fields.title.value = result.title;
      if (!fields.source.value && result.source) fields.source.value = result.source;
      paperPdf = result.pdf || '';
      if (result.html) {
        fields.body.value = '';
        hasFormattedBody = true;
        paperPreview.replaceChildren(...content.normalizeDocument(result.html, type).childNodes);
      }
      if (!fields.image.files.length && (type !== 'member' || !selectedImage)) {
        selectedImage = result.image;
        showPreview(selectedImage);
      }
      syncFields();
      paperImportStatus.textContent = result.message;
    } catch (error) {
      if (pendingPaper === request) paperImportStatus.textContent = '导入失败。' + error.message;
    } finally {
      if (pendingPaper === request) finishPaperImport();
    }
  }

  paperFile.onchange = () => {
    const file = paperFile.files[0];
    paperFile.value = '';
    importContent(file);
  };
  paperCancel.onclick = () => {
    finishPaperImport();
    paperImportStatus.textContent = '已停止本次导入，可以重新选择文件。';
    paperFile.focus();
  };
  paperImport.ondragover = event => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  };
  paperImport.ondrop = event => {
    event.preventDefault();
    if (busy) return;
    const files = event.dataTransfer.files;
    if (files.length > 1) {
      paperImportStatus.textContent = '请一次拖入一个文件。';
      return;
    }
    importContent(files[0]);
  };

  byId('paper-use-text').onclick = () => {
    fields.body.value = paperPreview.innerText.trim();
    hasFormattedBody = false;
    paperPreview.replaceChildren();
    syncFields();
    fields.body.focus();
  };
  fields.image.onchange = () => showPreview(fields.image.files[0] || selectedImage);
  byId('cancel-edit').onclick = () => select(null);

  byId('import').onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      open(content.parse(JSON.parse(await file.text())), '已打开内容文件，可继续添加或编辑。', true);
    } catch (error) {
      status.textContent = '读取失败。' + error.message;
    } finally {
      event.target.value = '';
    }
  };

  byId('new-file').onclick = () => open(content.empty(), '已创建空文件。', true);
  const storedMedia = /assets\/uploads\/[a-f0-9]{64}\.(?:jpg|png|gif|webp|pdf)/g;

  async function exportCatalog() {
    const serialized = JSON.stringify(catalog, null, 2);
    const paths = [...new Set(serialized.match(storedMedia) || [])];
    if (!paths.length) return serialized;
    if (location.protocol === 'file:') throw new Error('请通过「启动内容编辑器」打开网页，再下载完整内容包。');

    const exported = new Map();
    await Promise.all(paths.map(async path => {
      const response = await fetch(path);
      if (!response.ok) throw new Error('部分图片或 PDF 无法读取。');
      const file = await response.blob();
      const value = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('无法读取媒体文件。'));
        reader.readAsDataURL(file);
      });
      exported.set(path, value);
    }));
    return serialized.replace(storedMedia, path => exported.get(path));
  }

  byId('download').onclick = async () => {
    if (busy) return;
    setBusy(true);
    status.textContent = '正在打包内容和图片…';
    try {
      const file = new Blob([await exportCatalog(), '\n'], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'site-content.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = '内容文件已生成。上传至京东云的 content/site-content.json 后，刷新网站查看。';
    } catch (error) {
      status.textContent = '下载失败。' + error.message;
    } finally {
      setBusy(false);
    }
  };

  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const generateNow = event.submitter === generate && localSession;
    const type = fields.type.value;
    const revision = selection;
    const formatted = type !== 'photo' && hasFormattedBody ? content.normalizeDocument(paperPreview.innerHTML, type) : null;
    const attachment = paperPdf;
    const previous = editing;
    const target = catalog;
    const values = new FormData(form);
    const file = fields.image.files[0];
    formStatus.textContent = '正在保存条目…';
    try {
      const id = previous?.id ?? Array.from(crypto.getRandomValues(new Uint8Array(12)),
        byte => byte.toString(16).padStart(2, '0')).join('');
      let item = { type, id, title: fields.title.value.trim(), image: await prepareImage(file) };
      for (const key of ['date', 'group', 'research', 'technology', 'body', 'source']) {
        if (values.has(key)) item[key] = values.get(key).trim();
      }
      if (target !== catalog || revision !== selection) return;
      if (formatted) {
        if (type === 'paper') {
          item.paperHtml = formatted.innerHTML;
          item.source ||= formatted.dataset.paperSource || '';
        } else {
          item.formattedHtml = formatted.innerHTML;
        }
        item.body = formatted.textContent.trim() || (formatted.querySelector('img') ? '插图' : '');
      }
      if (type === 'paper' && attachment) item.pdf = attachment;
      if (type === 'paper') item = content.cleanPaperItem(item);
      if (!content.valid(item)) throw new Error('请检查必填项、日期、图片和原文链接。');
      if (previous) catalog.items[catalog.items.indexOf(previous)] = item;
      else catalog.items.push(item);
      unsavedSite = true;
      if (generateNow) {
        status.textContent = '正在生成网页…';
        try { await generateSite(item); }
        catch (error) { status.textContent = '条目已保存到当前编辑页。生成失败。' + error.message; }
      }
      renderList();
      select(null);
      if (!generateNow) formStatus.textContent = '已保存条目。可生成网页或下载内容包。';
    } catch (error) {
      formStatus.textContent = '保存失败。' + error.message;
    } finally {
      setBusy(false);
    }
  };

  if (location.protocol === 'file:') {
    status.textContent = '打开上次上传的 site-content.json，或在首次发布时创建空文件。';
    byId('new-file').hidden = false;
  } else {
    const service = location.hostname === '127.0.0.1'
      ? fetch('/_editor/status', { cache: 'no-store' }).then(response => response.ok ? response.json() : null).catch(() => null)
      : Promise.resolve(null);
    service.then(session => {
      if (session?.token && session.revision) localSession = session;
      return content.load();
    }).then(value => open(value, '已读取网站当前的内容文件。')).catch(error => {
      status.textContent = error.message + ' 可以手动打开上次上传的文件。';
      byId('new-file').hidden = false;
    });
  }
})();
