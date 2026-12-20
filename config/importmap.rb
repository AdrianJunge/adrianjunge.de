# Pin npm packages by running ./bin/importmap

pin "application", preload: true

pin "sidebar", to: "sidebar.js"
pin "contact_email", to: "contact_email.js"
pin "landing", to: "landing.js"
pin "blog", to: "blog.js"
pin "content_filters", to: "content_filters.js"
pin "aboutme", to: "aboutme.js"

pin "site_search", to: "site_search.js", preload: false
pin "site_search_launcher", to: "site_search_launcher.js", preload: false
pin "sanctuary", preload: false
pin "bug_sprite", preload: false
pin "roaming_bugs", preload: false
pin "bug_swarm", preload: false
