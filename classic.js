(() => {
  const navigation = document.getElementById('navigation');
  if (!navigation) return;

  const extraPages = new Set(['news.html', 'people.html', 'about.html', 'life.html']);
  const extras = Array.from(navigation.querySelectorAll(':scope > .nav-group')).filter(group =>
    extraPages.has(group.querySelector(':scope > a').getAttribute('href'))
  );
  if (extras.length) {
    const group = document.createElement('div');
    group.className = 'nav-group classic-more';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'classic-more-trigger';
    trigger.textContent = '更多';
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'classic-more-menu');
    const menu = document.createElement('div');
    menu.id = 'classic-more-menu';
    menu.className = 'nav-dropdown';
    for (const extra of extras) {
      const primary = extra.querySelector(':scope > a');
      menu.append(primary);
      if (primary.hasAttribute('aria-current')) trigger.classList.add('classic-active');
      extra.remove();
    }
    group.append(trigger, menu);
    navigation.append(group);
    function open(value) {
      group.classList.toggle('expanded', value);
      trigger.setAttribute('aria-expanded', String(value));
    }
    group.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') open(true); });
    group.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse' && !group.contains(document.activeElement)) open(false); });
    group.addEventListener('focusout', event => { if (!group.contains(event.relatedTarget)) open(false); });
    group.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        trigger.focus();
        open(false);
      }
    });
    trigger.addEventListener('click', () => open(!group.classList.contains('expanded')));
  }

  const research = document.querySelector('.research-sidebar');
  if (research) {
    const crumb = document.createElement('a');
    crumb.className = 'classic-crumb';
    crumb.href = 'index.html';
    const icon = document.createElement('img');
    icon.src = 'assets/classic-location.png';
    icon.alt = '';
    crumb.append(icon, '首页  ›  研究方向');
    research.prepend(crumb);
  }
})();
