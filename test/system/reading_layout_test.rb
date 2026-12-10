require "application_system_test_case"
require_relative "../support/site_page_helpers"

class ReadingLayoutTest < ApplicationSystemTestCase
  include SitePageHelpers

  test "article prose, code, tables, figures and the details panel share one column width" do
    [ first_blog_post[:link], first_ctf_post[:link] ].each do |path|
      [ 1440, 1280, 390, 320 ].each do |width|
        page.current_window.resize_to(width, 1200)
        visit path
        assert_selector ".writeup-container > .markdown-content"
        # A neutral layout fixture covers every supported prose/media element
        # without depending on which editorial article currently contains them.
        page.execute_script(<<~JS)
          const body = document.querySelector('.writeup-container > .markdown-content');
          body.insertAdjacentHTML('beforeend', '<h2 data-reading-probe>Readable heading</h2><p data-reading-probe>Readable paragraph.</p><ul data-reading-probe><li>Readable list.</li></ul><ol data-reading-probe><li>Readable sequence.</li></ol><blockquote data-reading-probe><p>Readable quotation.</p></blockquote><div class="code-block" data-wide-probe><pre class="highlight"><code>ls</code></pre></div><figure class="markdown-figure" data-wide-probe><img alt="Small landscape image" width="200" height="100" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22200%22 height=%22100%22/%3E"></figure><figure class="markdown-figure markdown-figure-portrait" data-portrait-probe><img alt="Portrait image" width="100" height="200" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22100%22 height=%22200%22/%3E"></figure>');
        JS
        assert_reading_measure(width)
        if width > 1400
          find("#toc-toggle").click
          assert_selector ".writeup-wrapper.toc-collapsed"
          assert_reading_measure(width)
        elsif width == 1280
          find(".article-toc-compact > summary").click
          assert_selector ".article-toc-compact[open]"
          assert_reading_measure(width)
        end
      end
    end
  end

  private

  def assert_reading_measure(width)
    metrics = page.evaluate_script(<<~JS)
      (() => {
        const body = document.querySelector('.writeup-container > .markdown-content');
        const box = node => ({ width: node.getBoundingClientRect().width, left: node.getBoundingClientRect().left });
        const descriptions = [...document.querySelectorAll('.article-description')].map(section => {
          const style = getComputedStyle(section);
          return { width: section.querySelector('p').getBoundingClientRect().width, available: section.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) };
        });
        return {
          column: box(body),
          panel: box(document.querySelector('.article-meta-panel')),
          items: [...body.querySelectorAll(':scope > [data-reading-probe], :scope > [data-wide-probe], :scope > [data-wide-probe] img')].map(box),
          portrait: box(body.querySelector('[data-portrait-probe] img')),
          descriptions,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
        };
      })()
    JS
    column = metrics["column"]
    assert_in_delta column["width"], metrics["panel"]["width"], 1, "text shares the width of the details panel at #{width}px"
    assert_equal 8, metrics["items"].length
    metrics["items"].each do |item|
      assert_in_delta column["width"], item["width"], 1, "every block fills the column at #{width}px"
      assert_in_delta column["left"], item["left"], 1
    end
    # A portrait image keeps its own size instead of growing taller than the screen.
    assert_in_delta 100, metrics["portrait"]["width"], 1
    assert_in_delta column["left"] + (column["width"] / 2), metrics["portrait"]["left"] + 50, 1
    metrics["descriptions"].each { |description| assert_in_delta description["available"], description["width"], 1 }
    assert_operator metrics["overflow"], :<=, 1
  end
end
