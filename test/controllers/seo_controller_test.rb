require "test_helper"

class SeoControllerTest < ActionDispatch::IntegrationTest
  test "root page exposes shared SEO metadata and feed discovery" do
    get root_path

    assert_response :success
    assert_select "html[lang=?]", "en"
    assert_select "meta[charset=?]", "utf-8"
    assert_select "link[rel='canonical'][href=?]", root_url
    assert_select "meta[property='og:site_name'][content=?]", SeoHelper::SITE_NAME
    assert_select "meta[property='og:type'][content=?]", "website"
    assert_select "meta[property='og:description'][content=?]", SiteProfile.description
    assert_select "meta[name='twitter:card'][content=?]", "summary_large_image"
    assert_json_ld_type "WebSite"
    assert_nil json_ld_by_type("WebSite")["potentialAction"]
    assert_select "link[rel='stylesheet'][href*='xterm']", 0
    assert_select "link[rel='alternate'][title='adrianjunge.de (RSS)'][href=?]", feed_xml_url
    assert_select "link[rel='alternate'][title='adrianjunge.de (Atom)'][href=?]", feed_url(format: :atom)
    assert_select "link[rel='alternate'][title='adrianjunge.de (JSON Feed)'][href=?]", feed_json_url
    assert_json_ld_type "BreadcrumbList"
    assert_select "link[rel='alternate'][title='Blog Posts (RSS)']", 0
    assert_select "link[rel='alternate'][title='CTF Writeups (RSS)']", 0
  end

  test "link previews use the Doge card with the description of the shared page" do
    image = SiteProfile.absolute_url(ActionController::Base.helpers.asset_path(SeoHelper::DEFAULT_IMAGE))
    repository = production_content_repository
    pages = [ root_path, about_path, blog_path, ctf_path, timeline_path, repository.ctf_events.first[:metadata].fetch("writeups") ]
    pages.each do |path|
      get path, headers: { "User-Agent" => "TelegramBot (like TwitterBot)" }
      assert_response :success
      assert_select "meta[property='og:image'][content=?]", image, 1
      assert_select "meta[name='twitter:image'][content=?]", image, 1
      assert_select "meta[property='og:image:alt'][content*='Doge']", 1
      description = css_select("meta[name='description']").sole["content"]
      assert_predicate description, :present?
      assert_select "meta[property='og:description'][content=?]", description, 1
      assert_select "meta[name='twitter:description'][content=?]", description, 1
    end
  end

  test "CTF article metadata mirrors the selected repository record" do
    post = production_content_repository.ctf_posts.find do |candidate|
      candidate[:metadata]["published"].present? && Array(candidate[:metadata]["categories"]).any?
    end || flunk("expected a published categorized CTF writeup")
    metadata = post[:metadata]
    section = metadata["ctf"].presence || post[:which]
    expected_tags = (Array(metadata["categories"]) + [ post[:which] ]).map(&:to_s).reject(&:blank?).uniq

    get post[:link]

    assert_response :success
    assert_select "meta[property='og:type'][content=?]", "article"
    assert_select "meta[property='article:published_time'][content]", 1
    assert_select "meta[property='article:section'][content=?]", section
    assert_equal expected_tags.sort, meta_contents("meta[property='article:tag']").sort

    article = json_ld_by_type("TechArticle")
    assert article
    assert_equal "#{post[:title]} - #{section} writeup", article.fetch("headline")
    assert_equal section, article.fetch("articleSection")
    assert_equal absolute_url_for(post[:link]), article.fetch("url")
    assert_equal SeoHelper::SITE_AUTHOR, article.fetch("author").fetch("name")
    assert_equal post[:published].iso8601, article.fetch("datePublished")
    assert_equal post[:modified].iso8601, article.fetch("dateModified")
    assert_json_ld_type "BreadcrumbList"
  end

  test "blog article metadata mirrors the selected repository record" do
    repository = production_content_repository
    post = repository.blog_posts.find do |candidate|
      candidate[:metadata]["published"].present? && candidate[:which].present?
    end || flunk("expected a published blog post")
    expected_tags = (Array(post[:metadata]["categories"]) + [ post[:which] ]).map(&:to_s).reject(&:blank?).uniq

    get post[:link]

    assert_response :success
    assert_select "meta[property='og:type'][content=?]", "article"
    assert_select "meta[property='article:section'][content=?]", post[:which]
    assert_equal expected_tags.sort, meta_contents("meta[property='article:tag']").sort

    article = json_ld_by_type("TechArticle")
    assert article
    assert_equal post[:title], article.fetch("headline")
    assert_equal post[:which], article.fetch("articleSection")
    assert_equal absolute_url_for(post[:link]), article.fetch("url")
    assert_json_ld_type "BreadcrumbList"
  end

  test "collection JSON-LD lists complete current collections" do
    repository = production_content_repository
    index = ContentIndex.new(repository: repository)
    cases = [
      [ blog_path, repository.blog_posts.map { |post| [ post[:title], post[:link] ] } ],
      [ ctf_path, repository.ctf_events.map { |event| [ event[:name], event[:metadata]["writeups"] ] } ],
      [ timeline_path, index.all_items.map { |item| [ item[:title], item[:link].presence || item[:url] ] } ]
    ]

    cases.each do |path, expected_items|
      get path

      assert_response :success
      collection = json_ld_by_type("CollectionPage")
      assert collection, "missing CollectionPage JSON-LD for #{path}"
      assert_equal expected_json_ld_items(expected_items), json_ld_item_pairs(collection)
      assert_json_ld_type "BreadcrumbList"
    end

    get about_path
    assert_response :success
    collection = json_ld_by_type("CollectionPage")
    assert collection
    assert_equal %w[cves bug-bounties my-challenges certificates talks achievements].map { |anchor| absolute_url_for("/about##{anchor}") }.sort,
                 collection.dig("mainEntity", "itemListElement").map { |item| item.fetch("url") }.sort
    assert_json_ld_type "BreadcrumbList"
  end

  test "error pages are excluded from indexing" do
    get "/404"

    assert_response :not_found
    assert_select "meta[name='robots'][content=?]", "noindex, nofollow"
    assert_select "link[rel='canonical']", 0
  end

  test "every article previews with its own card and a summary of what it covers" do
    repository = production_content_repository
    (repository.blog_posts + repository.ctf_posts).each do |post|
      logical = post[:type] == "ctf" ? "social/ctf/#{post[:directory]}/#{post[:slug]}.png" : "social/blog/#{post[:slug]}.png"
      assert ContentImageHelper.manifest.key?(logical), "missing preview card #{logical}; run scripts/images/export.py"
      image = SiteProfile.absolute_url(ActionController::Base.helpers.asset_path(logical))

      get post[:link]
      assert_response :success
      assert_select "meta[property='og:image'][content=?]", image, 1
      assert_select "meta[name='twitter:image'][content=?]", image, 1
      assert_select "meta[property='og:image:width'][content='1200']", 1
      assert_select "meta[property='og:image:height'][content='630']", 1
      assert_select "meta[property='og:image:alt'][content*=?]", post[:title], 1
      schema = css_select("script[type='application/ld+json']").flat_map { |node| Array.wrap(JSON.parse(node.text)) }.find { |entry| entry["@type"] == "TechArticle" }
      assert_equal image, schema.fetch("image")
      assert_select "meta[name='description'][content=?]", post[:summary].squish, 1
      assert_operator post[:summary].length, :<=, 320, "#{post[:link]} needs a shorter description"
    end
    writeups_with_tldr = repository.ctf_posts.select { |post| ArticleSummary.from_markdown(post[:body]) }
    assert_operator writeups_with_tldr.length, :>=, 18
    writeups_with_tldr.each { |post| assert_not_equal post[:metadata]["description"].to_s.squish, post[:summary] }
  end

  test "sitemap URL set exactly matches public repository routes" do
    repository = production_content_repository

    get "/sitemap.xml"

    assert_response :success
    assert_equal "application/xml", response.media_type
    document = Nokogiri::XML(response.body)
    assert_empty document.errors
    actual_urls = document.xpath("//*[local-name()='url']/*[local-name()='loc']").map(&:text).sort
    expected_urls = [ root_url, about_url, ctf_url, blog_url, timeline_url ]
    expected_urls.concat(repository.blog_posts.map { |post| blog_post_url(post[:slug]) })
    repository.ctf_events.each do |event|
      posts = repository.ctf_posts_for_event(event[:slug])
      next if posts.empty?

      expected_urls << "#{ctf_url}/#{ERB::Util.url_encode(event[:slug])}"
      expected_urls.concat(posts.map do |post|
        "#{ctf_url}/#{ERB::Util.url_encode(post[:directory])}/#{ERB::Util.url_encode(post[:slug])}"
      end)
    end

    assert_equal expected_urls.uniq.sort, actual_urls
    lastmods = document.xpath("//*[local-name()='url']/*[local-name()='lastmod']")
    assert_equal actual_urls.length, lastmods.length
    assert lastmods.all? { |node| node.text.match?(/\A\d{4}-\d{2}-\d{2}\z/) }
    assert actual_urls.none? { |url| url.include?("/feed") }
  end

  test "robots file points crawlers at the sitemap" do
    get "/robots.txt"

    assert_response :success
    assert_includes response.body, "User-agent: *"
    assert_includes response.body, "Allow: /"
    assert_includes response.body, "Sitemap: https://adrianjunge.de/sitemap.xml"
  end

  test "sitemap honors conditional requests" do
    get "/sitemap.xml"
    assert_response :success
    etag = response.headers.fetch("ETag")
    get "/sitemap.xml", headers: { "If-None-Match" => etag }
    assert_response :not_modified
  end

  test "canonical metadata stays on the configured origin across request hosts" do
    host! "preview.example.test"
    get root_path, headers: { "X-Forwarded-Host" => "proxy.example.test", "X-Forwarded-Proto" => "http" }
    assert_response :success
    assert_select "link[rel='canonical'][href=?]", "https://adrianjunge.de/"
    assert_select "meta[property='og:image'][content^='https://adrianjunge.de/']", 1
    assert_select "link[rel='alternate'][href=?]", "https://adrianjunge.de/feed.json"

    get "/sitemap.xml"
    urls = Nokogiri::XML(response.body).xpath("//*[local-name()='loc']").map(&:text)
    assert urls.all? { |url| url.start_with?("https://adrianjunge.de/") }
  end

  test "person schema separates personal profiles from team affiliation" do
    get about_path
    person = json_ld_by_type("Person")
    assert_equal SiteProfile.social_links.values_at(:github, :linkedin), person.fetch("sameAs")
    assert person.fetch("affiliation").any? { |entry| entry["name"] == "KITCTF" }
    assert_not_includes person.fetch("sameAs"), "https://ctftime.org/team/7221/"
  end

  test "blog and CTF coauthors appear in visible attribution and article metadata" do
    repository = fixture_content_repository
    posts = [ repository.blog_post("alpha-post"), repository.ctf_post("democtf", "space-writeup") ]
    posts.each do |post|
      post[:metadata]["article_authors"] = [ { "name" => SiteProfile.name, "url" => "/about" }, { "name" => "Guest Writer", "url" => "https://example.org/guest" } ]
      post[:authors] = ArticleAuthor.normalize(post[:metadata]["article_authors"])
    end

    with_stubbed_content_repository(repository) do
      posts.each do |post|
        get post[:link]
        assert_response :success
        assert_select ".article-authors", text: /Article by/
        assert_select ".article-authors a[href='https://example.org/guest']", text: "Guest Writer"
        assert_equal [ SiteProfile.name, "Guest Writer" ], meta_contents("meta[property='article:author']")
        assert_equal [ SiteProfile.name, "Guest Writer" ], json_ld_by_type("TechArticle").fetch("author").map { |author| author.fetch("name") }
      end
    end
  end

  test "site identity is shared by the footer and profile metadata" do
    get root_path
    assert_select "footer a[data-contact-email=?][hidden]:not([href])", SiteProfile.encoded_email
    assert_not_includes response.body, SiteProfile.email
    assert_select "footer noscript", text: "Email: #{SiteProfile.readable_email}"
    assert_select ".landing-kicker", text: "#{SiteProfile.name} (#{SiteProfile.handle})"
  end

  private

  def json_ld_documents
    css_select("script[type='application/ld+json']").flat_map do |node|
      value = JSON.parse(node.text)
      value.is_a?(Array) ? value : [ value ]
    end
  end

  def json_ld_by_type(type)
    json_ld_documents.find { |document| document["@type"] == type }
  end

  def assert_json_ld_type(type, nested: false)
    found = if nested
      json_ld_documents.any? { |document| json_ld_contains_type?(document, type) }
    else
      json_ld_by_type(type).present?
    end
    assert found, "expected JSON-LD type #{type}"
  end

  def json_ld_contains_type?(value, type)
    case value
    when Hash
      value["@type"] == type || value.values.any? { |child| json_ld_contains_type?(child, type) }
    when Array
      value.any? { |child| json_ld_contains_type?(child, type) }
    else
      false
    end
  end

  def json_ld_item_pairs(collection)
    Array(collection.dig("mainEntity", "itemListElement"))
      .map { |item| [ item.fetch("name"), item.fetch("url") ] }
      .sort
  end

  def expected_json_ld_items(items)
    items.map { |title, link| [ Nokogiri::HTML.fragment(title.to_s).text.squish, absolute_url_for(link) ] }.sort
  end

  def meta_contents(selector)
    css_select(selector).map { |node| node["content"] }
  end

  def absolute_url_for(path)
    return path if path.to_s.match?(%r{\Ahttps?://})

    SiteProfile.absolute_url(path)
  end
end
