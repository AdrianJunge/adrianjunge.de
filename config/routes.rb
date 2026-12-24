Rails.application.routes.draw do
  content_slug = /[a-z0-9]+(?:-[a-z0-9]+)*/
  asset_id = /[0-9a-f]{64}/

  # One canonical host: www is an alias, not a second copy of the site.
  constraints(host: "www.#{URI(SiteProfile.origin).host}") do
    match "(*path)", via: :all, format: false, to: redirect(status: 301) { |_params, request| "#{SiteProfile.origin}#{request.fullpath}" }
  end

  root "landing#index"
  get "/up", to: "rails/health#show", as: :rails_health_check
  get "/importmap.json", to: "importmaps#show", defaults: { format: :json }

  get "/about", to: "aboutme#index", as: :about
  get "/search/index.json", to: "search#data", as: :site_search_index, defaults: { format: :json }
  get "/sitemap.xml", to: "seo#sitemap", defaults: { format: :xml }
  get "/feed", to: "feeds#show", as: :feed, defaults: { format: :rss }
  get "/feed.xml", to: "feeds#show", as: :feed_xml, defaults: { format: :rss }
  get "/feed.atom", to: "feeds#show", defaults: { format: :atom }
  get "/feed.json", to: "feeds#show", as: :feed_json, defaults: { format: :json }

  get "/ctf/resources/:id",
      to: "ctf_files#download",
      as: :ctf_file_download,
      constraints: { id: asset_id },
      format: false

  get "/ctf", to: "ctf#index"
  get "/ctf/:which", to: "ctf#which", constraints: { which: content_slug }, format: false
  get "/ctf/:which/:writeup",
      to: "ctf#writeup",
      constraints: { which: content_slug, writeup: content_slug },
      format: false

  get "/timeline", to: "posts#timeline", as: :timeline

  get "/blog", to: "blog#index", as: :blog
  get "/blog/:which", to: "blog#show", as: :blog_post, constraints: { which: content_slug }, format: false

  match "/400", to: "errors#bad_request", via: :all
  match "/404", to: "errors#not_found", via: :all
  match "/422", to: "errors#unprocessable_entity", via: :all
  match "/500", to: "errors#internal_server_error", via: :all
  match "*unmatched", to: "errors#not_found", via: :all, constraints: ->(request) { !request.path.start_with?("/rails/") }
end
