require "test_helper"

class ArticleReadingTest < ActionDispatch::IntegrationTest
  test "blog articles show slide resources before their description" do
    get "/blog/joomla-sqli"
    assert_response :success

    assert_select ".blog-article-meta-panel > .article-meta-row.writeup-article-actions + .article-description[aria-label='Post description']", 1
    assert_select ".blog-article-meta-panel .writeup-article-actions" do
      assert_select ".article-meta-row-label", text: "Resources"
      {
        "KITCTF & university lab slides" => "/talks/teaching-ai-to-hack-joomla-real-world-vuln.pdf",
        "OWASP Karlsruhe slides" => "/talks/teaching-ai-to-hack-joomla-owasp.pdf",
        "BSides Munich slides" => "/talks/teaching-ai-to-hack-joomla-bsides.pdf"
      }.each do |label, url|
        assert_select "a.open-pdf-btn[href=?][target='_blank'][rel='noopener']", url, text: label
      end
      assert_select "a.open-pdf-btn", count: 3
    end

    get production_content_repository.blog_posts.find { |post| post[:metadata]["slides"].blank? }[:link]
    assert_response :success
    assert_select ".blog-article-meta-panel .writeup-article-actions", 0
  end

  test "blog and CTF articles end with previous and next navigation and cards for related reading" do
    all_links = (production_content_repository.blog_posts + production_content_repository.ctf_posts).map { |post| post[:link] }
    [ production_content_repository.blog_posts, production_content_repository.ctf_posts ].each do |posts|
      assert_operator posts.length, :>=, 3
      get posts[1][:link]
      assert_response :success
      assert_select ".writeup-container > .next-previous-writeups" do
        assert_select ".previous-writeup-btn[href=?]", posts[2][:link]
        assert_select ".next-writeup-btn[href=?]", posts[0][:link]
      end
      assert_select ".writeup-container > .next-previous-writeups + .article-footer:last-child", 1
      cards = css_select(".article-footer .article-related-list > li > article.blog-post-card")
      related = cards.map { |card| card.at_css("a.blog-post-card-hitbox")["href"] }
      assert_includes 1..2, related.length
      assert_not_includes related, posts[1][:link]
      assert_equal related.uniq, related
      related.each { |link| assert_includes all_links, link }
      # Each one is the card the blog and CTF lists use, under the section's heading.
      cards.each do |card|
        target = (production_content_repository.blog_posts + production_content_repository.ctf_posts).find { |post| post[:link] == card.at_css("a.blog-post-card-hitbox")["href"] }
        assert_equal target[:title], card.at_css("h3.blog-post-title").text.squish
        assert_equal target[:type] == "ctf", card["class"].split.include?("writeup-post-card")
        assert_equal 1, card.css(".blog-post-card-content > .blog-post-card-logo > img, .blog-post-card-content > .blog-post-card-logo > svg").length, "the logo has its own column"
        assert_operator card.css(".blog-post-meta-row .content-tag").length, :>=, 1
        assert_equal 1, card.css("p.blog-post-description").length
        assert_equal [ ContentDate.display_label(target[:metadata]["published"]), target[:reading_time_label] ],
                     [ card.at_css(".blog-post-date time").text, card.at_css(".blog-post-reading-time").text ]
        assert_empty card.css("button"), "tags lead to the timeline; nothing here filters this page"
      end
      # The article ends with the cards: no feed or contact line follows them.
      assert_select ".article-footer > *", 1
      assert_select ".article-follow", 0
      assert_select ".writeup-container [data-contact-email]", 0
    end
  end

  test "an article's title is followed by one line of details and nothing sits above it" do
    blog = production_content_repository.blog_posts.first
    get blog[:link]
    assert_response :success
    assert_select ".writeup-year", 0
    assert_select "h1.writeup-title + p.post-meta-line + .article-meta-panel", 1
    assert_equal [ ContentDate.display_label(blog[:metadata]["published"]), blog[:reading_time_label] ],
                 css_select(".post-meta-line .post-meta-item").map { |item| item.text.squish }
    # The category that used to sit above the title is still among the tags or left out, never a label of its own.
    assert_select ".writeup-container > p:not(.post-meta-line)", 0

    writeup = production_content_repository.ctf_posts.find { |post| Array(post[:metadata]["authors"]).any? }
    get writeup[:link]
    assert_response :success
    assert_select ".writeup-year", 0
    assert_select "h1.writeup-title + p.post-meta-line + .article-meta-panel", 1
    groups = css_select(".post-meta-line > .post-meta-group")
    event = "#{writeup[:which]}-#{production_content_repository.ctf_event_year(writeup[:metadata])}"
    assert_equal event, groups[0].text.squish, "the event leads the line"
    assert_match(/\AChallenge by /, groups[1].at_css(".writeup-authors-article").text.squish)
    assert_equal ContentDate.display_label(writeup[:metadata]["published"]), groups[2].at_css("time").text
    assert_equal writeup[:reading_time_label], groups[3].text.squish
    # Between two entries: one space for the stylesheet to paint a dot on, and no other whitespace.
    separators = css_select(".post-meta-line > .post-meta-separator[aria-hidden='true']")
    assert_equal groups.length - 1, separators.length
    assert_equal [ " " ], separators.map(&:text).uniq
    assert_equal groups.length + separators.length, css_select(".post-meta-line").first.children.length
  end

  test "blog and CTF articles retain their original dates social artwork and feed autodiscovery" do
    [ production_content_repository.blog_posts.first, production_content_repository.ctf_posts.first ].each do |post|
      get post[:link]
      assert_response :success
      assert_select "time.post-meta-item[datetime=?]", post[:metadata]["published"],
                    text: ContentDate.display_label(post[:metadata]["published"])
      assert_select "link[rel='alternate'][type='application/rss+xml'][href=?]", feed_xml_url
      assert_select "link[rel='alternate'][type='application/atom+xml'][href=?]", feed_url(format: :atom)
      assert_select "link[rel='alternate'][type='application/feed+json'][href=?]", feed_json_url
      assert_select ".article-corrections", 0
      assert_select "a", text: "Suggest a correction", count: 0
      assert_select "meta[property='og:image'][content*='/social/']", 1
      assert_select "meta[name='twitter:image'][content*='/social/']", 1
    end
  end

  test "reader summaries describe writeups in SEO without replacing the original challenge prompt" do
    repository = fixture_content_repository
    post = repository.ctf_post("democtf", "winner")
    assert_equal post[:metadata]["reader_summary"], post[:description]
    assert_equal post[:metadata]["reader_summary"], post[:summary]

    with_stubbed_content_repository(repository) do
      get post[:link]
      assert_response :success
      assert_select "meta[name='description'][content=?]", post[:description]
      assert_select "meta[property='og:description'][content=?]", post[:description]
      assert_select ".article-description[aria-label='About this writeup'] h2", text: "About this writeup"
      assert_select ".article-description[aria-label='About this writeup'] p", text: post[:metadata]["reader_summary"].squish
      assert_select ".article-description[aria-label='Challenge description'] p", text: post[:metadata]["description"].squish

      get "/ctf/#{post[:directory]}"
      assert_response :success
      assert_select ".blog-post-description", text: post[:metadata]["reader_summary"].squish
      assert_select ".blog-post-description", text: post[:metadata]["description"].squish, count: 0
    end
  end
end
