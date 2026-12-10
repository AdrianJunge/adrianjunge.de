require "test_helper"

class FeedsControllerTest < ActionDispatch::IntegrationTest
  test "rss feed merges blog posts and ctf writeups" do
    get feed_path

    assert_response :success
    assert_equal "application/rss+xml", response.media_type
    document = Nokogiri::XML(response.body)
    assert_empty document.errors
    assert_equal "adrianjunge.de", document.at_xpath("/rss/channel/title").text
    assert_equal expected_feed_urls, document.xpath("/rss/channel/item/link").map(&:text)
    assert_equal expected_feed_categories.flatten, document.xpath("/rss/channel/item/category").map(&:text)
    assert_not_includes response.body, "%2520"
  end

  test "xml feed path renders the rss feed as browser-friendly xml" do
    get feed_xml_path

    assert_response :success
    assert_equal "application/xml", response.media_type
    document = Nokogiri::XML(response.body)
    assert_empty document.errors
    assert_equal "adrianjunge.de", document.at_xpath("/rss/channel/title").text
    assert_equal expected_feed_urls, document.xpath("/rss/channel/item/link").map(&:text)
  end

  test "atom feed merges blog posts and ctf writeups" do
    get feed_path(format: :atom)

    assert_response :success
    assert_equal "application/atom+xml", response.media_type
    document = Nokogiri::XML(response.body)
    assert_empty document.errors
    namespace = { "atom" => "http://www.w3.org/2005/Atom" }
    assert_equal "Adrian Junge", document.at_xpath("/atom:feed/atom:author/atom:name", namespace).text
    assert_equal "adrianjunge.de", document.at_xpath("/atom:feed/atom:title", namespace).text
    assert_equal expected_feed_urls,
                 document.xpath("/atom:feed/atom:entry/atom:link[@rel='alternate']", namespace).map { |node| node["href"] }
    assert_equal expected_feed_categories.flatten,
                 document.xpath("/atom:feed/atom:entry/atom:category", namespace).map { |node| node["term"] }
    assert_not_includes response.body, "%2520"
  end

  test "json feed merges blog posts and ctf writeups" do
    get feed_json_path

    assert_response :success
    assert_equal "application/feed+json", response.media_type
    feed = JSON.parse(response.body)
    assert_equal "https://jsonfeed.org/version/1.1", feed["version"]
    assert_equal "adrianjunge.de", feed["title"]
    assert_equal feed_json_url, feed["feed_url"]
    assert_equal expected_feed_urls, feed["items"].map { |item| item["url"] }
    assert_equal expected_feed_categories, feed["items"].map { |item| item["tags"] }
    assert_not_includes response.body, "%2520"
  end

  test "entries carry the whole article as portable HTML beside a plain summary" do
    repository = fixture_content_repository
    with_stubbed_content_repository(repository) do
      get feed_json_path
      entries = JSON.parse(response.body).fetch("items")
      entry = entries.find { |item| item["url"].end_with?("/ctf/democtf/space-writeup") }

      assert_equal repository.ctf_post("democtf", "space-writeup")[:summary], entry.fetch("summary")
      content = Nokogiri::HTML.fragment(entry.fetch("content_html"))
      assert_operator content.text.squish.length, :>, entry["summary"].length
      assert_empty content.css("button, script, style, [class], [style], [hidden], [id]")
      assert content.css("a[href], img[src]").all? { |node| (node["href"] || node["src"]).match?(%r{\A(?:https?:|mailto:)}) }, "feed addresses must be absolute"

      get feed_path
      document = Nokogiri::XML(response.body)
      item = document.xpath("/rss/channel/item").find { |node| node.at_xpath("link").text.end_with?("/ctf/democtf/space-writeup") }
      assert_equal entry["summary"], item.at_xpath("description").text
      assert_equal entry["content_html"], item.at_xpath("content:encoded", "content" => "http://purl.org/rss/1.0/modules/content/").text.strip

      get feed_path(format: :atom)
      atom = Nokogiri::XML(response.body)
      atom.remove_namespaces!
      atom_entry = atom.xpath("/feed/entry").find { |node| node.at_xpath("link[@rel='alternate']")["href"].end_with?("/ctf/democtf/space-writeup") }
      assert_equal entry["summary"], atom_entry.at_xpath("summary").text
      assert_equal entry["content_html"], atom_entry.at_xpath("content[@type='html']").text.strip
    end
  end

  test "every entry is identified by the address it is published at" do
    repository = fixture_content_repository
    with_stubbed_content_repository(repository) do
      get feed_json_path
      items = JSON.parse(response.body).fetch("items")

      assert_includes items.map { |item| item.fetch("url") }, "#{SiteProfile.origin}/ctf/democtf/space-writeup"
      items.each do |item|
        assert_equal item.fetch("url"), item.fetch("id")
        get item.fetch("id").delete_prefix(SiteProfile.origin)
        assert_response :success
      end
    end
  end

  test "legacy section feeds return not found" do
    %w[ctf blog].product([ "", ".xml", ".atom", ".json" ]).each do |section, format|
      path = "/#{section}/feed#{format}"
      get path
      assert_response :not_found
      assert_nil response.headers["Location"]
      assert_select "main.error-page"

      head path
      assert_response :not_found
      assert_nil response.headers["Location"]
      assert_empty response.body
    end
  end

  test "feeds are stable across requests and honor conditional validators" do
    [ feed_path, feed_xml_path, feed_path(format: :atom), feed_json_path ].each do |path|
      get path
      assert_response :success
      body = response.body
      etag = response.headers.fetch("ETag")
      get path
      assert_equal body, response.body
      assert_equal etag, response.headers["ETag"]
      get path, headers: { "If-None-Match" => etag }
      assert_response :not_modified
      assert_empty response.body
    end
  end

  test "editing relevant feed fields changes the validator without changing publication" do
    repository = fixture_content_repository
    with_stubbed_content_repository(repository) do
      get feed_json_path
      etag = response.headers.fetch("ETag")
      post = repository.blog_posts.first
      published = post[:published]
      post[:title] = "Revised fixture title"
      post[:modified] = published + 1.day
      get feed_json_path, headers: { "If-None-Match" => etag }
      assert_response :success
      assert_not_equal etag, response.headers["ETag"]
      item = JSON.parse(response.body).fetch("items").find { |entry| entry["title"] == post[:title] }
      assert_equal published.iso8601, item["date_published"]
      assert_equal post[:modified].iso8601, item["date_modified"]
    end
  end

  test "empty feeds use a deterministic epoch" do
    repository = Object.new
    repository.define_singleton_method(:feed_posts) { [] }
    with_stubbed_content_repository(repository) do
      get feed_path
      assert_response :success
      document = Nokogiri::XML(response.body)
      assert_equal ContentDate::EPOCH.rfc2822, document.at_xpath("/rss/channel/lastBuildDate").text
    end
  end

  test "entry coauthors are preserved in JSON Atom and RSS attribution" do
    repository = fixture_content_repository
    post = repository.blog_posts.first
    post[:metadata]["article_authors"] = [ { "name" => SiteProfile.name, "url" => "/about" }, { "name" => "Guest Writer", "url" => "https://example.org/guest" } ]
    post[:authors] = ArticleAuthor.normalize(post[:metadata]["article_authors"])

    with_stubbed_content_repository(repository) do
      get feed_json_path
      item = JSON.parse(response.body).fetch("items").find { |entry| entry["title"] == post[:title] }
      assert_equal post[:authors].as_json, item.fetch("authors")

      get feed_path(format: :atom)
      document = Nokogiri::XML(response.body)
      namespace = { "atom" => "http://www.w3.org/2005/Atom" }
      entry = document.xpath("/atom:feed/atom:entry", namespace).find { |node| node.at_xpath("atom:title", namespace).text == post[:title] }
      assert_equal [ SiteProfile.name, "Guest Writer" ], entry.xpath("atom:author/atom:name", namespace).map(&:text)
      assert_equal post[:authors].map { |author| author[:url] }, entry.xpath("atom:author/atom:uri", namespace).map(&:text)

      get feed_path
      document = Nokogiri::XML(response.body)
      entry = document.xpath("/rss/channel/item").find { |node| node.at_xpath("title").text == post[:title] }
      assert_equal [ SiteProfile.name, "Guest Writer" ], entry.xpath("dc:creator", "dc" => "http://purl.org/dc/elements/1.1/").map(&:text)
    end
  end

  test "feed URLs and validators do not depend on the incoming host" do
    get feed_json_path
    body = response.body
    etag = response.headers.fetch("ETag")
    host! "preview.example.test"
    get feed_json_path
    assert_response :success
    assert_equal body, response.body
    assert_equal etag, response.headers["ETag"]
    assert JSON.parse(body).fetch("items").all? { |item| item.fetch("url").start_with?(SiteProfile.origin) }
  end

  test "changing article authors invalidates the feed validator" do
    repository = fixture_content_repository
    with_stubbed_content_repository(repository) do
      get feed_json_path
      etag = response.headers.fetch("ETag")
      repository.blog_posts.first[:authors] = [ { name: "Updated Writer" } ]
      get feed_json_path, headers: { "If-None-Match" => etag }
      assert_response :success
      assert_not_equal etag, response.headers["ETag"]
    end
  end

  private

  def expected_feed_urls
    production_content_repository.feed_posts.map do |item|
      path, fragment = item[:link].to_s.split("#", 2)
      encoded_path = path.split("/", -1).map { |segment| ERB::Util.url_encode(CGI.unescape(segment)) }.join("/")
      SiteProfile.absolute_url("#{encoded_path}#{"##{fragment}" if fragment.present?}")
    end
  end

  def expected_feed_categories
    production_content_repository.feed_posts.map do |item|
      [ item[:source_label], *ContentTagTaxonomy.canonical_values(item[:categories]) ].uniq
    end
  end
end
