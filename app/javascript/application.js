import "sidebar";
import "contact_email";
import "site_search_launcher";
import "sanctuary";

// Fetch page-specific tools only when their controls exist in this document.
function loadPageModules() {
  if (document.querySelector('.content-filter-panel[data-filter-scope]')) import('content_filters');
  if (document.querySelector('.article-page')) import('blog');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', loadPageModules, { once: true });
} else loadPageModules();
