require "cgi"
require "rouge"
require "rouge/plugins/redcarpet"
require "set"

class HtmlWithCopy < Redcarpet::Render::HTML
  include Rouge::Plugins::Redcarpet

  attr_reader :headings

  ANCHOR_PATTERN = /<a\b[^>]*\bid=(["'])(.*?)\1[^>]*>\s*<\/a>/i
  MANUAL_NUMBER_PATTERN = /\A(?<number>\d+(?:\.\d+)+(?:\.)?|\d+\.)\s+/
  UNNUMBERED_HEADING_PATTERN = /\A(?:tl;?dr|tldr)\z/i

  # Blocks longer than this show their first lines and a control for the rest.
  COLLAPSE_ABOVE = 40
  PREVIEW_LINES = 20
  UNLABELLED_LANGUAGES = %w[text plaintext plain txt].freeze
  ARTICLE_IMAGE_SIZES = "(max-width: 900px) calc(100vw - 3rem), 820px".freeze
  LOGO_IMAGE_SIZES = "(max-width: 480px) calc(100vw - 4rem), 384px".freeze

  class CodeBlockLineFormatter < Rouge::Formatter
    # hidden="until-found" keeps the folded lines reachable by find-in-page
    # and by links to a passage; both reveal them.
    REST_OPEN = %(<span class="code-rest" hidden="until-found">).freeze

    def initialize(formatter, line_count, trailing_newline: false, preview_lines: nil)
      @formatter = Rouge::Formatters::HTML.assert_html_formatter!(formatter)
      @line_count = [ line_count.to_i, 1 ].max
      @trailing_newline = trailing_newline
      @preview_lines = preview_lines
    end

    def stream(tokens, &output)
      line_number = 0
      emit = lambda do |line_tokens|
        output.call("\n") unless line_number.zero?
        output.call(REST_OPEN) if line_number == @preview_lines
        line_number += 1
        stream_line(line_number, line_tokens, &output)
      end

      token_lines(tokens) { |line_tokens| emit.call(line_tokens) }
      emit.call([]) while line_number < @line_count
      output.call("</span>") if @preview_lines && line_number > @preview_lines
      output.call("\n") if @trailing_newline
    end

    private

    def stream_line(line_number, line_tokens)
      yield %(<span class="code-line" data-line="#{line_number}"><span class="code-line-content">)
      line_tokens.each_with_index do |(token, value), index|
        # Rouge's default HTML escaping intentionally drops carriage returns.
        # Preserve them as entities so DOM text also retains CRLF source files.
        escaped = CGI.escapeHTML(value).gsub("\r", "&#13;")
        if index.zero?
          # Let deep indentation wrap without changing the copied source.
          escaped = escaped.sub(/\A[ \t]+/) do |indent|
            indent.scan(/ {1,4}|\t/).map { |part| %(<span class="code-indent">#{part}</span>) }.join("<wbr>")
          end
        end
        formatted = @formatter.safe_span(token, escaped)
        if Rouge::Token::Tokens::Str.matches?(token) && value.match?(/\S[ \t]+\S/)
          formatted = %(<span class="code-string">#{formatted}</span>)
        end
        yield formatted
        if (token <= Rouge::Token::Tokens::Punctuation || token <= Rouge::Token::Tokens::Operator) && value.end_with?("(", "[", "{", ",", ".", "::", "->")
          yield "<wbr>"
        end
      end
      yield %(</span></span>)
    end
  end

  def initialize(options = {})
    super
    @headings = []
    @heading_counters = []
    @used_anchor_ids = Set.new
  end

  def block_code(code, language)
    source       = code.to_s
    lexer        = code_lexer(language, source)
    logical_lines = line_count(source)
    collapsible  = logical_lines > COLLAPSE_ABOVE
    gutter_width = [ logical_lines.to_s.length, 3 ].max
    formatter    = CodeBlockLineFormatter.new(Rouge::Formatters::HTML.new, logical_lines,
                                              trailing_newline: source.end_with?("\n"), preview_lines: (PREVIEW_LINES if collapsible))
    highlighted  = formatter.format(lexer.lex(source))
    label        = language.to_s.split.first.to_s.downcase
    label_html   = label.empty? || UNLABELLED_LANGUAGES.include?(label) ? "" : %(<span class="code-language">#{CGI.escapeHTML(label)}</span>)
    expand_html  = collapsible ? %(<button class="code-expand" type="button" data-code-expand aria-expanded="false" data-expanded-label="Show fewer lines">Show all #{logical_lines} lines</button>) : ""

    <<~HTML
      <div class="code-block" style="--code-line-number-width: #{gutter_width}ch; --code-label-length: #{label_html.empty? ? 0 : label.length}"#{' data-collapsible' if collapsible}>
        <div class="code-tools">
          #{label_html}
          <button class="copy-btn" type="button" aria-label="Copy code" data-copy-state="idle">
            <svg class="copy-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>
            <svg class="copy-check-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" hidden><path d="m5 12 4 4L19 6"/></svg>
          </button>
        </div>
        <span class="copy-status visually-hidden" role="status" aria-live="polite" aria-atomic="true"></span>
        <pre class="highlight" tabindex="0" role="group" aria-label="Code sample"><code>#{highlighted}</code></pre>
        #{expand_html}
      </div>
    HTML
  end

  def header(text, level)
    heading = heading_details(text.to_s, level.to_i)
    number = next_heading_number(heading[:depth], heading[:plain_text])
    toc_text = [ number, heading[:plain_text] ].compact.join(" ")
    anchor = unique_anchor(slugify(heading[:plain_text]))
    alias_anchors = heading[:explicit_ids].filter_map { |id| reserve_anchor_alias(id, anchor) }
    display_level = [ heading[:depth] + 2, 6 ].min

    @headings << {
      text: toc_text,
      anchor: anchor,
      depth: heading[:depth]
    }

    <<~HTML
      <h#{display_level}>
        #{heading_number_span(number)}<span class="markdown-heading-text">#{heading[:html]}</span><a id="#{escape_attribute(anchor)}"></a>#{alias_anchors.join}
      </h#{display_level}>
    HTML
  end

  def paragraph(text)
    stripped_text = text.to_s.strip
    return "#{stripped_text}\n" if standalone_figure?(stripped_text)

    "<p>#{text}</p>\n"
  end

  def link(link, title, content)
    href = link.to_s
    attributes = { href: href }.merge(link_attributes_for(href))
    attributes[:title] = title unless title.to_s.empty?

    %(<a#{html_attributes(attributes)}>#{content}</a>)
  end

  def image(link, title, alt)
    source = link.to_s
    full = ContentImageHelper.full_source(source)
    image_attributes = ContentImageHelper.image_attributes(source, sizes: full ? ARTICLE_IMAGE_SIZES : LOGO_IMAGE_SIZES).merge(
      alt: alt.to_s,
      title: title.to_s.presence,
      loading: "lazy",
      decoding: "async"
    )
    caption = alt.to_s.presence

    image_html = %(<img#{html_attributes(image_attributes)}>)
    # A large screenshot links to its full-resolution file. The article script
    # shows it in place; without scripts the link simply opens the image.
    image_html = %(<a#{html_attributes(class: "markdown-figure-link", href: full)}>#{image_html}</a>) if full
    caption_html = caption ? %(<figcaption>#{CGI.escapeHTML(caption)}</figcaption>) : ""

    portrait = image_attributes[:height].to_i > image_attributes[:width].to_i
    %(<figure class="markdown-figure#{' markdown-figure-portrait' if portrait}">#{image_html}#{caption_html}</figure>)
  end

  private

  def heading_details(text, level)
    explicit_ids = text.scan(ANCHOR_PATTERN).map { |_, id| CGI.unescapeHTML(id.to_s.strip) }.reject(&:empty?)
    heading_html = text.gsub(ANCHOR_PATTERN, "").strip
    manual_number = heading_html[MANUAL_NUMBER_PATTERN, :number].to_s
    heading_html = heading_html.sub(MANUAL_NUMBER_PATTERN, "").strip
    plain_text = plain_text(heading_html)
    manual_depth = manual_number_depth(manual_number)
    markdown_depth = [ level - 1, 0 ].max

    {
      html: heading_html,
      plain_text: plain_text,
      explicit_ids: explicit_ids,
      depth: [ markdown_depth, manual_depth ].compact.max
    }
  end

  def next_heading_number(depth, plain_text)
    return nil if plain_text.match?(UNNUMBERED_HEADING_PATTERN)

    (0...depth).each do |index|
      @heading_counters[index] = 1 if @heading_counters[index].to_i.zero?
    end

    @heading_counters[depth] = @heading_counters[depth].to_i + 1
    @heading_counters = @heading_counters[0..depth]

    "#{@heading_counters.join(".")}."
  end

  def heading_number_span(number)
    return "" unless number

    %(<span class="markdown-heading-number">#{CGI.escapeHTML(number)}</span> )
  end

  def manual_number_depth(number)
    return nil if number.empty?

    number.delete_suffix(".").split(".").length - 1
  end

  def plain_text(html)
    CGI.unescapeHTML(html.gsub(/<[^>]+>/, "")).strip
  end

  def slugify(text)
    slug = text.to_s.downcase.gsub(/[^\p{Alnum}]+/u, "-").gsub(/\A-+|-+\z/, "")
    slug.presence || "section"
  end

  def unique_anchor(base)
    candidate = base
    suffix = 1

    while @used_anchor_ids.include?(candidate)
      suffix += 1
      candidate = "#{base}-#{suffix}"
    end

    @used_anchor_ids.add(candidate)
    candidate
  end

  def reserve_anchor_alias(id, canonical_anchor)
    return nil if id.blank? || id == canonical_anchor || @used_anchor_ids.include?(id)

    @used_anchor_ids.add(id)
    %(<a id="#{escape_attribute(id)}"></a>)
  end

  def standalone_figure?(text)
    text.match?(/\A<figure\b.*<\/figure>\z/m)
  end

  def link_attributes_for(href)
    return { rel: "noopener" } if internal_link?(href)
    return { target: "_blank", rel: "noopener noreferrer" } if external_link?(href)

    {}
  end

  def internal_link?(href)
    href.start_with?("#") || (href.start_with?("/") && !href.start_with?("//"))
  end

  def external_link?(href)
    href.match?(%r{\Ahttps?://}i)
  end

  def html_attributes(attributes)
    attributes.filter_map do |name, value|
      next if value.nil? || value.to_s.empty?

      %( #{name}="#{escape_attribute(value)}")
    end.join
  end

  def escape_attribute(value)
    CGI.escapeHTML(value.to_s)
  end

  def code_lexer(language, source)
    Rouge::Lexer.find_fancy(language.presence || "text", source) || Rouge::Lexers::PlainText.new
  rescue Rouge::Guesser::Ambiguous
    Rouge::Lexers::PlainText.new
  end

  def line_count(code)
    [ code.split("\n", -1).length - (code.end_with?("\n") ? 1 : 0), 1 ].max
  end
end
