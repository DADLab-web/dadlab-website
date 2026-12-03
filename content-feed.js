(() => {
  'use strict';

  const script = document.currentScript;
  // Set this once to an HTTPS file URL if the site and JD Cloud storage use different domains.
  const cloudContentUrl = '';
  const source = new URL(cloudContentUrl || 'content/site-content.json', script.src);
  const empty = () => ({ version: 1, items: [] });
  const groups = { lead: '负责人', current: '在研组员', alumni: '毕业组员' };
  const types = ['paper', 'news', 'member', 'photo'];

  function httpUrl(value) {
    if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return '';
    try { return new URL(value).href; } catch { return ''; }
  }

  const localMedia = /^assets\/uploads\/[a-f0-9]{64}\.(?:jpg|png|gif|webp)$/;
  const archiveMedia = /^assets\/[a-f0-9]{20}\.(?:jpe?g|png|gif|webp|svg|bmp|avif)$/i;
  const localPdf = /^assets\/uploads\/[a-f0-9]{64}\.pdf$/;

  function imageUrl(value) {
    if (typeof value === 'string' && localMedia.test(value)) return value;
    return typeof value === 'string' && /^data:image\/(?:jpeg|png|webp|gif);base64,[\w+/=]+$/.test(value)
      ? value : httpUrl(value);
  }

  function pdfUrl(value) {
    if (typeof value === 'string' && localPdf.test(value)) return value;
    return typeof value === 'string' && /^data:application\/pdf;base64,JVBERi0[\w+/=]+$/.test(value) ? value : '';
  }

  const paperTags = new Set([
    'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TFOOT',
    'TR', 'TD', 'TH', 'STRONG', 'EM', 'B', 'I', 'SUB', 'SUP', 'BR', 'HR', 'BLOCKQUOTE', 'A', 'IMG',
  ]);
  const discardedTags = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'SVG', 'MATH']);
  const footnote = /^(?:footnote|endnote)(?:-ref)?-[\w-]+$/;

  const endMarker = /^[–—－_*= -]*(?:END|全文完|完)[–—－_*= -]*$/i;
  const productionCredit = /^(?:撰稿|供稿|编辑|排版|责编|审核|责任编辑|校对)\s*[:：]/;
  const studioSignature = /^dad\s*lab\s*工作室$/i;
  const sourceLine = /^(?:原文链接|原文地址|DOI)\s*[:：]\s*(https?:\/\/\S+)\s*$/i;

  function trimPaper(body) {
    const blocks = [...body.children];
    const marker = blocks.findIndex(block =>
      /^P$|^H[1-6]$/.test(block.tagName) && !block.querySelector('img') && endMarker.test(block.textContent.trim()));
    if (marker >= 0) {
      for (let node = blocks[marker]; node;) {
        const next = node.nextSibling;
        node.remove();
        node = next;
      }
    }

    // Remove the editorial signature only in the trailing credit block.
    while (body.lastElementChild?.tagName === 'P') {
      const tail = body.lastElementChild;
      if (tail.querySelector('img')) break;
      const text = tail.textContent.trim();
      const match = text.match(sourceLine);
      if (match) body.dataset.paperSource ||= httpUrl(match[1]);
      else if (text && !productionCredit.test(text) && !studioSignature.test(text)) break;
      tail.remove();
    }
    return body;
  }

  function normalizeDocument(html, type = 'paper') {
    const archived = type === 'archive';
    const template = document.createElement('template');
    template.innerHTML = html;
    const body = element('div', '', 'paper-content');

    function copy(input, parent) {
      if (input.nodeType === Node.TEXT_NODE) {
        parent.append(document.createTextNode(input.data));
        return;
      }
      if (input.nodeType !== Node.ELEMENT_NODE || discardedTags.has(input.tagName)) return;
      const tag = input.tagName;
      if (!paperTags.has(tag)) {
        for (const child of input.childNodes) copy(child, parent);
        return;
      }
      const output = element(tag === 'H1' ? 'h2' : tag.toLowerCase());
      if (footnote.test(input.id)) output.id = input.id;
      if (tag === 'IMG') {
        const value = input.getAttribute('src');
        const src = archived && archiveMedia.test(value) ? value : imageUrl(value);
        if (!src) return;
        output.setAttribute('src', src);
        output.alt = input.getAttribute('alt') || '';
        output.loading = 'lazy';
      }
      if (tag === 'A') {
        const value = input.getAttribute('href') || '';
        const local = archived && /^article\.html\?id=[a-f0-9]{16}$/.test(value);
        const reference = value.startsWith('#') && footnote.test(value.slice(1));
        const href = local || reference ? value : httpUrl(value);
        if (href) output.setAttribute('href', href);
      }
      if (tag === 'TD' || tag === 'TH') {
        for (const name of ['rowspan', 'colspan']) {
          const span = Number(input.getAttribute(name));
          if (Number.isInteger(span) && span > 1 && span <= 100) output.setAttribute(name, String(span));
        }
      }
      if (tag === 'P' && input.classList.contains('paper-caption')) output.className = 'paper-caption';
      for (const child of input.childNodes) copy(child, output);
      if (tag === 'TABLE') {
        const scroll = element('div', '', 'paper-table');
        scroll.append(output);
        parent.append(scroll);
      } else {
        parent.append(output);
      }
    }
    for (const node of template.content.childNodes) copy(node, body);
    if (archived) {
      const caption = /^(?:(?:fig(?:ure)?\.?|table)\s*[A-Z]?\d+[a-z]?\s*[.:：]|[图表]\s*[A-Z]?\d+[a-z]?\s*[.：:、])/i;
      for (const paragraph of body.querySelectorAll('p')) {
        const text = paragraph.textContent.trim();
        if (!text && !paragraph.querySelector('img')) paragraph.remove();
        else if (caption.test(text)) paragraph.classList.add('paper-caption');
      }
    }
    return type === 'paper' ? trimPaper(body) : body;
  }

  function cleanPaperItem(item) {
    const html = item.paperHtml || paragraphs(item.body).map(node => node.outerHTML).join('');
    const formatted = normalizeDocument(html);
    const body = [...formatted.children].map(block => block.textContent.trim()).filter(Boolean).join('\n\n');
    const result = {
      ...item,
      body: body || formatted.textContent.trim() || (formatted.querySelector('img') ? '论文插图' : ''),
      source: item.source || formatted.dataset.paperSource || '',
    };
    if (item.paperHtml) result.paperHtml = formatted.innerHTML;
    return result;
  }

  function valid(item) {
    if (!item || !types.includes(item.type) || typeof item.id !== 'string' ||
        !/^[a-z0-9][a-z0-9-]{0,79}$/.test(item.id) ||
        typeof item.title !== 'string' || !item.title.trim()) return false;

    const { type, date, body, image, group, research, technology, source } = item;
    if (type === 'paper' || type === 'news') {
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString().slice(0, 10) !== date) return false;
    }
    if (type !== 'photo' && (typeof body !== 'string' || !body.trim())) return false;
    if ((type !== 'news' || image) && !imageUrl(image)) return false;
    if (source && !httpUrl(source)) return false;
    if (type === 'member' && !Object.hasOwn(groups, group)) return false;
    if ((type === 'news' || type === 'member') && item.formattedHtml != null &&
        typeof item.formattedHtml !== 'string') return false;
    if (type === 'paper') {
      if (item.paperHtml != null && typeof item.paperHtml !== 'string') return false;
      if (item.pdf && !pdfUrl(item.pdf)) return false;
      const categories = window.DADLAB.categories;
      return categories.research.some(category => category.id === research) &&
        categories.technology.some(category => category.id === technology);
    }
    return true;
  }

  function parse(value) {
    if (value?.version !== 1 || !Array.isArray(value.items)) throw new Error('内容文件格式不正确。');
    const seen = new Set();
    for (const item of value.items) {
      if (!valid(item)) throw new Error('有条目缺少必填资料或格式不正确。');
      const key = item.type + '/' + item.id;
      if (seen.has(key)) throw new Error('存在重复的内容条目。');
      seen.add(key);
    }
    return value;
  }

  function loadLocalContent() {
    return new Promise(resolve => {
      const local = document.createElement('script');
      local.src = new URL('content/site-content.local.js', script.src);
      local.onload = () => {
        try {
          resolve(parse(window.DADLABLocalContent));
        } catch (error) {
          console.warn('[DADLab] ' + error.message);
          resolve(empty());
        }
      };
      local.onerror = () => resolve(empty());
      document.head.append(local);
    });
  }

  async function load() {
    if (location.protocol === 'file:') return loadLocalContent();
    const response = await fetch(source, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('无法读取现有内容文件（HTTP ' + response.status + '）。');
    return parse(await response.json());
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function paragraphs(text) {
    return text.trim().split(/\n(?:[ \t]*\n)*/).map(line => element('p', line));
  }

  function photo(src, alt = '') {
    const image = element('img', '');
    image.src = imageUrl(src);
    image.alt = alt;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.draggable = false;
    return image;
  }

  function addArticles(items) {
    const articles = items.filter(item => item.type === 'paper' || item.type === 'news');
    if (!articles.length) return;
    const data = window.DADLAB;
    for (const original of articles) {
      const item = original.type === 'paper' ? cleanPaperItem(original) : original;
      const id = 'upload-' + item.type + '-' + item.id;
      if (Object.hasOwn(data.pages, id)) continue;
      const preview = imageUrl(item.image);
      const html = item.type === 'paper' ? item.paperHtml : item.formattedHtml;
      const formatted = html ? normalizeDocument(html, item.type) : null;
      const attachment = item.type === 'paper' ? pdfUrl(item.pdf) : '';
      const article = {
        id, title: item.title, date: item.date, preview, url: httpUrl(item.source),
        html: formatted?.outerHTML || paragraphs(item.body).map(node => node.outerHTML).join(''),
        text: item.body, attachment,
      };
      data.pages[id] = article;
      if (item.type === 'paper') {
        data.publications.push({ ...article, research: item.research, technology: item.technology,
          source: article.url, uploaded: true });
      } else {
        data.news.push(article);
      }
    }
    for (const section of [data.publications, data.news]) section.sort((a, b) => b.date.localeCompare(a.date));
  }

  function addMembers(items) {
    const members = items.filter(item => item.type === 'member');
    const home = document.querySelector('#people.home-preview .team-track');
    for (const item of members) {
      const href = 'member.html?id=' + encodeURIComponent(item.id);
      const directory = document.querySelector('[data-members="' + item.group + '"]');
      if (directory) {
        const row = element('li');
        const link = element('a', '', 'member-card');
        link.href = href;
        const action = element('span', '查看简介', 'member-card-action');
        action.setAttribute('aria-hidden', 'true');
        link.append(photo(item.image), element('h4', item.title), action);
        row.append(link);
        directory.append(row);
      }
      if (home) {
        const card = element('article', '', 'person');
        const link = element('a');
        link.href = href;
        const portrait = element('div', '', 'portrait');
        portrait.append(photo(item.image));
        link.append(portrait, element('h4', item.title));
        card.append(link, element('p', groups[item.group], 'member-role'));
        home.append(card);
      }
    }

    const profile = document.querySelector('[data-online-member]');
    if (!profile) return;
    const id = new URLSearchParams(location.search).get('id');
    const member = members.find(item => item.id === id);
    if (!member) {
      document.getElementById('online-member-unavailable').hidden = false;
      return;
    }
    document.title = member.title + ' — DADLab';
    profile.querySelector('.profile-photo').src = imageUrl(member.image);
    document.getElementById('online-member-group').textContent = groups[member.group];
    document.getElementById('online-member-name').textContent = member.title;
    const bio = document.getElementById('online-member-bio');
    if (member.formattedHtml) bio.append(normalizeDocument(member.formattedHtml, 'member'));
    else bio.append(...paragraphs(member.body));
    profile.hidden = false;
  }

  function addPhotos(items) {
    const gallery = document.querySelector('.life-wall');
    if (!gallery) return;
    const photos = window.LAB_LIFE;
    for (const item of items) {
      if (item.type !== 'photo') continue;
      const button = element('button', '', 'life-shot');
      button.type = 'button';
      button.dataset.lifeIndex = String(photos.length);
      button.setAttribute('aria-label', '查看照片 ' + item.title);
      const caption = element('span', item.title);
      button.append(photo(item.image), caption);
      gallery.append(button);
      photos.push({ file: imageUrl(item.image), title: item.title });
    }
  }

  function updateHomeProjects() {
    const projects = document.querySelectorAll('.original-updates .project');
    const latest = window.DADLAB.publications.slice(0, projects.length);
    if (!latest.some(paper => paper.uploaded)) return;
    projects.forEach((project, index) => {
      const paper = latest[index];
      project.dataset.page = paper.id;
      project.querySelector('img').src = paper.preview;
      project.querySelector('img').alt = paper.title;
      project.querySelector('h3').textContent = paper.title;
      project.querySelector('.project-description').textContent = window.DADLAB.pages[paper.id].text;
    });
  }

  window.DADLABContent = { empty, groups, load, parse, valid, normalizeDocument, cleanPaperItem };
  if (!script.hasAttribute('data-site')) return;

  function start({ items }) {
    addArticles(items);
    addMembers(items);
    addPhotos(items);
    updateHomeProjects();
    for (const name of ['site', 'enhance', 'motion', 'refined', 'inspired', 'relations', 'original-ui']) {
      const dependency = document.createElement('script');
      dependency.async = false;
      dependency.src = new URL(name + '.js', script.src);
      document.body.append(dependency);
    }
  }

  load().catch(error => {
    console.warn('[DADLab] ' + error.message);
    return empty();
  }).then(start);
})();
