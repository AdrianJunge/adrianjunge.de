require "test_helper"

class MathTypesetterTest < ActiveSupport::TestCase
  test "every equation in the published articles is typeset and none is left over" do
    equations = MathTypesetter.catalogue_equations.map(&:last)

    assert_operator equations.length, :>, 50
    assert_empty MathTypesetter.missing_equations.map { |path, equation| "#{File.basename(path)}: #{equation.source}" }
    assert_equal equations.map(&:key).uniq.sort, MathTypesetter.manifest.fetch("equations").keys.sort,
                 "config/math.json is stale; run bin/rails math:render"
  end

  test "inline equations become SVG beside their unchanged prose and share one glyph sheet" do
    html = MathTypesetter.typeset("<p>Before $K=1$ and $P-1$. The matching sentence.</p>")
    fragment = Nokogiri::HTML.fragment(html)

    equations = fragment.css("p > mjx-container")
    assert_equal 2, equations.length
    assert_equal "Before ", fragment.at_css("p").children.first.text
    assert_equal ". The matching sentence.", equations.last.next_sibling.text
    assert_equal %w[K = 1], equations.first.css("mjx-assistive-mml math > *").map(&:text)
    assert_not_includes html, "data-latex"
    assert_includes html, "viewBox=", "SVG attribute case must survive"

    sheet = fragment.css("svg.math-glyphs")
    assert_equal 1, sheet.length
    assert_equal "true", sheet.first["aria-hidden"]
    defined = sheet.first.css("path").map { |path| path["id"] }
    used = html.scan(MathTypesetter::GLYPH_REFERENCE).flatten.uniq
    assert_equal used.sort, defined.sort, "the page must carry exactly the glyphs it draws"
  end

  test "a wide displayed equation carries a line-broken version for each narrower width and one description" do
    manifest = MathTypesetter.manifest
    key, narrow = manifest.fetch("narrow").find { |_key, versions| versions.length > 1 && versions.last["until"] }
    tex = MathTypesetter.catalogue_equations.map(&:last).find { |equation| equation.key == key }.source
    fragment = Nokogiri::HTML.fragment(MathTypesetter.typeset("<div>#{ERB::Util.html_escape(tex)}</div>"))

    wrapper = fragment.at_css("div > span.math-display")
    versions = wrapper.css("> mjx-container[display='true']")
    assert_equal narrow.length + 1, versions.length, "the unbroken equation follows its broken versions"
    # Each version takes over where the one before it stops, so exactly one applies at any width.
    assert_equal "0", versions.first["data-from"]
    versions.each_cons(2) { |before, after| assert_equal before["data-until"], after["data-from"] }
    assert_nil versions.last["data-until"]
    assert_equal versions.map { |version| version["data-from"].to_i }.sort, versions.map { |version| version["data-from"].to_i }
    assert_operator versions.last["data-from"].to_i, :<, MathTypesetter::BREAKPOINTS.length
    assert versions.all? { |version| version.at_css("svg") }

    assert_empty versions.css("mjx-assistive-mml"), "hidden versions must not repeat the equation to screen readers or search"
    assert_equal 1, wrapper.css("> mjx-assistive-mml math").length
  end

  test "a displayed equation that fits the narrowest screen is drawn once, and inline equations are not wrapped" do
    manifest = MathTypesetter.manifest
    equations = MathTypesetter.catalogue_equations.map(&:last)
    displayed = equations.find { |candidate| candidate.display && !manifest.fetch("narrow").key?(candidate.key) }
    inline = equations.find { |candidate| !candidate.display }
    fragment = Nokogiri::HTML.fragment(MathTypesetter.typeset("<div>#{ERB::Util.html_escape(displayed.source)}</div><p>#{ERB::Util.html_escape(inline.source)}</p>"))

    # The wrapper is what the stylesheet measures the column with.
    versions = fragment.css("div > span.math-display > mjx-container[display='true']")
    assert_equal 1, versions.length
    assert_nil versions.first["data-from"]
    assert_equal 1, versions.first.css("mjx-assistive-mml math").length
    assert_equal 1, fragment.css("p > mjx-container").length
    assert_empty fragment.css("p .math-display")
  end

  test "the stylesheet switches versions at the widths the equations were broken for" do
    assert MathTypesetter.breakpoints_current?, "config/math.json was typeset for other widths; run bin/rails math:render"
    assert_equal MathTypesetter::BREAKPOINTS, MathTypesetter::BREAKPOINTS.sort.uniq

    css = Rails.root.join("app/assets/stylesheets/articles.css").read
    rules = css.scan(/@container \(min-width: ([\d.]+)em\) \{\s*\.math-display > mjx-container\[data-from="(\d+)"\] \{\s*display: block;\s*\}\s*\.math-display > mjx-container\[data-until="(\d+)"\] \{\s*display: none;\s*\}\s*\}/)
    expected = MathTypesetter::BREAKPOINTS.each_with_index.drop(1).map { |width, index| [ width.to_s.delete_suffix(".0"), index.to_s, index.to_s ] }
    assert_equal expected, rules
    assert_includes css, "@container (width < #{MathTypesetter::BREAKPOINTS.first}em)", "below the narrowest version the equation is drawn smaller"
    # No version is drawn in SVG units that depend on the reader's font.
    assert_no_match(/(?:width|height|min-width|vertical-align)[=:]\s*"?-?[\d.]+ex/, MathTypesetter.manifest.fetch("equations").values.join)
  end

  test "displayed and inline delimiters are told apart" do
    equations = MathTypesetter.equations('<div>\[ a \] and $$ b $$</div><p>$c$ and \(d\)</p>')

    assert_equal [ [ "a", true ], [ "b", true ], [ "c", false ], [ "d", false ] ], equations.map { |equation| [ equation.tex, equation.display ] }
    assert_equal 4, equations.map(&:key).uniq.length
    assert_not_equal MathTypesetter::Equation.new(tex: "x", display: true, source: "").key,
                     MathTypesetter::Equation.new(tex: "x", display: false, source: "").key
  end

  test "code, escaped dollars and prices are not equations" do
    html = '<p><code>$code$</code> costs \$5 and $x + \$1$ more.</p><pre>$code sample$</pre>'

    assert_equal [ 'x + \$1' ], MathTypesetter.equations(html).map(&:tex)
    assert_equal "<p>No math here, only $5.</p>", MathTypesetter.typeset("<p>No math here, only $5.</p>")
  end

  test "an equation that has not been typeset stays readable as its source" do
    fragment = Nokogiri::HTML.fragment(MathTypesetter.typeset('<p>See $\zeta_{untypeset}$.</p><div>\[ \zeta_{display} < 1 \]</div>'))

    assert_empty fragment.css("mjx-container, svg.math-glyphs")
    assert_equal '$\zeta_{untypeset}$', fragment.at_css("p > code.math-source").text
    assert_equal '\[ \zeta_{display} < 1 \]', fragment.at_css("div > code.math-source.math-source-display").text
  end

  test "outside development the committed manifest is used as it is" do
    assert_equal false, MathTypesetter.auto_render
    assert_equal false, MathTypesetter.refresh_if_stale(render: ->(**) { flunk "equations must not be typeset here" })
  end

  test "in development equations are typeset again once, when the articles and the manifest differ" do
    renders = []
    render = lambda do |repository:|
      renders << repository
      { changed: true }
    end

    with_math_articles("An equation $\\zeta_{new}$.") do |repository, article|
      MathTypesetter.auto_render = true
      assert MathTypesetter.stale?(repository: repository)
      assert_equal true, MathTypesetter.refresh_if_stale(repository: repository, render: render)
      assert_equal [ repository ], renders

      # Nothing has changed since, so the next page does not check or typeset again.
      assert_equal false, MathTypesetter.refresh_if_stale(repository: repository, render: render)
      assert_equal 1, renders.length

      # Saving the article is what triggers the next comparison.
      File.write(article, article.read.sub("zeta_{new}", "zeta_{newer}"))
      assert_equal true, MathTypesetter.refresh_if_stale(repository: repository, render: render)
      assert_equal 2, renders.length
    end
  ensure
    MathTypesetter.auto_render = nil
  end

  test "in development a current manifest is left alone, and a failed run falls back to TeX source" do
    MathTypesetter.auto_render = true
    assert_not MathTypesetter.stale?
    assert_equal false, MathTypesetter.refresh_if_stale(render: ->(**) { flunk "nothing to typeset" })

    with_math_articles("An equation $\\zeta_{unrendered}$.") do |repository, _article|
      failing = ->(**) { raise MathTypesetter::RenderError, "node is missing" }
      assert_equal false, MathTypesetter.refresh_if_stale(repository: repository, render: failing)
      assert_includes MathTypesetter.typeset("<p>$\\zeta_{unrendered}$</p>"), "math-source"
    end
  ensure
    MathTypesetter.auto_render = nil
  end

  test "content validation reports an article whose equation is missing from the manifest" do
    Dir.mktmpdir("math-validation-") do |directory|
      root = Pathname(directory)
      FileUtils.cp_r(Rails.root.join("test/fixtures/content/."), root)
      posts = root.join("blog/posts")
      File.write(posts.join("math-post.md"), "---\ntitle: Math\ncategory: Algorithms\ndescription: Math.\npublished: \"2025-01-01\"\nhas_math: true\n---\n\nAn equation $\\zeta_{missing}$.\n")
      repository = ContentRepository.new(blog_base_path: posts, ctf_base_path: root.join("ctf/writeups"),
                                         ctf_metadata_data: JSON.parse(root.join("ctf/ctfs.json").read))

      missing = MathTypesetter.missing_equations(repository: repository)
      assert_equal [ '$\zeta_{missing}$' ], missing.map { |_path, equation| equation.source }
      assert missing.first.first.end_with?("math-post.md")
    end
  end

  private

  # The published articles plus one more that declares math.
  def with_math_articles(body)
    Dir.mktmpdir("math-refresh-") do |directory|
      root = Pathname(directory)
      FileUtils.cp_r(Rails.root.join("test/fixtures/content/."), root)
      posts = root.join("blog/posts")
      article = posts.join("math-post.md")
      File.write(article, "---\ntitle: Math\ncategory: Algorithms\ndescription: Math.\npublished: \"2025-01-01\"\nhas_math: true\n---\n\n#{body}\n")
      yield ContentRepository.new(blog_base_path: posts, ctf_base_path: root.join("ctf/writeups"),
                                  ctf_metadata_data: JSON.parse(root.join("ctf/ctfs.json").read)), article
    end
  end
end
