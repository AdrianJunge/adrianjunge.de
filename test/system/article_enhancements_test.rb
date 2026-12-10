require "application_system_test_case"

class ArticleEnhancementsTest < ApplicationSystemTestCase
  test "contents marker reaches a clicked section only after smooth scrolling there" do
    page.driver.browser.execute_cdp("Emulation.setEmulatedMedia", features: [ { name: "prefers-reduced-motion", value: "no-preference" } ])
    [ 1440, 390 ].each do |width|
      page.current_window.resize_to(width, 1000)
      visit "/blog/java-strings"
      assert_selector "#toc[data-toc-enhanced]"
      find(".article-toc-compact > summary").click if width == 390
      link = all(".toc-anchor")[4]
      fragment = URI.parse(link["href"]).fragment
      page.execute_script(<<~JS)
        document.addEventListener('click', event => {
          const link = event.target.closest('.toc-anchor');
          if (!link) return;
          window.tocClickState = {
            marked: link.classList.contains('active-anchor'),
            current: link.hasAttribute('aria-current')
          };
        }, { once: true });
      JS
      link.click
      assert_equal({ "marked" => false, "current" => false }, page.evaluate_script("window.tocClickState"))
      assert_selector ".toc-anchor.active-anchor[aria-current='location'][href='##{fragment}']", visible: :all
      assert_selector ".toc-anchor[aria-current]", count: 1, visible: :all
      position = page.evaluate_script(<<~JS)
        (() => {
          const heading = document.getElementById(#{fragment.to_json}).closest('h1,h2,h3,h4,h5,h6');
          const boundary = #{width} <= 1400 ? document.getElementById('toc') : document.getElementById('top-taskbar');
          return { top: heading.getBoundingClientRect().top, boundary: boundary.getBoundingClientRect().bottom };
        })()
      JS
      assert_in_delta position["boundary"] + 16, position["top"], 2
    end
  ensure
    page.driver.browser.execute_cdp("Emulation.setEmulatedMedia", features: [])
  end

  test "a scroll request that makes no progress does not mark its destination current" do
    page.current_window.resize_to(1440, 1000)
    visit "/blog/java-strings"
    assert_selector "#toc[data-toc-enhanced]"
    original = find(".toc-anchor[aria-current='location']")["href"]
    link = all(".toc-anchor")[4]
    fragment = URI.parse(link["href"]).fragment
    page.execute_script(<<~JS)
      window.originalTocScroll = window.scrollTo;
      window.scrollTo = () => {};
    JS
    link.click
    marked = page.evaluate_async_script(<<~JS)
      const done = arguments[0];
      requestAnimationFrame(() => requestAnimationFrame(() => {
        done(document.querySelector('.toc-anchor[aria-current="location"]').getAttribute('href'));
      }));
    JS
    assert_equal "##{URI.parse(original).fragment}", marked
    assert_no_selector ".toc-anchor.active-anchor[href='##{fragment}']", visible: :all
    assert_equal fragment, page.evaluate_script("document.activeElement.querySelector('a[id]')?.id")
    page.execute_script("window.scrollTo = window.originalTocScroll")
    link.click
    assert_selector ".toc-anchor.active-anchor[aria-current='location'][href='##{fragment}']", visible: :all
  ensure
    page.execute_script("if (window.originalTocScroll) window.scrollTo = window.originalTocScroll")
  end

  test "active contents location follows navigation and scrolling at desktop and mobile widths" do
    page.driver.browser.execute_cdp("Emulation.setEmulatedMedia", features: [ { name: "prefers-reduced-motion", value: "reduce" } ])
    [ 1440, 390 ].each do |width|
      page.current_window.resize_to(width, 1000)
      visit "/blog/java-strings"
      assert_selector ".toc-anchor.active-anchor[aria-current='location']", count: 1, visible: :all
      find(".article-toc-compact > summary").click if width == 390
      link = all(".toc-anchor")[1]
      href = link["href"]
      link.click
      assert_selector ".toc-anchor.active-anchor[aria-current='location'][href='##{URI.parse(href).fragment}']", visible: :all
      assert_selector ".toc-anchor[aria-current]", count: 1, visible: :all
      page.execute_script("window.scrollTo({ top: 0, behavior: 'instant' })")
      assert_selector ".toc-item:first-child > .toc-anchor[aria-current='location']", visible: :all
    end
  ensure
    page.driver.browser.execute_cdp("Emulation.setEmulatedMedia", features: [])
  end

  test "desktop article parent links name their fixed destination and hide on small screens" do
    post = production_content_repository.ctf_posts.first
    event = production_content_repository.ctf_event(post[:directory])
    [ [ "/blog/java-strings", "/blog", "All blog posts" ], [ post[:link], "/ctf/#{post[:directory]}", "#{event[:name]} writeups" ] ].each do |path, destination, label|
      page.current_window.resize_to(1440, 1000)
      visit path
      assert_selector ".article-back-desktop[href='#{destination}'][aria-label='#{label}'][title='#{label}']"
      page.current_window.resize_to(390, 1000)
      assert_no_selector ".article-back-link", visible: :all
      assert_no_selector ".article-back-desktop"
    end
  end

  test "equations are part of the page: no script, font or third-party request is needed to read them" do
    page.driver.browser.execute_cdp("Network.enable")
    page.driver.browser.execute_cdp("Network.setBlockedURLs", urls: [ "*cdn.jsdelivr.net*", "*mathjax*" ])
    [ "/blog/climbing-stairs", "/ctf/cscg/kdf-dream" ].each do |path|
      visit path
      assert_selector ".writeup-container > .markdown-content mjx-container[jax='SVG'] > svg", minimum: 5
      assert_no_selector ".math-source, [data-math-notice]", visible: :all
      assert_no_selector ".code-block mjx-container", visible: :all
      assert_selector ".toc-anchor[aria-current='location']", count: 1, visible: :all
      metrics = page.evaluate_script(<<~JS)
        (() => {
          // A wide equation carries several line-broken versions; one is drawn.
          const equations = [...document.querySelectorAll('.markdown-content mjx-container')].filter(equation => equation.checkVisibility());
          const origins = performance.getEntriesByType('resource').map(entry => new URL(entry.name).origin);
          return {
            drawn: equations.every(equation => { const box = equation.querySelector('svg').getBoundingClientRect(); return box.width > 2 && box.height > 2; }),
            glyphs: equations.every(equation => [...equation.querySelectorAll('use')].every(use => document.getElementById(use.getAttribute('href').slice(1)))),
            spoken: equations.every(equation => (equation.closest('.math-display') || equation).querySelectorAll('mjx-assistive-mml math').length === 1),
            inline: [...document.querySelectorAll('.markdown-content p mjx-container')].every(equation => getComputedStyle(equation.querySelector('svg')).display === 'inline'),
            foreign: [...new Set(origins)].filter(origin => origin !== location.origin)
          };
        })()
      JS
      assert_equal({ "drawn" => true, "glyphs" => true, "spoken" => true, "inline" => true, "foreign" => [] }, metrics, path)
    end
  ensure
    page.driver.browser.execute_cdp("Network.setBlockedURLs", urls: [])
  end

  test "a screenshot opens at full resolution in place and closes with Escape or a click beside it" do
    post = production_content_repository.ctf_posts.find { |candidate| candidate[:body].match?(/!\[[^\]]*\]\(ctf\/writeups/) && ContentImageHelper.manifest.any? { |key, value| value["full"] && candidate[:body].include?(key) } }
    visit post[:link]
    link = find("a.markdown-figure-link", match: :first)
    thumbnail = link.find("img")
    assert thumbnail[:srcset].present?, "the article shows a size chosen for the screen"
    assert_not_equal URI.parse(thumbnail[:currentSrc]).path, URI.parse(link[:href]).path
    page.execute_script("arguments[0].scrollIntoView({ block: 'center' })", link)
    link.click
    assert_selector "dialog.image-lightbox[open] img[src='#{link[:href]}'][alt='#{thumbnail[:alt]}']"
    assert_selector "dialog.image-lightbox[open] .image-lightbox-caption", text: thumbnail[:alt]
    assert_equal post[:link], page.current_path, "the reader stays on the article"
    send_keys(:escape)
    assert_no_selector "dialog.image-lightbox[open]"

    link.click
    assert_selector "dialog.image-lightbox[open]"
    find("dialog.image-lightbox .image-lightbox-caption").click
    assert_no_selector "dialog.image-lightbox[open]"
    link.click
    find("dialog.image-lightbox .image-lightbox-close").click
    assert_no_selector "dialog.image-lightbox[open]"
  end
end
