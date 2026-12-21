function aboutTargetFromHash(hash) {
    if (!hash || hash === "#") return null;

    let targetId;
    const fragment = hash.slice(1).split(':~:')[0];
    try {
        targetId = decodeURIComponent(fragment);
    } catch (_error) {
        targetId = fragment;
    }

    return targetId ? document.getElementById(targetId) : null;
}

function openDetailsForTarget(target) {
    if (!target) return false;

    const details = [];
    const cardDetails = target.closest('.profile-card')?.querySelector(':scope > .profile-card-details');
    if (cardDetails) details.push(cardDetails);
    let element = target;
    while (element) {
        if (element.matches && element.matches("details")) details.push(element);
        element = element.parentElement;
    }

    details.forEach((element) => {
        element.open = true;
    });

    return details.length > 0;
}

function aboutTopScrollOffset() {
    const taskbar = document.getElementById("top-taskbar") || document.querySelector(".top-taskbar");
    const taskbarBottom = taskbar ? taskbar.getBoundingClientRect().bottom : 0;
    const configuredHeight = parseFloat(
        window.getComputedStyle(document.documentElement).getPropertyValue("--top-taskbar-height")
    ) || 0;

    return Math.max(taskbarBottom, configuredHeight) + 16;
}

function performAboutTargetScroll(target, options = {}) {
    const indicated = document.querySelector(':target');
    if (options.preserveTextTarget && indicated && indicated !== target) return;
    // A nested achievement event can be far below its card's header. Keep the
    // actual fragment destination visible after opening its parent disclosures.
    const targetTop = window.scrollY + target.getBoundingClientRect().top - aboutTopScrollOffset();

    window.scrollTo({
        top: Math.max(targetTop, 0),
        behavior: options.behavior || "auto",
    });
}

function scrollToAboutTarget(target, options = {}) {
    if (!target) return;

    performAboutTargetScroll(target, options);

    window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
            performAboutTargetScroll(target, options);
        });
    });
}

function revealAboutHashTarget() {
    if (!document.querySelector(".aboutme-page")) return;

    const target = aboutTargetFromHash(window.location.hash);
    if (!target) return;

    openDetailsForTarget(target);

    const indicated = document.querySelector(':target');
    if (target.matches('.aboutme-timeline li[id]') && (!indicated || indicated === target)) {
        target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
    }

    scrollToAboutTarget(target, { preserveTextTarget: true });
    return target;
}

function revealInitialAboutTarget() {
    const hash = window.location.hash;
    if (!hash) return;

    // Either load or the first frame can run first. Only the first reveal
    // moves focus, so a later layout correction cannot undo a Tab press.
    let target;
    const reveal = () => {
        if (window.location.hash !== hash) return;
        if (!target) {
            target = revealAboutHashTarget();
        } else if (!target.closest('details:not([open])')) {
            scrollToAboutTarget(target, { preserveTextTarget: true });
        }
    };
    window.requestAnimationFrame(reveal);
    if (document.readyState !== 'complete') window.addEventListener('load', reveal, { once: true });
}

function initializeAboutStatsNavigation() {
    if (!document.querySelector(".aboutme-page")) return;

    const links = document.querySelectorAll(".aboutme-page .aboutme-stats .aboutme-stat[href^='#']");

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    links.forEach((link) => {
        if (link.dataset.smoothScrollBound === "true") return;

        link.dataset.smoothScrollBound = "true";
        link.addEventListener("click", (event) => {
            if (event.defaultPrevented || event.button !== 0 ||
                event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            const hash = link.getAttribute("href");
            const target = aboutTargetFromHash(hash);
            if (!target) return;

            event.preventDefault();
            openDetailsForTarget(target);
            // Keep the reading and keyboard positions together after a jump.
            // The native summary is already focusable and leads into its section.
            const focusTarget = target.matches('details') ? target.querySelector(':scope > summary') : target;
            focusTarget?.focus({ preventScroll: true });
            scrollToAboutTarget(target, { behavior: reducedMotion.matches ? "auto" : "smooth" });

            if (window.location.hash !== hash) {
                history.pushState(null, "", hash);
            }
        });
    });
}

function initializeAboutCardDisclosures() {
    document.querySelectorAll('.aboutme-page .profile-card[data-card-disclosure]').forEach((card) => {
        if (card.dataset.disclosureBound === 'true') return;

        const details = card.querySelector(':scope > .profile-card-details');
        const summary = details?.querySelector(':scope > summary');
        if (!details || !summary) return;

        card.dataset.disclosureBound = 'true';
        let pointerStart = null;
        card.addEventListener('pointerdown', (event) => {
            if (event.target.closest('.profile-card') !== card) return;
            pointerStart = { x: event.clientX, y: event.clientY };
        });
        card.addEventListener('pointercancel', () => { pointerStart = null; });
        card.addEventListener('click', (event) => {
            const start = pointerStart;
            pointerStart = null;
            if (event.defaultPrevented || event.button !== 0 ||
                event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (event.target.closest('.profile-card') !== card) return;
            if (event.target.closest('a, button, input, select, textarea, label, summary, audio, video, [role="button"], [role="link"], [contenteditable]:not([contenteditable="false"])')) return;

            // Native summaries and nested disclosures keep their own behavior.
            const enclosingDetails = event.target.closest('details');
            if (enclosingDetails && enclosingDetails !== details && card.contains(enclosingDetails)) return;

            // A drag/selection is a reading action, not a disclosure activation.
            const selection = window.getSelection();
            if (selection && !selection.isCollapsed) return;
            if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) return;

            const restoreFocus = details.open && details.contains(document.activeElement);
            details.open = !details.open;
            if (restoreFocus) summary.focus({ preventScroll: true });
        });
    });
}

const initializedAboutPages = new WeakSet();

function resetAboutCategoryDefaults() {
    const anchor = aboutTargetFromHash(window.location.hash);
    const indicated = document.querySelector(':target');
    // History APIs can change the hash without updating :target. Preserve a
    // native text target only when it belongs to the current destination.
    const currentTarget = anchor && indicated && anchor.contains(indicated) ? indicated : null;
    document.querySelectorAll('.aboutme-page > details.aboutme-section').forEach((section) => {
        section.open = Boolean(currentTarget && section.contains(currentTarget));
    });
}

function initializeAboutPage() {
    const page = document.querySelector('.aboutme-page');
    if (!page) return;
    if (!initializedAboutPages.has(page)) {
        resetAboutCategoryDefaults();
        initializedAboutPages.add(page);
        revealInitialAboutTarget();
    }
    initializeAboutStatsNavigation();
    initializeAboutCardDisclosures();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeAboutPage);
else initializeAboutPage();
window.addEventListener('pageshow', (event) => {
    // History restores reuse the live DOM, including toggled native details,
    // without DOMContentLoaded. Reset categories only when entering the page.
    if (!event.persisted) return;
    resetAboutCategoryDefaults();
    revealAboutHashTarget();
});
window.addEventListener('hashchange', revealAboutHashTarget);
