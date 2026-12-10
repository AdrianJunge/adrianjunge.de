require "active_support/core_ext/integer/time"
require "rack/static"

Rails.application.configure do
  config.enable_reloading = false

  # Rails will not answer a request without a secret, but nothing here is signed
  # or encrypted with it: there are no sessions, cookies or forms. So there is
  # none to store or deploy; each boot makes its own unless SECRET_KEY_BASE is set.
  config.secret_key_base = ENV["SECRET_KEY_BASE"].presence || SecureRandom.hex(64)
  config.eager_load = true

  config.consider_all_requests_local = false

  config.action_controller.perform_caching = true

  # Stable public URLs (PGP key, robots, PDFs) must be revalidated. The separate
  # fingerprinted-assets middleware configured below supplies immutable caching.
  config.public_file_server.headers = { "cache-control" => "public, max-age=0, must-revalidate" }
  config.middleware.insert_before ActionDispatch::Static, Rack::Static,
    urls: [ "/assets" ], root: Rails.root.join("public").to_s, cascade: true, gzip: true,
    header_rules: [
      [ :all, { "cache-control" => "public, max-age=0, must-revalidate", "vary" => "Accept-Encoding" } ],
      [ /-[0-9a-f]{8,64}\.[^\/]+\z/, { "cache-control" => "public, max-age=#{1.year.to_i}, immutable" } ]
    ]

  # Heroku's router and Thruster report the original scheme, so plain HTTP is
  # redirected. Set RAILS_ASSUME_SSL only behind a proxy that hides it.
  config.assume_ssl = ENV["RAILS_ASSUME_SSL"].present?
  config.force_ssl = true
  config.ssl_options = { redirect: { exclude: ->(request) { request.path == "/up" } } }

  # Static assets are precompressed above. Compress generated pages, feeds, the
  # sitemap and the search index for hosts without a compressing proxy.
  config.middleware.insert_after ActionDispatch::Static, Rack::Deflater,
    include: %w[text/html application/json application/feed+json application/xml application/rss+xml application/atom+xml text/plain]

  config.log_tags = [ :request_id ]
  config.logger   = ActiveSupport::TaggedLogging.logger(STDOUT)

  config.log_level = ENV.fetch("RAILS_LOG_LEVEL", "info")

  config.silence_healthcheck_path = "/up"

  config.active_support.report_deprecations = false

  config.i18n.fallbacks = true
end
