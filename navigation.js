(() => {
  const navigation = document.getElementById('navigation');
  const menu = document.getElementById('menu');
  const groups = Array.from(navigation.querySelectorAll('.original-nav-group'));
  const desktop = matchMedia('(min-width: 701px)');

  function toggle(group, open) {
    if (open) groups.filter(other => other !== group).forEach(other => toggle(other, false));
    group.classList.toggle('expanded', open);
    group.querySelector('button').setAttribute('aria-expanded', String(open));
  }
  for (const group of groups) {
    const button = group.querySelector('button');
    if (!group.classList.contains('activity-nav')) {
      group.addEventListener('pointerenter', event => {
        if (desktop.matches && event.pointerType === 'mouse') toggle(group, true);
      });
      group.addEventListener('pointerleave', event => {
        if (desktop.matches && event.pointerType === 'mouse' && !group.contains(document.activeElement)) toggle(group, false);
      });
    }
    group.addEventListener('focusout', event => {
      if (!group.contains(event.relatedTarget)) toggle(group, false);
    });
    button.addEventListener('click', () => toggle(group, !group.classList.contains('expanded')));
    group.addEventListener('keydown', event => {
      if (event.key === 'Escape' && group.classList.contains('expanded')) {
        event.stopPropagation();
        toggle(group, false);
        button.focus();
      }
    });
    group.querySelectorAll('a').forEach(link => link.addEventListener('click', () => groups.forEach(item => toggle(item, false))));
  }
  function setMenu(open) {
    navigation.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
    if (!open) groups.forEach(group => toggle(group, false));
  }

  menu.addEventListener('click', () => setMenu(!navigation.classList.contains('open')));
  navigation.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') setMenu(false);
  });
  document.addEventListener('pointerdown', event => {
    for (const group of groups) {
      if (group.classList.contains('expanded') && !group.contains(event.target)) toggle(group, false);
    }
  });

})();
