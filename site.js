const data = window.DADLAB;
function detailUrl(id){return 'article.html?id='+encodeURIComponent(id)}

const technologyRoutes = [
  { key: 'big-data', id: '517f169df5fd7fa8', english: 'Urban Big Data' },
  { key: 'vr', id: '3a8be102c3070e5d', english: 'Virtual Reality and Human Factor Engineering' },
  { key: 'agents', id: '47129c4785237299', english: 'Behavior Simulation and Modeling' },
  { key: 'ml', id: 'ddb31e6147f5c27f', english: 'Artificial Intelligence and Machine Learning' },
];

function technologyUrl(key) {
  const route = technologyRoutes.find(route => route.key === key);
  return route ? detailUrl(route.id) : 'technology.html';
}

if (document.body.dataset.page === 'technical') {
  function redirectCategory() {
    const match = technologyRoutes.find(route => location.hash === '#category-' + route.key);
    if (match) location.replace(technologyUrl(match.key) + '#related-papers');
  }
  redirectCategory();
  window.addEventListener('hashchange', redirectCategory);
}

function updateLinks(root = document) {
  for (const link of root.querySelectorAll('a[data-page]')) {
    const source = data.pages[link.dataset.page];
    const path = source?.url ? new URL(source.url).pathname : '';
    if (path === '/page2') link.remove();
    else link.href = detailUrl(link.dataset.page);
  }
}
updateLinks();
const moduleRoutes={'/':'index.html','/Home':'index.html','/page3':'publications.html','/page4':'research.html','/page12':'technology.html','/page11':'people.html','/page5':'news.html','/page7':'news.html','/page15':'news.html'};document.querySelectorAll('.footer-bottom [data-page]').forEach(a=>{const source=data.pages[a.dataset.page];if(source){const route=moduleRoutes[new URL(source.url).pathname];if(route)a.href=route}});
function archiveArticleNumber(id) {
  const source = data.pages[id]?.url;
  if (!source) return null;
  const url = new URL(source);
  if (!/^(?:www\.)?dadlab\.cn$/i.test(url.hostname) || !/^\/page(?:14|16)$/.test(url.pathname)) return null;
  return url.searchParams.get('article_id');
}

function records(type, target, more) {
  const root = document.querySelector(target);
  if (!root) return;
  let items = data[type];
  if (type === 'news') {
    const hiddenIds = new Set(data.publications.map(paper => paper.id));
    const publishedNumbers = new Set(data.publications.map(paper => archiveArticleNumber(paper.id)).filter(Boolean));
    items = items.filter(item => !hiddenIds.has(item.id) && !publishedNumbers.has(archiveArticleNumber(item.id)));
  }
  const button = document.querySelector(more);
  const limit = Number(root.dataset.limit) || 8;
  let count = 0;

  function add() {
    for (const item of items.slice(count, count + limit)) {
      const link = document.createElement('a');
      link.className = 'record';
      link.href = detailUrl(item.id);
      if (item.preview) {
        const image = document.createElement('img');
        image.src = item.preview;
        image.alt = item.title;
        image.loading = 'lazy';
        link.append(image);
      } else {
        const spacer = document.createElement('span');
        spacer.className = 'record-spacer';
        link.append(spacer);
      }
      const time = document.createElement('time');
      time.textContent = time.dateTime = item.date;
      const title = document.createElement('h3');
      title.textContent = item.title;
      const arrow = document.createElement('span');
      arrow.className = 'record-arrow';
      arrow.textContent = '↗';
      link.append(time, title, arrow);
      root.append(link);
    }
    count += limit;
    if (button) button.hidden = count >= items.length;
  }

  if (button) button.onclick = add;
  add();
}
records('publications', '#papers', '#more-papers');
records('news', '#news-records', '#more-news');
function removeArchivedFooter(body) {
  const blocks = [...body.children];
  // JD Cloud's archived footer starts with these three blocks and ends with its copyright.
  const start = blocks.findIndex((block, index) =>
    block.classList.contains('source-block') && block.textContent.trim() === 'about' &&
    blocks[index + 1]?.textContent.trim() === '官方微信号' &&
    blocks[index + 2]?.textContent.includes('010-88803399')
  );
  if (start < 0) return;
  const end = blocks.findIndex((block, index) =>
    index > start && block.classList.contains('source-block') &&
    block.textContent.trim().startsWith('版权所有')
  );
  if (end < 0) return;

  for (const block of blocks.slice(start, end + 1)) block.remove();
  // The export also appended a copy of every site link after the footer.
  for (const block of blocks.slice(end + 1)) {
    if (block.classList.contains('source-links')) block.remove();
  }
}

function trimArchivedArticleControls(body) {
  for (const field of body.querySelectorAll('.source-block span > span')) {
    if (!/^次浏览[：:]?$/.test(field.textContent.trim())) continue;
    const views = field.parentElement;
    const metadata = views.parentElement;
    if (!metadata.textContent.includes('点击朗读正文')) continue;
    metadata.dataset.archivedArticleMetadata = '';
    const separator = views.previousElementSibling;
    const start = separator?.textContent.trim() === '|' ? separator : views;
    while (start.nextSibling) start.nextSibling.remove();
    start.remove();
  }
}

const articleBody = document.querySelector('#article-body');
if (articleBody) {
  const id = new URLSearchParams(location.search).get('id');
  const article = data.pages[id];
  const title = document.querySelector('#article-title');
  const origin = document.querySelector('#article-origin');
  if (article) {
    document.title = article.title + ' — DADLab';
    document.querySelector('#article-date').textContent = article.date;
    title.textContent = article.title;
    origin.hidden = !article.url;
    if (article.url) {
      origin.href = article.url;
      if (id.startsWith('upload-paper-')) origin.textContent = '原文 ↗';
    }
    if (article.attachment) {
      const attachment = document.createElement('a');
      attachment.className = 'paper-download';
      attachment.href = article.attachment;
      attachment.download = article.title + '.pdf';
      attachment.textContent = '下载论文 PDF';
      origin.after(attachment);
    }
    articleBody.innerHTML = article.html;
    removeArchivedFooter(articleBody);
    trimArchivedArticleControls(articleBody);
    updateLinks(articleBody);
    document.querySelector('.page-intro h1').textContent = 'DADLab';
    document.querySelector('.page-intro .eyebrow').textContent = article.title;
    articleBody.addEventListener('click', event => {
      if (event.target.matches('img:not(.missing-original)')) {
        window.open(event.target.src, '_blank', 'noopener');
      }
    });
  } else {
    title.textContent = '内容未找到';
    origin.href = 'index.html';
    origin.textContent = '返回首页 ↗';
    origin.removeAttribute('target');
  }
}
const hero=document.querySelector('.hero-image'),photoButton=document.querySelector('#next-photo');if(hero&&photoButton){const files=Object.keys(data.assets),full=document.querySelector('.original-photo'),slides=['69bf70f9c85f50ac1f7099f80e792501.jpg','088fb32a8d8f3cb9f0af3c2ac57081a1.jpg'].map(name=>data.assets[files.find(u=>u.endsWith('/'+name))].file);let slide=0;photoButton.onclick=()=>{slide=1-slide;hero.src=slides[slide];full.href=slides[slide];photoButton.innerHTML=`0${slide+1} / 02 <span>→</span>`}}
