require "application_system_test_case"

class RefactoringTest < ApplicationSystemTestCase
  test "printed articles retain visible titles and unclipped code without interactive chrome" do
    visit "/blog/java-strings"
    page.driver.browser.execute_cdp("Emulation.setEmulatedMedia", media: "print")
    styles = page.evaluate_script(<<~JS)
      (() => {
        const pre = document.querySelector('.code-block pre');
        const line = pre.querySelector('.code-line');
        return {
          titleColor: getComputedStyle(document.querySelector('h1')).color,
          overflow: getComputedStyle(pre).overflow,
          whiteSpace: getComputedStyle(pre).whiteSpace,
          lineDisplay: getComputedStyle(line).display,
          lineNumbers: getComputedStyle(line, '::before').display,
          lineWhiteSpace: getComputedStyle(line.querySelector('.code-line-content')).whiteSpace,
          width: pre.getBoundingClientRect().width,
          articleWidth: document.querySelector('.writeup-container').getBoundingClientRect().width
        };
      })()
    JS
    assert_equal "rgb(0, 0, 0)", styles["titleColor"]
    assert_equal "visible", styles["overflow"]
    assert_equal "pre-wrap", styles["whiteSpace"]
    assert_equal "pre-wrap", styles["lineWhiteSpace"]
    assert_equal "block", styles["lineDisplay"]
    assert_equal "none", styles["lineNumbers"]
    assert_operator styles["width"], :>=, styles["articleWidth"] * 0.95
    assert_no_selector ".top-taskbar"
    assert_no_selector ".copy-btn"
    assert_no_selector ".article-progress"
  ensure
    page.driver.browser.execute_cdp("Emulation.setEmulatedMedia", media: "screen")
  end

  test "timeline search does not index article body text" do
    article = production_content_repository.blog_posts.find { |post| post[:link] == "/blog/java-strings" }
    assert_includes article[:body], "GuardedString"
    visit "/timeline"
    assert_selector ".timeline-item", minimum: 1
    find("[data-filter-search='timeline']").fill_in(with: "GuardedString")
    assert_selector "[data-filter-empty='timeline']"
    assert_no_selector ".timeline-item:not([hidden])"
  end

  test "default mobile filters reveal results promptly and original tags toggle without duplicate reset chips" do
    page.current_window.resize_to(390, 900)
    visit "/timeline"
    assert_selector ".content-filter-panel:not([hidden])"
    assert_no_selector ".content-filter-more[open]"
    top = page.evaluate_script("document.querySelector('.timeline-item').getBoundingClientRect().top + window.scrollY")
    assert_operator top, :<, 1100, "the first result should remain close to the compact controls"
    find(".content-filter-more > summary").click
    chip = find(".content-filter-more .filter-chip", match: :first)
    chip.click
    assert_equal "true", chip["aria-pressed"]
    assert_no_selector "[data-filter-selected]", visible: :all
    find(".content-filter-more > summary").click
    selected_url = page.current_url
    find(".content-filter-more > summary").click
    chip.click
    assert_equal "false", chip["aria-pressed"]
    page.go_back
    assert_equal selected_url, page.current_url
    assert_equal "true", chip["aria-pressed"]
  end

  test "unknown and legacy query filters remain understandable and removable" do
    visit "/timeline?tag=does-not-exist&year=1900"
    assert_selector "[data-filter-empty='timeline']"
    assert_no_selector "[data-filter-selected]", visible: :all
    assert_equal "", find("[data-filter-year]").value
    find("[data-filter-reset='timeline']").click
    assert_selector ".timeline-item", minimum: 1
    visit "/timeline?tag=Medium"
    assert_selector ".content-filter-panel [data-filter-tag='difficulty:medium'][aria-pressed='true']", text: "Medium", visible: :all
    assert_includes page.current_url, "difficulty%3Amedium"
    assert_selector ".timeline-item[data-filter-tags*='difficulty:medium']", minimum: 1
    visit "/timeline?tag=severity%3Amedium"
    assert_selector ".content-filter-panel [data-filter-tag='severity:medium'][aria-pressed='true']", text: "Medium", visible: :all
    assert_selector ".timeline-item[data-filter-tags*='severity:medium']", minimum: 1
  end

  test "mixed Medium difficulty and severity fixtures combine independently with year and search" do
    visit "/timeline"
    assert_selector ".content-filter-panel[data-initialized='true']"
    find(".content-filter-more > summary").click
    difficulty = ".content-filter-panel [data-filter-tag='difficulty:medium']"
    severity = ".content-filter-panel [data-filter-tag='severity:medium']"
    assert_selector difficulty, text: /^Medium$/
    assert_selector severity, text: /^Medium$/
    years = all("[data-filter-year] option").map(&:value).reject(&:empty?).first(2)
    assert_equal 2, years.length

    # Replace only this browser page's card metadata with a small controlled fixture.
    # The real initialized controls and record-refresh/filtering code stay in use.
    page.execute_script(<<~JS, years)
      const [currentYear, otherYear] = arguments[0];
      const cards = [...document.querySelectorAll('[data-filter-card="timeline"]')];
      cards.forEach(card => {
        card.dataset.filterText = '';
        card.dataset.filterTags = '';
        card.dataset.filterYears = '';
      });
      const fixtures = [
        ['difficulty-only', 'quasar', 'difficulty:medium', currentYear],
        ['severity-only', 'quasar', 'severity:medium', currentYear],
        ['both-current', 'quasar', 'difficulty:medium|severity:medium', currentYear],
        ['both-other-year', 'quasar', 'difficulty:medium|severity:medium', otherYear],
        ['both-other-query', 'nebula', 'difficulty:medium|severity:medium', currentYear]
      ];
      fixtures.forEach(([id, query, tags, year], index) => {
        Object.assign(cards[index].dataset, {
          contractFixture: id, filterText: query, filterTags: tags, filterYears: year
        });
      });
    JS
    visible_ids = -> { all(".timeline-item[data-contract-fixture]").map { |card| card["data-contract-fixture"] }.sort }
    find("[data-filter-search='timeline']").fill_in(with: "quasar")
    find("[data-filter-year]").select(years.first)
    assert_selector ".timeline-item:not([hidden])", count: 3
    find(difficulty).click
    assert_selector ".timeline-item:not([hidden])", count: 2
    assert_equal %w[both-current difficulty-only], visible_ids.call
    find(severity).click
    assert_selector ".timeline-item:not([hidden])", count: 1
    assert_equal %w[both-current], visible_ids.call
    assert_selector ".content-filter-panel [data-filter-tag][aria-pressed='true']", count: 2, text: /Medium/
    assert_no_selector "[data-filter-selected]", visible: :all
    params = Rack::Utils.parse_query(URI.parse(page.current_url).query)
    assert_equal %w[difficulty:medium severity:medium], Array(params["tag"]).sort
    assert_equal years.first, params["year"]
    assert_equal "quasar", params["q"]
    find(difficulty).click
    assert_selector ".timeline-item:not([hidden])", count: 2
    assert_equal %w[both-current severity-only], visible_ids.call
    find("[data-filter-year]").select(years.last)
    assert_selector ".timeline-item:not([hidden])", count: 1
    assert_equal %w[both-other-year], visible_ids.call
    find("[data-filter-search='timeline']").fill_in(with: "nebula")
    assert_selector "[data-filter-empty='timeline']"
    find("[data-filter-year]").select(years.first)
    assert_selector ".timeline-item:not([hidden])", count: 1
    assert_equal %w[both-other-query], visible_ids.call
  end

  test "retired terminal preferences leave ordinary navigation and filters usable" do
    page.current_window.resize_to(1440, 900)
    visit "/blog"
    page.execute_script("localStorage.setItem('terminal-open', 'true')")
    visit "/blog"
    assert_selector ".content-filter-panel:not([hidden])"
    assert_no_selector "#terminal-container, #terminal-taskbar-button, .xterm", visible: :all
    requests = page.evaluate_script("performance.getEntriesByType('resource').map(entry => entry.name)")
    assert_empty requests.grep(/xterm|terminal[-_]/)
    assert_equal false, page.evaluate_script("document.body.classList.contains('terminal-scroll-locked')")
    find("[data-filter-search='blogs']").fill_in(with: "no-matching-published-post")
    assert_selector "[data-filter-empty='blogs']"
    find(".taskbar-link[href='/about']").click
    assert_selector "main.aboutme-page"
  ensure
    page.execute_script("localStorage.removeItem('terminal-open')")
  end

  test "wide equations break into lines on a narrow screen instead of scrolling" do
    shown = "[...document.querySelectorAll('.math-display > mjx-container')].filter(version => version.checkVisibility())"
    [ "/ctf/cscg/kdf-dream", "/blog/climbing-stairs" ].each do |path|
      page.current_window.resize_to(1440, 1000)
      visit path
      wrappers = all(".markdown-content .math-display", minimum: 1).length
      # Wide enough for every equation: each shows its unbroken version.
      assert_equal wrappers, page.evaluate_script("#{shown}.filter(version => !version.hasAttribute('data-until')).length")
      heights = page.evaluate_script("#{shown}.map(version => version.getBoundingClientRect().height)")

      [ 390, 320 ].each do |width|
        page.current_window.resize_to(width, 900)
        assert_equal wrappers, page.evaluate_script("#{shown}.length"), "exactly one version of each equation is shown at #{width}px"
        narrow = page.evaluate_script("#{shown}.map(version => version.getBoundingClientRect().height)")
        assert_operator narrow.zip(heights).count { |now, before| now > before + 4 }, :>=, 3, "wide equations gain lines at #{width}px"
        scrolling = page.evaluate_script("[...document.querySelectorAll('mjx-container[display=\"true\"]')].filter(equation => equation.checkVisibility() && equation.scrollWidth > equation.clientWidth + 1).length")
        assert_equal 0, scrolling, "no equation needs a scrollbar on #{path} at #{width}px"
        assert_operator page.evaluate_script("document.documentElement.scrollWidth - document.documentElement.clientWidth"), :<=, 1
      end
      # Screen readers get one MathML copy per equation, whichever version is drawn.
      assert_equal wrappers, page.evaluate_script("[...document.querySelectorAll('.math-display')].filter(wrapper => wrapper.querySelectorAll('mjx-assistive-mml').length === 1).length")
    end
  end

  test "clipboard feedback preserves rendered code exactly and handles denial" do
    repository = fixture_content_repository
    post = repository.blog_posts.first
    expected = "\t  example <>&\n\n" + "long-line-" * 160 + "\n  last line\t\n"
    post[:body] = "# Clipboard fixture\n\n```text\ncopy fixture\n```\n"

    with_stubbed_content_repository(repository) do
      visit post[:link]
      # Markdown normalizes tabs before rendering. Exercise the clipboard's
      # actual boundary directly: the code element's exact current text.
      page.execute_script("document.querySelector('.code-block code').textContent = arguments[0]", expected)
      assert_equal expected, page.evaluate_script("document.querySelector('.code-block code').textContent")
      button = find(".copy-btn")
      assert_equal "", button.text
      assert_equal "Copy code", button["aria-label"]
      assert_selector ".copy-btn .copy-icon:not([hidden])"
      assert_no_selector ".copy-btn .copy-check-icon"
      page.execute_script("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: text => { window.copiedCode = text; return Promise.resolve(); } } })")
      button.click
      assert_selector ".copy-btn[data-copy-state='success'] .copy-check-icon:not([hidden])"
      assert_no_selector ".copy-btn .copy-icon"
      assert_equal "", button.text
      assert_selector ".copy-status[role='status']", text: "Code copied to clipboard.", visible: :all
      assert_equal expected, page.evaluate_script("window.copiedCode")
      assert_no_selector ".copy-btn[data-code]", visible: :all

      assert_selector ".copy-btn[data-copy-state='idle'] .copy-icon:not([hidden])", wait: 4
      assert_no_selector ".copy-btn .copy-check-icon"
      assert_equal "", button.text
      assert_equal "Copy code", button["aria-label"]

      page.execute_script("navigator.clipboard.writeText = () => new Promise(resolve => { window.finishOldCopy = resolve; })")
      button.click
      page.execute_script("navigator.clipboard.writeText = () => Promise.reject(new Error('denied'))")
      button.click
      assert_selector ".copy-btn[data-copy-state='error'] .copy-icon:not([hidden])"
      assert_selector ".copy-status", text: /Select the code/, visible: :all
      page.execute_script("window.finishOldCopy()")
      assert_selector ".copy-btn[data-copy-state='error'] .copy-icon:not([hidden])"
      assert_no_selector ".copy-btn .copy-check-icon"
      assert_equal "", button.text
      assert_equal expected, page.evaluate_script("document.querySelector('.code-block code').textContent")
    end
  end

  test "unflagged articles avoid MathJax and motion preference keeps meaningful text" do
    visit "/blog/java-strings"
    assert_no_selector "script[src*='mathjax']", visible: :all
    page.driver.browser.execute_cdp("Emulation.setEmulatedMedia", features: [ { name: "prefers-reduced-motion", value: "reduce" } ])
    visit "/"
    assert_selector "#typing", text: SiteProfile.landing_tagline
    requests = page.evaluate_script("performance.getEntriesByType('resource').map(entry => entry.name)")
    assert_empty requests.grep(/typed\.module/)
    assert_equal "none", page.evaluate_script("getComputedStyle(document.querySelector('.landing-profile-image')).animationName")
  ensure
    page.driver.browser.execute_cdp("Emulation.setEmulatedMedia", features: [])
  end

  test "skip navigation targets a single main region and shared chrome" do
    visit "/blog"
    assert_selector "main#main-content", count: 1
    assert_selector "#top-taskbar", count: 1
    assert_no_selector "#terminal-container", visible: :all
    page.execute_script("document.querySelector('.skip-link').focus()")
    find(".skip-link").send_keys(:enter)
    assert_equal "main-content", page.evaluate_script("document.activeElement.id")
  end
end
