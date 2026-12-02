(() => {
  const navigation = document.getElementById('navigation');
  const gallery = document.querySelector('.life-wall');
  if (gallery) gallery.id = 'life-gallery';
  const id = new URLSearchParams(location.search).get('id');
  const article = document.getElementById('article-body');
  const route = technologyRoutes.find(route => route.id === id);
  if (article && route) {
    const title = document.getElementById('article-title');
    const heading = document.createElement('h1');
    heading.id = title.id;
    heading.textContent = title.textContent;
    title.replaceWith(heading);

    document.body.classList.add('technical-detail');
    navigation.querySelector('a[href="technology.html"]').setAttribute('aria-current', 'location');
    const crumb = document.querySelector('.classic-section-nav .classic-crumb');
    crumb.href = 'technology.html';
    crumb.querySelector('span').textContent = '返回';
    crumb.lastElementChild.textContent = '技术路线';
    const routeLinks = document.querySelector('.classic-section-links');
    routeLinks.replaceChildren();
    for (const topic of technologyRoutes) {
      const link = document.createElement('a');
      link.href = detailUrl(topic.id);
      link.textContent = data.categories.technology.find(category => category.id === topic.key).title;
      if (topic === route) link.setAttribute('aria-current', 'page');
      routeLinks.append(link);
    }

    const translation = document.createElement('p');
    translation.className = 'technical-detail-english';
    translation.lang = 'en';
    translation.textContent = route.english;
    heading.after(translation);

    const actions = document.createElement('div');
    actions.className = 'technical-detail-actions';
    const papers = document.createElement('a');
    papers.href = '#related-papers';
    papers.textContent = '查看关联论文 ↗';
    papers.className = 'technical-detail-primary';
    actions.append(papers, document.getElementById('article-origin'));
    translation.after(actions);

    const original = article.querySelector('[data-archived-article-metadata]')?.closest('.source-block');
    // The archived article block contains its title, site metadata, summary and full text.
    const [, , summary, fullText] = original?.firstElementChild?.children ?? [];
    if (summary && fullText) {
      summary.classList.add('technical-detail-summary');
      article.replaceChildren(summary, fullText);
    }
  }

  const research = document.querySelector('.research-sidebar');
  if (!research) return;
  const crumb = document.createElement('a');
  crumb.className = 'classic-crumb';
  crumb.href = 'index.html';
  const pin = document.createElement('img');
  pin.src = 'assets/classic-location.png';
  pin.alt = '';
  crumb.append(pin, '首页  ›  研究方向');
  research.prepend(crumb);
  research.querySelectorAll('nav a').forEach(link => {
    link.textContent = link.textContent.replace(/^\d+\s*\/\s*/, '');
  });
  const fragments = document.getElementById('original-research-articles');
  if (fragments) for (const fragment of fragments.content.children) {
    const block = document.getElementById('category-' + fragment.dataset.direction);
    const heading = block?.querySelector('.related-heading');
    if (heading) heading.before(fragment.cloneNode(true));
  }
})();
