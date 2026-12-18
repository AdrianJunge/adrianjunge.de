require "application_system_test_case"

class DisclosuresAndAlignmentTest < ApplicationSystemTestCase
  ARROW = "(node) => { const style = getComputedStyle(node, '::after'); return { content: style.content, border: [style.borderRightWidth, style.borderBottomWidth, style.borderTopWidth].join(' '), transform: style.transform, display: style.display }; }".freeze

  test "More filters ends with the same arrow as the About sections" do
    page.current_window.resize_to(1440, 1000)
    visit "/about"
    about = page.evaluate_script("(#{ARROW})(document.querySelector('#cves .aboutme-section-title'))")
    assert_equal "2px 2px 0px", about["border"]

    visit "/timeline"
    assert_selector ".content-filter-more > summary", text: "More filters"
    closed = page.evaluate_script("(#{ARROW})(document.querySelector('.content-filter-more > summary'))")
    assert_equal about, closed, "More filters shows the About arrow after its text"
    assert_equal "none", page.evaluate_script("getComputedStyle(document.querySelector('.content-filter-more > summary')).listStyleType"), "no native triangle before the text"

    find(".content-filter-more > summary").click
    assert_selector ".content-filter-more[open]"
    # rotate(225deg): the arrow points up once its short turn has finished.
    turned = Timeout.timeout(3) do
      loop do
        opened = page.evaluate_script("(#{ARROW})(document.querySelector('.content-filter-more > summary'))")
        break opened["transform"] if opened["transform"].start_with?("matrix(-0.707")

        sleep 0.05
      end
    end
    assert_not_equal about["transform"], turned, "the arrow turns when the filters open"
  end

  test "a timeline entry that groups findings has the filled corner arrow of an About card and reads like any other entry" do
    corner = <<~JS
      (selector, cardSelector) => {
        const arrow = document.querySelector(selector);
        const card = arrow.closest(cardSelector).getBoundingClientRect();
        const box = arrow.querySelector("path").getBoundingClientRect();
        return { top: Math.round(box.top - card.top), right: Math.round(card.right - box.right), width: Math.round(box.width),
                 fill: getComputedStyle(arrow).fill, path: arrow.querySelector("path").getAttribute("d") };
      }
    JS
    [ [ 1440, 1000 ], [ 390, 844 ] ].each do |width, height|
      page.current_window.resize_to(width, height)
      visit "/about"
      find("#cves > summary").click
      about = page.evaluate_script("(#{corner})('#cves .aboutme-card .profile-card-chevron', '.aboutme-card')")

      visit "/timeline"
      assert_selector ".content-card-batch-label", text: /\d+ CVEs published together/, match: :first
      timeline = page.evaluate_script("(#{corner})('.content-card-batch-chevron', '.timeline-content')")
      assert_equal about, timeline, "#{width}px: the same arrow in the same corner"
      assert_equal "none", page.evaluate_script("getComputedStyle(document.querySelector('.content-card-batch-label'), '::after').content"), "no second arrow after the text"

      # The count line is styled as the description of any other entry.
      text = "(selector) => { const style = getComputedStyle(document.querySelector(selector)); return [style.color, style.fontSize, style.fontWeight, style.lineHeight, style.textAlign]; }"
      assert_equal page.evaluate_script("(#{text})('.timeline-content:not(:has(.content-card-batch)) .timeline-meta')"),
                   page.evaluate_script("(#{text})('.content-card-batch-label')"), "#{width}px"

      find(".content-card-batch > summary", match: :first).click
      assert_selector ".content-card-batch[open]", count: 1
      turned = Timeout.timeout(3) do
        loop do
          transform = page.evaluate_script("getComputedStyle(document.querySelector('.content-card-batch[open] .content-card-batch-chevron')).transform")
          break transform if transform.start_with?("matrix(-1")

          sleep 0.05
        end
      end
      assert_match(/\Amatrix\(-1, .*0, -1, 0, 0\)\z/, turned, "#{width}px: the arrow points up while the list is open")
    end
  end

  test "an opened About card keeps its column, so its neighbour stays beside it" do
    page.current_window.resize_to(1440, 1000)
    visit "/about"
    find("#cves > summary").click
    cards = "[...document.querySelectorAll('#cves .aboutme-card')].slice(0, 2).map(card => { const box = card.getBoundingClientRect(); return { left: Math.round(box.left), top: Math.round(box.top), width: Math.round(box.width) }; })"
    before = page.evaluate_script(cards)
    assert_equal before[0]["top"], before[1]["top"]
    assert_operator before[1]["left"], :>, before[0]["left"] + before[0]["width"] - 1

    first("#cves .aboutme-card .profile-card-toggle").click
    assert_selector "#cves .aboutme-card .profile-card-details[open]", count: 1
    assert_equal before, page.evaluate_script(cards)
  end

  test "the search explanation sits right under the field, centred across it" do
    [ [ 1440, 1000 ], [ 390, 844 ] ].each do |width, height|
      page.current_window.resize_to(width, height)
      visit "/blog"
      find("#search-taskbar-button:not([disabled])").click
      assert_selector ".site-search-hints", text: "Searches every post"
      space = page.evaluate_script(<<~JS)
        (() => {
          const dialog = document.querySelector(".site-search-dialog").getBoundingClientRect();
          const field = document.querySelector(".site-search-dialog [data-site-search-query]").getBoundingClientRect();
          const lines = [...document.querySelectorAll(".site-search-hints p")].map(paragraph => {
            const range = document.createRange();
            range.selectNodeContents(paragraph);
            return [...range.getClientRects()];
          }).flat().filter(rect => rect.width > 1);
          const top = Math.min(...lines.map(rect => rect.top));
          const bottom = Math.max(...lines.map(rect => rect.bottom));
          const left = Math.min(...lines.map(rect => rect.left));
          const right = Math.max(...lines.map(rect => rect.right));
          return { above: top - field.bottom, below: dialog.bottom - bottom,
                   offCentre: (left + right) / 2 - (field.left + field.right) / 2, inside: left >= field.left - 1 && right <= field.right + 1 };
        })()
      JS
      assert_operator space["above"], :>=, 4, "#{width}px"
      assert_operator space["above"], :<, 28, "#{width}px: the text follows the field, not the middle of the dialog"
      assert_operator space["below"], :>, space["above"] * 4, "#{width}px"
      assert_in_delta 0, space["offCentre"], 2, "#{width}px: centred under the field"
      assert_equal true, space["inside"], "#{width}px"

      # Typing makes room for the results again.
      assert_equal "none", page.evaluate_script("getComputedStyle(document.querySelector('.site-search-results')).display")
      find("dialog[open] [data-site-search-query]").fill_in(with: "cscg")
      assert_no_selector ".site-search-hints"
      assert_equal "grid", page.evaluate_script("getComputedStyle(document.querySelector('.site-search-results')).display")
      send_keys :escape
    end
  end

  test "an article's tags flow as one run and are centred like its resources on a phone" do
    post = production_content_repository.ctf_posts.find { |candidate| candidate[:link] == "/ctf/cscg/kdf-dream" }
    page.current_window.resize_to(1440, 1000)
    visit post[:link]
    rows = <<~JS
      (() => [".article-meta-tags", ".writeup-article-actions"].map(row => {
        const value = document.querySelector(`.article-meta-panel ${row} .article-meta-row-value`);
        const items = [...value.querySelectorAll(".content-tag, .ui-article-action")].map(item => item.getBoundingClientRect());
        const box = value.getBoundingClientRect();
        const lines = [...new Set(items.map(item => Math.round(item.top)))];
        const firstLine = items.filter(item => Math.round(item.top) === lines[0]);
        return { count: items.length, lines: lines.length, width: box.width,
                 offset: (firstLine[0].left - box.left) - (box.right - firstLine.at(-1).right),
                 nextWouldFit: lines.length > 1 && firstLine.at(-1).right + 7 + items[firstLine.length].width <= box.right + 0.5 };
      }))()
    JS
    desktop = page.evaluate_script(rows)
    assert_equal [ 3, 2 ], desktop.map { |row| row["count"] }
    assert_equal [ 1, 1 ], desktop.map { |row| row["lines"] }, "recognition and topic badges share one line when it fits"

    labels = <<~JS
      (() => [...document.querySelectorAll(".article-meta-panel .article-meta-row-label, .article-meta-panel .article-description-heading")].map(label => {
        const range = document.createRange();
        range.selectNodeContents(label);
        const text = range.getBoundingClientRect();
        const row = label.parentElement.getBoundingClientRect();
        const content = (label.nextElementSibling || label).getBoundingClientRect();
        return { name: label.textContent.trim(), offCentre: (text.left + text.right) / 2 - (row.left + row.right) / 2,
                 above: text.bottom <= content.top + 1, beside: text.right <= content.left + 1 };
      }))()
    JS
    wide = page.evaluate_script(labels)
    assert_equal %w[Tags Resources Description], wide.map { |label| label["name"] }
    assert wide.first(2).all? { |label| label["beside"] }, "on a wide screen a label sits beside its content"

    page.current_window.resize_to(390, 844)
    phone = page.evaluate_script(rows)
    phone.each do |row|
      assert_in_delta 0, row["offset"], 2, "each line is centred"
      assert_equal false, row["nextWouldFit"], "a line holds as many buttons as fit"
    end
    page.evaluate_script(labels).each do |label|
      assert_in_delta 0, label["offCentre"], 1.5, "#{label['name']} is centred on a phone"
      assert_equal true, label["above"], "#{label['name']} sits above what it names"
    end

    # Wide enough for both resources: they share a line instead of stacking.
    page.current_window.resize_to(450, 844)
    # Chrome may finish reflowing after the window resize command returns.
    deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + Capybara.default_max_wait_time
    resource_lines = loop do
      lines = page.evaluate_script(rows).last["lines"]
      break lines if lines == 1 || Process.clock_gettime(Process::CLOCK_MONOTONIC) >= deadline

      sleep 0.05
    end
    assert_equal 1, resource_lines
  end

  test "list cards centre their line of facts under the title, with dots between facts but never at the end of a line" do
    wrapped = 0
    [ [ 1440, 1000 ], [ 390, 844 ], [ 320, 800 ] ].each do |width, height|
      page.current_window.resize_to(width, height)
      { "/blog" => /\A\d{1,2} \w{3} \d{4} \d+ min read\z/, "/ctf/cscg" => /\A\d{1,2} \w{3} \d{4} \d+ min read/, "/ctf/gpnctf" => /min read \d+ solves? \/ \d+ points\z/,
        "/ctf" => /\A\d+ writeups? .*\d{4}\z/ }.each do |path, facts|
        visit path
        assert_selector ".blog-post-card .blog-post-date", minimum: 1
        rows = page.evaluate_script(<<~JS)
          (() => [...document.querySelectorAll(".blog-post-card")].map(card => {
            const row = card.querySelector(".blog-post-date");
            const title = card.querySelector(".blog-post-title, .ctf-name");
            const range = document.createRange();
            range.selectNodeContents(title);
            const heading = range.getBoundingClientRect();
            const parts = [...row.querySelectorAll(":scope > .content-card-fact")];
            const boxes = parts.map(part => part.getBoundingClientRect());
            const middle = box => (box.top + box.bottom) / 2;
            const lines = [];
            boxes.forEach(box => { const line = lines.find(line => Math.abs(middle(line[0]) - middle(box)) < 5); line ? line.push(box) : lines.push([box]); });
            const dots = [...row.querySelectorAll(":scope > .content-card-meta-separator")].map((dot, index) => ({
              between: Math.abs(middle(boxes[index]) - middle(boxes[index + 1])) < 5, width: dot.getBoundingClientRect().width,
              painted: getComputedStyle(dot).backgroundImage.includes("radial-gradient") }));
            return { text: row.textContent.replace(/\\s+/g, " ").trim(), facts: parts.length, lines: lines.length, dots,
                     offCentre: Math.max(...lines.map(line => Math.abs((line[0].left + line.at(-1).right) / 2 - (heading.left + heading.right) / 2))) };
          }))()
        JS
        rows.each do |row|
          context = "#{path} at #{width}px: #{row['text']}"
          assert_match facts, row["text"], context
          assert_operator row["offCentre"], :<, 2, "#{context} is centred under the title"
          assert_equal row["facts"] - 1, row["dots"].length, context
          row["dots"].each do |dot|
            assert dot["painted"], context
            if dot["between"]
              assert_operator dot["width"], :>, 8, "#{context}: a dot between two facts on one line"
            else
              assert_equal 0, dot["width"], "#{context}: no dot where the line ends"
            end
          end
          wrapped += 1 if row["lines"] > 1
        end
      end
    end
    assert_operator wrapped, :>, 0, "some rows wrap on the narrow screens, so line ends are covered"

    visit "/ctf"
    editions = all(".ctf-event-editions").map(&:text)
    ranges = editions.select { |edition| edition.match?(/\d{4}.+\d{4}/) }
    assert_not_empty ranges
    assert ranges.all? { |range| range.match?(/\A\d{4} – \d{4}\z/) }, ranges.inspect
  end

  test "the whole timeline entry opens its grouped findings, and what is inside keeps its own action" do
    page.current_window.resize_to(1440, 1000)
    visit "/timeline"
    card = find(".timeline-content", text: /\d+ CVEs published together/, match: :first)
    open = -> { page.evaluate_script("arguments[0].querySelector('.content-card-batch').open", card) }
    click_at = lambda do |selector|
      page.execute_script("arguments[0].scrollIntoView({ block: 'center' })", card)
      box = page.evaluate_script("(() => { const box = arguments[0].querySelector('#{selector}').getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2]; })()", card)
      page.execute_script("document.elementFromPoint(#{box[0]}, #{box[1]}).click()")
    end

    assert_equal false, open.call
    assert_no_selector ".content-card-batch-link"
    assert_equal "pointer", page.evaluate_script("getComputedStyle(arguments[0]).cursor", card)
    # The logo and the title are not controls themselves: the entry is.
    click_at.call(".content-card-image")
    assert_equal true, open.call
    click_at.call(".timeline-title")
    assert_equal false, open.call
    click_at.call(".content-card-batch-label")
    assert_equal true, open.call

    # Hovering highlights the entry as one box; the count line gets no box of its own.
    card.find(".content-card-batch-label").hover
    assert_equal "rgba(0, 0, 0, 0)", page.evaluate_script("getComputedStyle(arguments[0].querySelector('.content-card-batch > summary')).backgroundColor", card)

    # A tag still filters and a finding still opens its own page.
    click_at.call("button.content-tag-filter")
    assert_selector "button.content-tag-filter[aria-pressed='true']", minimum: 1
    assert_equal true, open.call
    click_at.call("button.content-tag-filter")
    link = card.first(".content-card-batch-link")
    destination = link[:href]
    click_at.call(".content-card-batch-link")
    assert_equal destination, current_url

    # With the keyboard the count line is the control, and the entry shows the focus.
    visit "/timeline"
    page.execute_script("document.querySelector('.content-card-batch > summary').focus()")
    send_keys :enter
    assert_selector ".content-card-batch[open]", count: 1
    send_keys :tab, [ :shift, :tab ]
    assert_equal "solid", page.evaluate_script("getComputedStyle(document.querySelector('.content-card-batch[open]').closest('.timeline-content')).outlineStyle")
  end
end
