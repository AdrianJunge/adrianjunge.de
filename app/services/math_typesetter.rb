require "digest"
require "json"
require "open3"

# Equations are typeset when an article is written, not in the reader's
# browser. MathJax runs once and each equation is stored as SVG in
# config/math.json; pages then need no script, font or third-party request to
# show math, and it is there before JavaScript runs.
#
# In development this happens by itself: showing an article with equations
# typesets them again whenever the articles and the stored set differ.
# `bin/rails math:render` does the same by hand.
#
# A displayed equation that is wider than a narrow screen is stored in
# several versions, each broken into lines for one of BREAKPOINTS. The page
# carries them all and the stylesheet shows the widest one that fits.
class MathTypesetter
  MANIFEST = Rails.root.join("config/math.json")
  RENDERER = Rails.root.join("scripts/math/render.mjs")
  REFRESH_LOCK = Mutex.new
  RenderError = Class.new(StandardError)
  # Widths in em. articles.css repeats every value but the first as a
  # container query; a test keeps the two in step.
  BREAKPOINTS = [ 15.5, 18, 20, 28, 46 ].freeze
  # \[ … \] and $$ … $$ are displayed equations; $ … $ and \( … \) are inline.
  PATTERN = /\\\[(?<display>.+?)\\\]|\$\$(?<display>.+?)\$\$|(?<![\\$])\$(?!\$)(?<inline>(?:\\.|[^$\\])+)\$(?!\$)|\\\((?<inline>.+?)\\\)/m
  TEXT_NODES = ".//text()[not(ancestor::code or ancestor::pre or ancestor::script or ancestor::style or ancestor::textarea)]".freeze
  GLYPH_REFERENCE = / href="#(MJX-[^"]+)"/
  ASSISTIVE_MML = %r{<mjx-assistive-mml\b.*</mjx-assistive-mml>}m

  Equation = Data.define(:tex, :display, :source) do
    def key
      Digest::SHA256.hexdigest("#{display ? 'display' : 'inline'}\n#{tex}")[0, 32]
    end

    def to_h
      { key: key, tex: tex, display: display }
    end
  end

  class << self
    # Replaces every equation in rendered article HTML with its typeset form.
    # An equation missing from the manifest stays readable as TeX source, and
    # `content:validate` reports it.
    def typeset(html)
      fragment = Nokogiri::HTML.fragment(html)
      slots = []
      each_equation(fragment) do |node, matches|
        text = node.text
        offset = 0
        matches.each do |match, equation|
          node.add_previous_sibling(Nokogiri::XML::Text.new(text[offset...match.begin(0)], node.document))
          slot = Nokogiri::XML::Node.new("math-slot", node.document)
          slot["index"] = slots.length.to_s
          node.add_previous_sibling(slot)
          slots << equation
          offset = match.end(0)
        end
        node.add_previous_sibling(Nokogiri::XML::Text.new(text[offset..], node.document))
        node.remove
      end
      return html if slots.empty?

      # The typeset SVG is spliced in as text: an HTML parser would lowercase
      # attributes such as viewBox.
      markup = slots.map { |equation| equation_markup(equation) }
      body = fragment.to_html.gsub(%r{<math-slot index="(\d+)"></math-slot>}) { markup[Regexp.last_match(1).to_i] }
      "#{glyph_sheet(markup)}#{body}"
    end

    def equations(html)
      found = []
      each_equation(Nokogiri::HTML.fragment(html)) { |_node, matches| found.concat(matches.map(&:last)) }
      found
    end

    # Every equation of every published article that declares has_math.
    def catalogue_equations(repository: ContentRepository.new)
      renderer = Object.new.extend(MarkdownHelper)
      (repository.blog_posts + repository.ctf_posts).select { |post| post.dig(:metadata, "has_math") }.flat_map do |post|
        equations(renderer.render_markdown(post[:body], parsed: true)).map { |equation| [ post[:source_path].to_s, equation ] }
      end
    end

    def missing_equations(repository: ContentRepository.new)
      catalogue_equations(repository: repository).reject { |_path, equation| manifest.dig("equations", equation.key) }
    end

    # False when the stored versions were broken for other widths than the
    # stylesheet now switches at.
    def breakpoints_current?
      manifest.empty? || manifest["breakpoints"] == BREAKPOINTS
    end

    # True when an equation was added, changed or removed since the manifest
    # was written.
    def stale?(repository: ContentRepository.new)
      keys = catalogue_equations(repository: repository).map { |_path, equation| equation.key }.uniq.sort
      keys != manifest.fetch("equations", {}).keys.sort || !breakpoints_current?
    end

    # Typesets every equation of the published articles and rewrites the
    # manifest. Needs Node and the packages from `npm ci`.
    def render!(repository: ContentRepository.new)
      equations = catalogue_equations(repository: repository).map(&:last).uniq(&:key)
      input = JSON.generate(breakpoints: BREAKPOINTS, equations: equations.map(&:to_h))
      output, status = Open3.capture2("node", RENDERER.to_s, stdin_data: input, chdir: Rails.root.to_s)
      raise RenderError, "node #{RENDERER.relative_path_from(Rails.root)} failed" unless status.success?

      result = JSON.parse(output)
      changed = !MANIFEST.file? || MANIFEST.read != output
      if changed
        # Renamed into place, so a page rendered meanwhile never reads half a file.
        pending = MANIFEST.sub_ext(".json.pending")
        File.write(pending, output)
        File.rename(pending, MANIFEST)
      end
      { equations: equations.length, narrow: result.fetch("narrow").length, mathjax: result.fetch("mathjax"), changed: changed }
    end

    # Whether the manifest follows the articles by itself. On in development;
    # everywhere else the committed manifest is used as it is.
    def auto_render
      @auto_render.nil? ? Rails.env.development? : @auto_render
    end
    attr_writer :auto_render

    # Called before an article with equations is rendered. The articles are
    # compared with the manifest once per change to either, and typeset again
    # if they differ. A failure (Node or its packages missing) is logged and
    # the page falls back to showing the affected equations as TeX source.
    def refresh_if_stale(repository: ContentRepository.new, render: method(:render!))
      return false unless auto_render

      REFRESH_LOCK.synchronize do
        next false if source_signature(repository) == @checked_signature

        begin
          stale?(repository: repository) && render.call(repository: repository)[:changed]
        rescue RenderError, SystemCallError, JSON::ParserError => error
          Rails.logger.warn("Equations were not typeset automatically (#{error.message}). Run `npm ci`, then `bin/rails math:render`.")
          false
        ensure
          @checked_signature = source_signature(repository)
        end
      end
    end

    def manifest
      return {} unless MANIFEST.file?

      ContentSnapshot.fetch(MANIFEST, kind: :math_manifest) { |json| JSON.parse(json) }
    end

    def manifest_version
      return "missing" unless MANIFEST.file?

      stat = MANIFEST.stat
      [ stat.size, stat.mtime.to_r, stat.ctime.to_r ].join(":")
    end

    private

    # Changes whenever an article with equations or the manifest itself does.
    def source_signature(repository)
      sources = (repository.blog_posts + repository.ctf_posts).select { |post| post.dig(:metadata, "has_math") }.map do |post|
        stat = File.stat(post[:source_path])
        [ post[:source_path].to_s, stat.size, stat.mtime.to_r ]
      end
      [ sources.sort, manifest_version, BREAKPOINTS ]
    end

    def each_equation(fragment)
      fragment.xpath(TEXT_NODES).each do |node|
        matches = node.text.to_enum(:scan, PATTERN).map do
          match = Regexp.last_match
          [ match, Equation.new(tex: (match[:display] || match[:inline]).strip, display: !match[:display].nil?, source: match[0]) ]
        end
        yield node, matches if matches.any?
      end
    end

    # Equations share their glyph outlines. Each page carries only the ones it uses.
    def glyph_sheet(markup)
      ids = markup.flat_map { |html| html.scan(GLYPH_REFERENCE).flatten }.uniq
      paths = ids.filter_map { |id| manifest.dig("glyphs", id) }
      return "" if paths.empty?

      %(<svg class="math-glyphs" aria-hidden="true" focusable="false" width="0" height="0"><defs>#{paths.join}</defs></svg>)
    end

    def equation_markup(equation)
      full = manifest.dig("equations", equation.key)
      return source_markup(equation) unless full
      return full unless equation.display

      # The wrapper is the column a displayed equation measures itself against.
      narrow = manifest.dig("narrow", equation.key)
      return %(<span class="math-display">#{full}</span>) if narrow.blank?

      # Each version is shown from the breakpoint where the one before it ends.
      # The unbroken equation comes last, unless no breakpoint is wide enough for it.
      # Whichever is visible, screen readers get the one MathML copy after them.
      from = 0
      versions = narrow.map do |version|
        html = version_markup(version.fetch("html"), from: from, until_index: version["until"])
        from = version["until"]
        html
      end
      versions << version_markup(full.sub(ASSISTIVE_MML, ""), from: from, until_index: nil) if from
      %(<span class="math-display">#{versions.join}#{full[ASSISTIVE_MML]}</span>)
    end

    def version_markup(html, from:, until_index:)
      range = %( data-from="#{from}")
      range << %( data-until="#{until_index}") if until_index
      html.sub("<mjx-container", "<mjx-container#{range}")
    end

    def source_markup(equation)
      classes = [ "math-source", ("math-source-display" if equation.display) ].compact.join(" ")
      %(<code class="#{classes}">#{ERB::Util.html_escape(equation.source)}</code>)
    end
  end
end
