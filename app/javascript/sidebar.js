function initTaskbarHeight() {
  const taskbar = document.getElementById('top-taskbar');
  if (!taskbar) return;

  let height;
  const update = () => {
    const nextHeight = taskbar.getBoundingClientRect().height;
    if (nextHeight <= 0 || nextHeight === height) return;
    height = nextHeight;
    document.documentElement.style.setProperty('--top-taskbar-height', `${height}px`);
  };
  new ResizeObserver(update).observe(taskbar);
  update();
}

function initTaskbarMenus() {
  const toggle = document.querySelector('.taskbar-page-toggle');
  const pages = document.getElementById('taskbar-pages');
  const feeds = document.querySelector('.taskbar-feed-menu');
  if (!toggle || !pages || !feeds) return;

  const pagesOpen = () => toggle.getAttribute('aria-expanded') === 'true';
  const closePages = () => toggle.setAttribute('aria-expanded', 'false');
  const closeAll = () => {
    closePages();
    feeds.open = false;
  };

  function dismissOutside({ target }) {
    if (pagesOpen() && !toggle.contains(target) && !pages.contains(target)) closePages();
    if (feeds.open && !feeds.contains(target)) feeds.open = false;
  }

  toggle.addEventListener('click', () => toggle.setAttribute('aria-expanded', String(!pagesOpen())));
  // WebKit can skip click when a tap lands on empty space.
  document.addEventListener('pointerdown', dismissOutside);
  document.addEventListener('focusin', dismissOutside);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (pagesOpen()) {
      closePages();
      toggle.focus();
    } else if (feeds.open) {
      feeds.open = false;
      feeds.querySelector('summary').focus();
    }
  });
  matchMedia('(max-width: 720px)').addEventListener('change', closeAll);
  window.addEventListener('pagehide', closeAll);
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initTaskbarHeight);
  document.addEventListener('DOMContentLoaded', initTaskbarMenus);
} else {
  initTaskbarHeight();
  initTaskbarMenus();
}
