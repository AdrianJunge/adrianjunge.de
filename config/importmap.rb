# Pin npm packages by running ./bin/importmap

pin "application", preload: true

pin "sidebar", to: "sidebar.js"
pin "contact_email", to: "contact_email.js"
pin "blog", to: "blog.js", preload: false
pin "content_filters", to: "content_filters.js", preload: false

pin "site_search", to: "site_search.js", preload: false
pin "site_search_launcher", to: "site_search_launcher.js", preload: false
pin "sanctuary", preload: false
pin "bug_sprite", preload: false
pin "roaming_bugs", preload: false
pin "bug_hunt", preload: false
pin "toxic_bugs", preload: false
pin "bug_swarm", preload: false
