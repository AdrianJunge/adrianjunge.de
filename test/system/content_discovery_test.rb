require "application_system_test_case"

class ContentDiscoveryTest < ApplicationSystemTestCase
  test "article endings offer previous and next and two small list cards for related reading, side by side where there is room" do
    articles = [ production_content_repository.blog_posts, production_content_repository.ctf_posts ]

    [ 390, 1440 ].each do |width|
      page.current_window.resize_to(width, 1000)

      articles.each do |posts|
        visit posts[1][:link]
        within ".writeup-container > .next-previous-writeups" do
          assert_selector ".previous-writeup-btn[href='#{posts[2][:link]}']"
          assert_selector ".next-writeup-btn[href='#{posts[0][:link]}']"
        end
        within ".writeup-container > .article-footer:last-child" do
          assert_selector ".article-related-list > li > .blog-post-card", between: 1..2
          assert_no_selector ".blog-post-card-hitbox[href='#{posts[1][:link]}']"
          # Each is the card the lists use: logo, title, tags, the start of the summary, date and length.
          all(".blog-post-card").each do |card|
            assert card.has_selector?(".blog-post-card-logo img, .blog-post-card-logo svg", count: 1)
            assert card.has_selector?(".blog-post-title", text: /\S/) && card.has_selector?(".content-tag", minimum: 1)
            assert card.has_selector?(".blog-post-date", text: /\d{4}\s+\d+ min read/)
          end
          assert_no_selector ".article-follow, [data-contact-email]", visible: :all
        end
        measure = <<~JS
          (scope) => [...document.querySelectorAll(scope + " .blog-post-card")].map(card => {
            const box = card.getBoundingClientRect();
            const media = card.querySelector(".blog-post-card-logo").getBoundingClientRect();
            const logo = card.querySelector(".blog-post-card-logo img, .blog-post-card-logo svg").getBoundingClientRect();
            const details = card.querySelector(".blog-post-card-details").getBoundingClientRect();
            const summary = card.querySelector(".blog-post-description");
            const style = getComputedStyle(card.querySelector(".blog-post-card-logo"));
            const title = document.createRange();
            title.selectNodeContents(card.querySelector(".blog-post-title"));
            const titleBox = title.getBoundingClientRect();
            return { left: Math.round(box.left), width: Math.round(box.width), top: Math.round(box.top),
                     titleSize: parseFloat(getComputedStyle(card.querySelector(".blog-post-title")).fontSize),
                     titleOffCentre: Math.abs((titleBox.left + titleBox.right) / 2 - (details.left + details.right) / 2),
                     mediaBeside: media.right <= details.left + 1, mediaAbove: media.bottom <= details.top + 1,
                     mediaHeight: Math.round(media.height), mediaWidth: Math.round(media.width), cardHeight: Math.round(box.height),
                     logoOffCentre: [Math.abs((logo.left + logo.right) / 2 - (media.left + media.right) / 2), Math.abs((logo.top + logo.bottom) / 2 - (media.top + media.bottom) / 2)],
                     divider: [style.borderRightWidth, style.borderBottomWidth],
                     summaryLines: Math.round(summary.getBoundingClientRect().height / parseFloat(getComputedStyle(summary).lineHeight)),
                     cut: card.scrollWidth > card.clientWidth + 1 };
          })
        JS
        cards = page.evaluate_script("(#{measure})('.article-related-list')")
        footer = page.evaluate_script("(() => { const box = document.querySelector('.article-footer').getBoundingClientRect(); return [Math.round(box.left), Math.round(box.width)]; })()")
        label = page.evaluate_script(<<~JS)
          (() => {
            const text = document.createRange();
            text.selectNodeContents(document.querySelector(".article-related-heading"));
            const box = text.getBoundingClientRect(), column = document.querySelector(".article-footer").getBoundingClientRect();
            return { fromStart: Math.abs(box.left - column.left), offCentre: Math.abs((box.left + box.right) / 2 - (column.left + column.right) / 2) };
          })()
        JS
        assert_equal 2, cards.length, "#{posts[1][:link]} should have two related articles for this check"
        cards.each do |card|
          assert_equal false, card["cut"]
          assert_operator card["logoOffCentre"].max, :<, 1.5, "the logo is centred in its own space"
          assert_operator card["titleOffCentre"], :<, 1.5, "the title is centred beside or under the logo"
          assert_operator card["summaryLines"], :<=, 2, "only the start of the summary is shown"
          if width == 1440
            assert card["mediaBeside"] && card["mediaHeight"] == card["cardHeight"] - 2, "a logo column runs down the side: #{card.inspect}"
          else
            assert card["mediaAbove"] && card["mediaWidth"] == card["width"] - 2, "on a phone the logo has a band across the top: #{card.inspect}"
          end
        end
        if width == 1440
          assert_equal 1, cards.map { |card| card["top"] }.uniq.length, "the cards sit side by side: #{cards.inspect}"
          assert_equal 1, cards.map { |card| card["cardHeight"] }.uniq.length, "and are equally tall"
          assert_operator cards.map { |card| card["width"] }.minmax.reduce(:-).abs, :<=, 1, "and equally wide"
          assert_equal footer.first, cards.first["left"], "sharing the article column between them"
          assert_in_delta footer.sum, cards.last["left"] + cards.last["width"], 1, "from one edge to the other"
          assert_operator label["fromStart"], :<, 1, "the label starts with the column"
        else
          assert_equal cards.length, cards.map { |card| card["top"] }.uniq.length, "one card under another on a phone"
          cards.each { |card| assert_equal footer, [ card["left"], card["width"] ], "each spanning the article column" }
          assert_operator label["offCentre"], :<, 1, "the label is centred on a phone"
        end

        # The same card, measured on the list it comes from, is laid out the same way...
        list = posts[1][:type] == "ctf" ? "/ctf/#{posts[1][:directory]}" : "/blog"
        visit list
        assert_selector ".blog-post-card", minimum: 1
        listed = page.evaluate_script("(#{measure})('.content-page')").first
        visit posts[1][:link]
        assert_selector ".article-related-list .blog-post-card", minimum: 1
        assert_equal listed.slice("mediaBeside", "mediaAbove", "divider"), cards.first.slice("mediaBeside", "mediaAbove", "divider")
        # ...at a smaller size.
        assert_operator cards.first["titleSize"], :<, listed["titleSize"]
        assert_operator cards.first["mediaWidth"], :<, listed["mediaWidth"] if width == 1440
        assert_operator cards.first["width"], :<, listed["width"] / 2.0 if width == 1440
        assert_operator cards.first["mediaHeight"], :<, listed["mediaHeight"] if width == 390
        assert_no_horizontal_overflow(width)
        related = first(".article-related-list .blog-post-card-hitbox")
        destination = URI.parse(related[:href]).path
        # Anywhere on the card that is not a tag or an author opens the article: here, its logo.
        to_logo = page.evaluate_script(<<~JS)
          (() => {
            const card = document.querySelector(".article-related-list .blog-post-card");
            const whole = card.querySelector(".blog-post-card-hitbox").getBoundingClientRect();
            const logo = card.querySelector(".blog-post-card-logo").getBoundingClientRect();
            return [Math.round((logo.left + logo.right - whole.left - whole.right) / 2), Math.round((logo.top + logo.bottom - whole.top - whole.bottom) / 2)];
          })()
        JS
        related.click(x: to_logo[0], y: to_logo[1])
        assert_current_path destination
        assert_selector ".writeup-title"
        visit posts[1][:link]

        find(".previous-writeup-btn").send_keys(:enter)
        assert_current_path posts[2][:link]
        assert_no_horizontal_overflow(width)
      end
    end
  end

  private

  def assert_no_horizontal_overflow(width)
    assert_operator page.evaluate_script("document.documentElement.scrollWidth"), :<=, width + 1
  end
end
