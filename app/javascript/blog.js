function observeArticleLayout(article, update) {
  const observer = new ResizeObserver(update);
  observer.observe(article);
  window.addEventListener('pagehide', () => observer.disconnect());
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    observer.observe(article);
    update();
  });
}

function initBlogTOC() {
  const tocLinks = document.querySelectorAll(".toc-anchor");
  const article = document.querySelector(".writeup-container > .markdown-content") || document.querySelector(".markdown-content");
  const articlePage = document.querySelector(".article-page");
  if (!articlePage || articlePage.dataset.initialized) return;
  articlePage.dataset.initialized = 'true';
  const shouldControlInitialHashScroll = Boolean(articlePage && window.location.hash);
  const previousScrollRestoration = 'scrollRestoration' in window.history ? window.history.scrollRestoration : null;
  let initialHashScrollInterrupted = false;
  let activeId;
  let headingOffsets = [];
  const compactToc = window.matchMedia('(max-width: 1400px)');
  const toc = document.getElementById('toc');
  const tocDisclosure = toc?.querySelector('.article-toc-compact');
  const tocPanel = tocDisclosure?.querySelector('.toc-links-panel');
  let wideTocCollapsed = false;

  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  if (shouldControlInitialHashScroll && 'scrollRestoration' in window.history) {
    window.history.scrollRestoration = 'manual';
  }

  function restoreInitialHashScrollRestoration() {
    if (previousScrollRestoration && 'scrollRestoration' in window.history) {
      window.history.scrollRestoration = previousScrollRestoration;
    }
  }

  function markInitialHashScrollInterrupted(event) {
    if (event.type === 'keydown') {
      const scrollKeys = new Set([ 'ArrowDown', 'ArrowUp', 'End', 'Home', 'PageDown', 'PageUp', ' ', 'Spacebar' ]);
      if (!scrollKeys.has(event.key)) return;
    }

    initialHashScrollInterrupted = true;
  }

  function addInitialHashScrollInterruptionListeners() {
    window.addEventListener('wheel', markInitialHashScrollInterrupted, { passive: true });
    window.addEventListener('touchmove', markInitialHashScrollInterrupted, { passive: true });
    window.addEventListener('keydown', markInitialHashScrollInterrupted);
  }

  function removeInitialHashScrollInterruptionListeners() {
    window.removeEventListener('wheel', markInitialHashScrollInterrupted);
    window.removeEventListener('touchmove', markInitialHashScrollInterrupted);
    window.removeEventListener('keydown', markInitialHashScrollInterrupted);
  }

  function hashToId(hash) {
    if (!hash || hash === '#') return null;

    const rawId = hash.replace(/^#/, '').split(':~:')[0];
    try {
      return decodeURIComponent(rawId);
    } catch (_) {
      return rawId;
    }
  }

  function hashForLink(link) {
    const href = link.getAttribute('href');
    if (!href) return null;

    const url = new URL(href, window.location.href);
    if (
      url.origin !== window.location.origin ||
      url.pathname !== window.location.pathname ||
      url.search !== window.location.search ||
      !url.hash
    ) {
      return null;
    }

    return url.hash;
  }

  function targetForHash(hash) {
    const id = hashToId(hash);
    return id ? document.getElementById(id) : null;
  }

  function scrollTargetForAnchor(anchor) {
    return anchor.closest('h1, h2, h3, h4, h5, h6') || anchor;
  }

  function topScrollOffset() {
    const taskbar = document.getElementById('top-taskbar') || document.querySelector('.top-taskbar');
    const taskbarBottom = taskbar ? taskbar.getBoundingClientRect().bottom : 0;
    const configuredHeight = parseFloat(
      window.getComputedStyle(document.documentElement).getPropertyValue('--top-taskbar-height')
    ) || 0;

    return Math.max(taskbarBottom, configuredHeight) + 16;
  }

  function setActiveLinkForId(id) {
    if (activeId === id) return;
    activeId = id;
    tocLinks.forEach((link) => {
      const active = hashToId(hashForLink(link)) === id;
      link.classList.toggle('active-anchor', active);
      if (active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  function scrollToAnchor(anchor, hash = null) {
    const target = scrollTargetForAnchor(anchor);
    const targetTop = window.scrollY + target.getBoundingClientRect().top - topScrollOffset();

    window.scrollTo({
      top: Math.max(targetTop, 0),
      behavior: prefersReducedMotion() ? 'auto' : 'smooth'
    });

    if (hash && window.history && window.history.pushState) {
      window.history.pushState(null, '', hash);
    }

    // The scroll observer owns the active marker; requesting a scroll does not
    // mean the destination has been reached (or that the scroll will complete).
  }

  if (tocLinks.length > 0) setActiveLinkForId(hashToId(hashForLink(tocLinks[0])));

  function highlightCurrentSection() {
    let scrollPosition = window.scrollY + topScrollOffset() + 1;
    let currentSection = null;

    headingOffsets.forEach(({ anchor, targetTop }) => {
      if (anchor && targetTop <= scrollPosition) {
        currentSection = anchor;
      }
    });

    setActiveLinkForId(currentSection?.id || hashToId(hashForLink(tocLinks[0])));
  }

  if (tocLinks.length > 0) {
    const refreshOffsets = () => {
      headingOffsets = Array.from(article.querySelectorAll('h1, h2, h3, h4, h5, h6')).map(heading => ({
        anchor: heading.querySelector('a[id]'), targetTop: window.scrollY + heading.getBoundingClientRect().top
      }));
      highlightCurrentSection();
    };
    observeArticleLayout(article, refreshOffsets);
    window.addEventListener('resize', refreshOffsets);
    refreshOffsets();
    tocLinks.forEach((link) => {
      link.addEventListener('click', (event) => {
        if (event.defaultPrevented || event.button !== 0 ||
            event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const hash = hashForLink(link);
        const target = targetForHash(hash);
        if (!target) return;

        event.preventDefault();
        scrollToAnchor(target, hash);
        const heading = scrollTargetForAnchor(target);
        if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      });
    });

    let scheduled = false;
    window.addEventListener("scroll", () => {
      if (scheduled) return;
      scheduled = true;
      window.requestAnimationFrame(() => { highlightCurrentSection(); scheduled = false; });
    }, { passive: true });
    highlightCurrentSection();
  }

  function correctCurrentHashScroll() {
    const target = targetForHash(window.location.hash);
    // Native text fragments set :target to the matching passage. Preserve
    // that scroll instead of jumping back to the fallback section heading.
    const indicated = document.querySelector(':target');
    if (indicated && indicated !== target) {
      const bounds = indicated.getBoundingClientRect();
      const bottomPanel = compactToc.matches && (tocDisclosure?.open ? tocPanel : toc);
      const visibleBottom = bottomPanel ? bottomPanel.getBoundingClientRect().top : window.innerHeight;
      if (bounds.bottom < topScrollOffset() || bounds.top > visibleBottom) {
        indicated.scrollIntoView({ block: 'center', behavior: 'instant' });
      }
      return;
    }
    if (target) scrollToAnchor(target);
  }

  function finishInitialHashScroll() {
    if (!initialHashScrollInterrupted) {
      // Chrome may resolve a text fragment after load. Let native navigation
      // settle before correcting the position for the sticky navigation.
      window.setTimeout(() => {
        if (!initialHashScrollInterrupted) correctCurrentHashScroll();
        removeInitialHashScrollInterruptionListeners();
      }, 250);
    } else {
      removeInitialHashScrollInterruptionListeners();
    }

    window.setTimeout(restoreInitialHashScrollRestoration, 0);
  }

  if (shouldControlInitialHashScroll) {
    addInitialHashScrollInterruptionListeners();

    if (document.readyState === 'complete') {
      finishInitialHashScroll();
    } else {
      window.addEventListener('load', finishInitialHashScroll, { once: true });
    }
  }

  if (articlePage) {
    window.addEventListener('hashchange', correctCurrentHashScroll);
  }

  function updateTocState(targetId, collapsed, moveFocus = false) {
    const toc = document.getElementById(targetId);
    if (!toc) return;

    const wrapper = toc.closest(".writeup-wrapper");

    const expanded = (!collapsed).toString();
    const label = collapsed ? "Show table of contents" : "Collapse table of contents";

    document.querySelectorAll(`[data-toc-toggle="${targetId}"]`).forEach(control => {
      control.setAttribute("aria-expanded", expanded);
      control.setAttribute("aria-label", label);
      control.setAttribute("title", label);
      control.classList.toggle("is-collapsed", collapsed);
    });

    if (wrapper) wrapper.classList.toggle("toc-collapsed", collapsed);
    toc.hidden = collapsed;
    if (moveFocus) {
      const focusTarget = collapsed ? wrapper?.querySelector('.writeup-toc-restore-button') : toc.querySelector('#toc-toggle');
      focusTarget?.focus({ preventScroll: true });
    }
  }

  document.querySelectorAll('[data-toc-toggle]').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toc-toggle') || btn.getAttribute('aria-controls');
      const toc = document.getElementById(targetId);
      if (!toc) return;

      const expanded = btn.getAttribute('aria-expanded') !== 'false';
      wideTocCollapsed = expanded;
      updateTocState(targetId, expanded, true);
    });
  });

  function syncTocLayout() {
    const focused = document.activeElement;
    const focusWasInToc = toc?.contains(focused) || focused?.matches('.writeup-toc-restore-button');
    const progress = toc?.querySelector('[data-article-progress]');
    const progressParent = compactToc.matches ? tocDisclosure?.querySelector('summary') : toc;
    if (progress && progressParent && progress.parentElement !== progressParent) {
      progressParent.appendChild(progress);
    }
    updateTocState('toc', compactToc.matches ? false : wideTocCollapsed);
    if (tocDisclosure) tocDisclosure.open = !compactToc.matches;
    if (focusWasInToc) {
      const target = compactToc.matches ? tocDisclosure?.querySelector('summary') :
        document.querySelector(wideTocCollapsed ? '.writeup-toc-restore-button' : '#toc-toggle');
      target?.focus({ preventScroll: true });
    }
  }

  tocDisclosure?.addEventListener('toggle', () => {
    if (!compactToc.matches || !tocDisclosure.open) return;
    // At the footer on short screens, make room above the bar for the links.
    const gap = tocPanel.getBoundingClientRect().top - topScrollOffset();
    if (gap < 0) window.scrollBy({ top: gap, behavior: 'instant' });
  });
  tocDisclosure?.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !compactToc.matches || !tocDisclosure.open) return;
    event.preventDefault();
    tocDisclosure.open = false;
    tocDisclosure.querySelector('summary')?.focus({ preventScroll: true });
  });
  compactToc.addEventListener('change', syncTocLayout);
  syncTocLayout();
  if (toc) toc.dataset.tocEnhanced = 'true';
}

function initCodeCopy() {
  const states = new WeakMap();
  document.addEventListener('click', event => {
    const btn = event.target.closest('.copy-btn');
    if (!btn) return;

    const code = btn.closest('.code-block')?.querySelector('code');
    if (!code) return;
    const source = code.textContent;
    const status = btn.closest('.code-block').querySelector('.copy-status');
    const report = message => { if (status) status.textContent = message; };
    const feedback = value => {
      btn.dataset.copyState = value;
      btn.querySelector('.copy-icon')?.toggleAttribute('hidden', value === 'success');
      btn.querySelector('.copy-check-icon')?.toggleAttribute('hidden', value !== 'success');
    };
    const state = states.get(btn) || { request: 0 };
    states.set(btn, state);
    const request = ++state.request;
    window.clearTimeout(state.timer);
    feedback('idle');
    report('');
    Promise.resolve().then(() => {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      return navigator.clipboard.writeText(source);
    }).then(() => {
      if (request !== state.request) return;
      feedback('success');
      report('Code copied to clipboard.');
      btn.dispatchEvent(new CustomEvent('code:copied', { bubbles: true }));
      state.timer = window.setTimeout(() => {
        if (request === state.request) feedback('idle');
      }, 2000);
    }).catch(() => {
      if (request !== state.request) return;
      feedback('error');
      report('Copy unavailable. Select the code and copy it manually.');
    });
  });
}

// Long code blocks arrive folded with hidden="until-found": find-in-page and
// links to a passage reveal the rest natively. Where that is unsupported the
// attribute acts as plain hidden and the button still opens it.
function initCodeFolding() {
  document.querySelectorAll('.code-block[data-collapsible]').forEach(block => {
    const rest = block.querySelector('.code-rest');
    const button = block.querySelector('[data-code-expand]');
    if (!rest || !button || block.dataset.foldingBound) return;
    block.dataset.foldingBound = 'true';
    const collapsedLabel = button.textContent;

    function setExpanded(expanded) {
      if (expanded) rest.removeAttribute('hidden');
      else rest.setAttribute('hidden', 'until-found');
      button.setAttribute('aria-expanded', expanded.toString());
      button.textContent = expanded ? button.dataset.expandedLabel : collapsedLabel;
    }

    button.addEventListener('click', () => {
      const expand = button.getAttribute('aria-expanded') !== 'true';
      setExpanded(expand);
      // After folding a block taller than the screen, keep its start in view.
      if (!expand && block.getBoundingClientRect().top < 0) block.scrollIntoView({ block: 'start' });
    });
    // The browser reveals the lines itself; keep the button in step.
    rest.addEventListener('beforematch', () => setExpanded(true));
    if (rest.querySelector(':target')) setExpanded(true);
  });
}

// Screenshots open at full resolution in place. The link itself points at the
// image, so it also works without this script or in a new tab.
function initImageLightbox() {
  if (typeof HTMLDialogElement === 'undefined') return;
  let dialog;

  function lightbox() {
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.className = 'image-lightbox';
    dialog.setAttribute('aria-label', 'Enlarged image');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'image-lightbox-close';
    close.setAttribute('aria-label', 'Close enlarged image');
    close.textContent = '×';
    const image = document.createElement('img');
    const caption = document.createElement('p');
    caption.className = 'image-lightbox-caption';
    dialog.append(close, image, caption);
    // The dialog covers the page: a click anywhere but the image closes it.
    dialog.addEventListener('click', event => { if (event.target !== image) dialog.close(); });
    document.body.append(dialog);
    return dialog;
  }

  document.addEventListener('click', event => {
    const link = event.target.closest?.('a.markdown-figure-link');
    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const thumbnail = link.querySelector('img');
    const view = lightbox();
    const image = view.querySelector('img');
    image.alt = thumbnail?.alt || '';
    image.src = link.href;
    view.querySelector('.image-lightbox-caption').textContent = thumbnail?.alt || '';
    view.showModal();
  });
}

function initHintSpoilers() {
  function reveal(spoiler, focus = false) {
    if (!spoiler) return;
    const content = spoiler.querySelector('.writeup-hint-spoiler-content');
    const button = spoiler.querySelector('[data-hint-spoiler-reveal]');
    spoiler.classList.remove('is-hidden');
    spoiler.classList.add('is-revealed');
    button.setAttribute('aria-expanded', 'true');
    button.hidden = true;
    content.setAttribute('aria-hidden', 'false');
    content.inert = false;
    if (focus) {
      content.tabIndex = -1;
      content.focus({ preventScroll: true });
    }
  }
  const isTarget = spoiler => window.location.hash.split(':~:')[0] === `#${spoiler.id}` || spoiler.querySelector(':target');
  // Serve readable hints if JavaScript is disabled or fails to load. Only apply
  // the original blur once its Expose control can actually reveal the content.
  document.querySelectorAll('[data-hint-spoiler]').forEach(spoiler => {
    if (spoiler.dataset.hintEnhanced === 'true') return;
    const content = spoiler.querySelector('.writeup-hint-spoiler-content');
    const button = spoiler.querySelector('[data-hint-spoiler-reveal]');
    if (!content || !button) return;
    spoiler.dataset.hintEnhanced = 'true';
    if (isTarget(spoiler)) {
      reveal(spoiler);
      return;
    }
    spoiler.classList.add('is-hidden');
    content.inert = true;
    content.setAttribute('aria-hidden', 'true');
    button.hidden = false;
  });
  document.addEventListener('click', event => {
    const btn = event.target.closest('[data-hint-spoiler-reveal]');
    if (!btn) return;

    reveal(btn.closest('[data-hint-spoiler]'), true);
  });
  document.addEventListener('site-search:reveal', event => reveal(event.target.closest('[data-hint-spoiler]')));
  window.addEventListener('hashchange', () => document.querySelectorAll('[data-hint-spoiler]').forEach(spoiler => {
    if (isTarget(spoiler)) reveal(spoiler);
  }));
}

// Weight the rendered blocks by their text, so scrolling past a tall image or
// a gap doesn't advance the counter like scrolling through dense prose.
function measureArticleWords(article) {
  const origin = article.getBoundingClientRect().top;
  const blocks = [];
  let total = 0;
  for (const block of article.children) {
    // Skip generated heading numbers and code controls.
    const text = block.querySelector('.markdown-heading-text, pre.highlight, figcaption') || block;
    const words = text.innerText.match(/[\p{L}\p{N}][\p{L}\p{N}_-]*/gu)?.length || 0;
    if (!words) continue;
    const { top, bottom, height } = text.getBoundingClientRect();
    if (!height) continue;
    blocks.push({ top: top - origin, bottom: bottom - origin, height, words, before: total });
    total += words;
  }

  // Normalize to the published Markdown total, which can differ from rendered text.
  return position => {
    if (!total) return 0;
    const block = blocks.find(block => block.bottom > position);
    if (!block) return 1;
    const fraction = Math.max(0, (position - block.top) / block.height);
    return (block.before + block.words * fraction) / total;
  };
}

function initArticleProgress() {
  const progress = document.querySelector('[data-article-progress]');
  const article = document.querySelector('.writeup-container > .markdown-content') || document.querySelector('.markdown-content');
  if (!progress || !article) return;

  const totalWords = parseInt(progress.dataset.wordTotal || '0', 10);
  if (!Number.isFinite(totalWords) || totalWords <= 0) return;

  const currentNode = progress.querySelector('[data-article-progress-current]');
  const percentNode = progress.querySelector('[data-article-progress-percent]');
  const formatter = new Intl.NumberFormat(document.documentElement.lang || undefined);
  const formattedTotal = formatter.format(totalWords);
  let fractionAt;
  let ticking = false;
  let previousPercent = -1;
  let previousWords = -1;

  function update() {
    // Opening the contents list temporarily covers text, but doesn't move the bar.
    const bar = progress.closest('summary');
    const edge = bar ? bar.getBoundingClientRect().top : window.innerHeight;
    const ratio = fractionAt(edge - article.getBoundingClientRect().top);
    const currentWords = Math.round(totalWords * ratio);
    const percent = ratio < 0.01 ? Math.round(ratio * 1000) / 10 : Math.round(ratio * 100);

    if (percent !== previousPercent) {
      progress.style.setProperty('--article-progress', `${percent}%`);
      progress.setAttribute('aria-valuenow', percent.toString());
    }
    if (currentWords !== previousWords) {
      const current = formatter.format(currentWords);
      if (currentNode) currentNode.textContent = current;
      progress.setAttribute('aria-valuetext', `About ${current} of ${formattedTotal} words reached`);
    }
    if (percentNode && percent !== previousPercent) percentNode.textContent = `${percent}%`;
    previousPercent = percent;
    previousWords = currentWords;
    ticking = false;
  }

  function scheduleUpdate() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(update);
  }

  function measure() {
    fractionAt = measureArticleWords(article);
    update();
  }

  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate);
  observeArticleLayout(article, measure);
  measure();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    initBlogTOC();
    initCodeCopy();
    initCodeFolding();
    initImageLightbox();
    initHintSpoilers();
    initArticleProgress();
  });
} else {
  initBlogTOC();
  initCodeCopy();
  initCodeFolding();
  initImageLightbox();
  initHintSpoilers();
  initArticleProgress();
}
