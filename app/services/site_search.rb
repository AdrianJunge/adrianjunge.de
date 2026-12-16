# Public search records retain each page/card and its own sections. Timeline
# presentation merges are deliberately not used as an indexing source.
class SiteSearch
  include MarkdownHelper

  VERSION = "2".freeze
  CACHE_VERSION = "visible-page-context-v8".freeze
  QUERY_LIMIT = 200
  SNIPPET_LENGTH = 200
  ABOUT_COLLECTIONS = [
    { path: :ABOUTME_CVES_PATH, id: "cves", title: "CVEs", kind: "CVE", icon_kind: "cve" },
    { path: :ABOUTME_CHALLENGES_PATH, id: "my-challenges", title: "Created CTF Challenges", kind: "Authored challenge", icon_kind: "challenge" },
    { path: :ABOUTME_CERTIFICATES_PATH, id: "certificates", title: "Certificates", kind: "Certificate", icon_kind: "certificate" },
    { path: :ABOUTME_TALKS_PATH, id: "talks", title: "Talks", kind: "Talk", icon_kind: "talk" },
    { path: :ABOUTME_ACHIEVEMENTS_PATH, id: "achievements", title: "Relevant achievements", kind: "Achievement", icon_kind: "achievement" }
  ].map(&:freeze).freeze
  # These are displayed prose/labels, not file locations or arbitrary metadata.
  PUBLIC_TEXT_KEYS = %w[
    title subtitle description reader_summary summary text hint hints value label name
    author authors article_authors category categories tags topic optional
    difficulty challenge_difficulty challenge-difficulty
    authored_challenge authored-challenge challenge_author writeup_winner writeup-winner winner
    event ctf year ctf_year event_year date published updated modified reading_time_label
    solves solve_count solves_count solve-count solves-count
    points point_count points_count challenge_points score links url proof_url proof
  ].freeze

  def initialize(repository: ContentRepository.new)
    @repository = repository
  end

  def documents
    @documents ||= @repository.cached_collection([ :site_search, VERSION, CACHE_VERSION, MarkdownHelper::RENDER_VERSION, Date.current, profile_revision ]) do
      records = main_documents + article_documents + about_documents + event_documents + timeline_event_documents
      duplicates = records.group_by { |document| document[:url] }.select { |_url, entries| entries.length > 1 }.keys
      raise ContentRepository::InvalidContent, "Duplicate search destinations: #{duplicates.join(', ')}" if duplicates.any?

      records.sort_by { |document| document[:url] }
    end
  end

  def search(query, limit: nil)
    self.class.search_documents(documents, query, limit: limit)
  end

  def self.query(value)
    value.is_a?(String) ? value.strip.first(QUERY_LIMIT) : ""
  end

  def self.normalize(value)
    fold(value).gsub(/[^\p{L}\p{N}]+/, " ").strip
  end

  def self.fold(value)
    value.to_s.unicode_normalize(:nfkd).gsub(/\p{M}/, "").downcase
  end

  def self.phrase_pattern(value)
    value = query(value)
    return if normalize(value).split.length < 2

    phrase = fold(value).split.map { |word| Regexp.escape(word) }.join('\\s+')
    Regexp.new("(?<![\\p{L}\\p{N}])#{phrase}(?![\\p{L}\\p{N}])")
  end

  def self.phrase_range(text, phrase)
    pattern = phrase_pattern(phrase)
    match = pattern&.match(fold(text))
    return unless match

    offsets = []
    index = 0
    text.each_grapheme_cluster do |segment|
      fold(segment).length.times { offsets << [ index, index + segment.length ] }
      index += segment.length
    end
    [ offsets[match.begin(0)].first, offsets[match.end(0) - 1].last ]
  end

  FIELD_WEIGHTS = [ 80, 60, 40, 4 ].freeze
  LEVEL_FACTORS = [ 0, 1, 3, 4 ].freeze

  # The browser's search in app/javascript/site_search.js is the one visitors
  # use. This mirror lets the test suite verify the index and the shared
  # ranking contract in test/fixtures/site_search_cases.json.
  def self.search_documents(documents, value, limit: nil)
    terms = normalize(query(value)).split.uniq
    return [] if terms.empty?

    phrase = phrase_pattern(value)
    results = documents.filter_map do |document|
      title = normalize(document[:title])
      tags = normalize(Array(document[:tags]).join(" "))
      sections = document.fetch(:sections).map do |section|
        phrase_match = phrase && (phrase.match?(fold(section[:heading])) || phrase.match?(fold(section[:text])))
        [ section, normalize(section[:heading]), normalize(section[:text]), phrase_match ]
      end
      # Query words may occur in different sections of this same document.
      levels = terms.map do |term|
        [ match_level(title, term), match_level(tags, term),
          sections.map { |_section, heading, _text| match_level(heading, term) }.max.to_i,
          sections.map { |_section, _heading, text| match_level(text, term) }.max.to_i ]
      end
      next unless levels.all? { |fields| fields.any?(&:positive?) }

      score = levels.sum { |fields| fields.each_with_index.sum { |level, index| FIELD_WEIGHTS[index] * LEVEL_FACTORS[level] } }
      metadata_phrase = phrase && (phrase.match?(fold(document[:title])) || phrase.match?(fold(Array(document[:tags]).join(" "))))
      section_terms = terms.each_index.select { |index| levels[index][0].zero? && levels[index][1].zero? }.map { |index| terms[index] }
      best = sections.max_by do |_section, heading, text, phrase_match|
        [ phrase_match ? 1 : 0, section_terms.sum { |term| FIELD_WEIGHTS[2] * LEVEL_FACTORS[match_level(heading, term)] + FIELD_WEIGHTS[3] * LEVEL_FACTORS[match_level(text, term)] } ]
      end
      section = best&.first || { heading: "", anchor: nil, text: "" }
      section_match = section_terms.any? || (!metadata_phrase && best&.last)
      url = section_match && section[:anchor].present? ? "#{document[:url].split('#', 2).first}##{section[:anchor]}" : document[:url]
      { title: document[:title], kind: document[:kind], icon: document[:icon], heading: section[:heading], url: url,
        snippet: snippet(snippet_source(section, terms, phrase), terms, value), score: score,
        phrase_match: (metadata_phrase || sections.any?(&:last)) ? true : false,
        word_starts: levels.count { |fields| fields.max >= 2 } }
    end
    results = rank(results)
    results.each { |result| result.except!(:phrase_match, :word_starts) }
    limit ? results.first([ limit.to_i, 0 ].max) : results
  end

  # 3: a whole word, 2: the start of a word, 1: inside a word, 0: absent.
  def self.match_level(field, term)
    return 0 unless field.include?(term)

    padded = " #{field} "
    return 3 if padded.include?(" #{term} ")

    padded.include?(" #{term}") ? 2 : 1
  end

  # Complete phrases first, then results where more query words begin a word.
  # Within such a tier, every further result of one kind is discounted, so a
  # run of similar cards cannot bury an article.
  def self.rank(results)
    sorted = results.sort_by { |result| [ result[:phrase_match] ? 0 : 1, -result[:word_starts], -result[:score], result[:title].downcase, result[:url] ] }
    sorted.chunk_while { |left, right| left.values_at(:phrase_match, :word_starts) == right.values_at(:phrase_match, :word_starts) }.flat_map do |tier|
      seen = Hash.new(0)
      Array.new(tier.length) do
        # max_by keeps the first of equal candidates, matching the browser's strict comparison.
        picked = tier.max_by { |result| result[:score] / (1 + 0.25 * seen[result[:kind]]) }
        tier.delete_at(tier.index { |result| result.equal?(picked) })
        seen[picked[:kind]] += 1
        picked
      end
    end
  end

  # A card's section is a row of labels around one or two sentences. Quote the
  # passage that matched, and give a bare label its sentence for context.
  def self.snippet_source(section, terms, phrase)
    text = section[:text].to_s
    passages = section[:passages].presence || [ text ]
    if phrase
      quoted = passages.find { |passage| phrase.match?(fold(passage)) }
      return quoted if quoted
      return text if phrase.match?(fold(text))
    end
    longest = passages.max_by(&:length).to_s
    best = passages.each_with_index.max_by do |passage, index|
      normalized = normalize(passage)
      [ terms.count { |term| normalized.include?(term) }, passage.length, -index ]
    end&.first
    return longest unless best && terms.any? { |term| normalize(best).include?(term) }

    best.length < 40 && longest.length >= 40 ? "#{best} · #{longest}" : best
  end

  def self.snippet(text, terms, phrase = "")
    text = text.to_s
    range = phrase_range(text, phrase)
    unless range
      match = text.to_enum(:scan, /\S+/).find { |word| terms.any? { |term| normalize(word).include?(term) } }
      position = match ? text.index(match) : 0
      range = [ position, position + match.to_s.length ]
    end
    from, to = range
    length = [ SNIPPET_LENGTH, to - from ].max
    context = [ 60, (length - (to - from)) / 2 ].min
    start = [ from - context, 0 ].max
    finish = [ start + length, text.length ].min
    # Never begin or end inside a word, except to keep the match itself whole.
    if start.positive? && text[start - 1].match?(/\S/)
      boundary = text[start...from].index(/\s/)
      start = boundary ? start + boundary + 1 : from
    end
    if finish < text.length && text[finish].match?(/\S/)
      boundary = text[to...finish].rindex(/\s/)
      finish = to + boundary if boundary
    end
    "#{'…' if start.positive?}#{text[start...finish].to_s.strip}#{'…' if finish < text.length}"
  end

  private

  def article_documents
    (@repository.blog_posts + @repository.ctf_posts).map do |post|
      metadata = public_metadata(post[:metadata])
      kind = post[:type] == "ctf" ? "CTF writeup" : "Blog post"
      tags = [ kind, post[:which], post[:topic], *Array(metadata["categories"]), *@repository.metadata_tags(metadata) ]
      if post[:type] == "ctf"
        tags << WriteupDifficulty.from_metadata(metadata)[:label]
        tags.concat(search_view.send(:writeup_authors, metadata).pluck(:name))
      else
        tags.concat(author_names(metadata["authors"]))
        tags << metadata["author"]
      end
      tags.concat(author_names(metadata["article_authors"]))
      tags.concat(Array(post[:authors]).map { |author| author[:name] })
      tags << @repository.ctf_event_year(metadata)

      sections = markdown_sections(post[:body], introduction: article_introduction(post, metadata), has_math: post.dig(:metadata, "has_math"))
      if post[:type] == "ctf"
        hints = Nokogiri::HTML.fragment(search_view.render_writeup_hints(metadata).to_s)
        sections.insert(1, *hints.css("[data-hint-spoiler]").map do |hint|
          SiteSearchPassages.section(SiteSearchPassages.extract(hint), anchor: hint["id"])
        end)
      end
      icon = post[:logo].presence || (post[:type] == "ctf" ? "task-bar/flag.svg" : ContentIconRegistry.for("blog"))
      document(title: post[:title], url: post[:link], kind: kind, icon: icon, tags: tags, sections: sections)
    end
  end

  def about_documents
    parsed = @repository.parse_markdown(@repository.about_markdown)
    records = [ document(title: "About #{SiteProfile.name}", url: "/about", kind: "Page", icon: "task-bar/about.svg",
      tags: [ "About me", SiteProfile.name, SiteProfile.handle, "Biography", "Contact", "Email", "PGP key" ],
      sections: markdown_sections(parsed.content, introduction: [ "About me" ])) ]

    ABOUT_COLLECTIONS.each do |collection|
      entries = collection[:id] == "my-challenges" ? @repository.authored_challenges : @repository.about_entries(ContentConfiguration.const_get(collection[:path]))
      entries = entries.reject { |entry| @repository.hidden_content?(entry) }
      fallback_icon = ContentIconRegistry.for(collection[:icon_kind])
      section = AboutmeHelper::PROFILE_SECTIONS.find { |item| item[:id] == collection[:id] }
      count = %w[talks achievements].include?(collection[:id]) ? @repository.timeline_event_count(entries) : entries.length
      records << document(title: collection[:title], url: "/about##{collection[:id]}", kind: "About section",
        icon: fallback_icon, tags: [ collection[:title], collection[:kind] ],
        sections: [ SiteSearchPassages.section([ collection[:title], "#{count} #{count == 1 ? section[:singular] : section[:plural]}" ]) ])
      entries.each do |entry|
        tags = [ collection[:kind], *tag_labels(entry["tags"]) ]
        sections = profile_sections(entry, kind: collection[:icon_kind])
        records << document(title: [ entry["title"], entry["subtitle"] ].compact_blank.join(": "),
          url: "/about##{entry.fetch('id')}", kind: collection[:kind], icon: entry["icon"].presence || fallback_icon,
          tags: tags, sections: sections)
      end
    end
    bounty_card = search_view.render(partial: "aboutme/bug_bounties",
      locals: { categories: @repository.bug_bounty_categories, total: @repository.bug_bounty_count })
    records << document(title: "Bug bounties", url: "/about#bug-bounties", kind: "About section",
      icon: ContentIconRegistry.for("bug-bounty"), tags: [ "Bug bounty", "Bug bounty reports" ],
      sections: [ SiteSearchPassages.section(SiteSearchPassages.extract(bounty_card)) ])
  end

  def event_documents
    @repository.ctf_events.map do |event|
      metadata = event[:metadata]
      posts = @repository.ctf_posts_for_event(event[:slug])
      document(title: search_view.ctf_writeups_title(event[:name]), url: metadata.fetch("writeups"), kind: "CTF event",
        icon: metadata["logo"].presence || "task-bar/flag.svg",
        tags: [ event[:name], "CTF", "Capture The Flag", *posts.flat_map { |post| Array(post[:categories]) } ],
        sections: [ SiteSearchPassages.section([ event[:name], "Writeups for #{event[:name]} challenges." ]) ] +
          posts.map do |post|
            SiteSearchPassages.section(SiteSearchPassages.extract(search_view.render_writeup_card(post[:slug], post[:link], post[:metadata])))
          end)
    end
  end

  def timeline_event_documents
    @repository.timeline_events.map do |event|
      icon = event["icon"].presence || ContentIconRegistry.for("timeline_event")
      tags = ContentTagTaxonomy.canonical_values(tag_labels(event["tags"]))
      side_tags = tags.select { |tag| ContentTagTaxonomy.content_type?(tag) }
      card_tags = ContentVulnerabilityTag.cve_first(tags.reject { |tag| side_tags.include?(tag) || ContentTagTaxonomy.recognition?(tag) }).first(6)
      side_labels = side_tags.map { |tag| ContentTagTaxonomy.canonical_label(tag) }
      card_labels = card_tags.map { |tag| ContentTagTaxonomy.canonical_label(tag) }
      document(
        title: event.fetch("title"),
        url: "/timeline#timeline-event-#{event.fetch('id')}",
        kind: "Timeline",
        icon: icon,
        tags: side_labels + card_labels,
        sections: [ SiteSearchPassages.section([ @repository.timeline_event_display_date(event), *side_labels, event["title"], *card_labels, event["summary"] ]) ]
      )
    end
  end

  def main_documents
    [
      document(title: "Home — #{SiteProfile.name} (#{SiteProfile.handle})", url: "/", kind: "Page", icon: "task-bar/home.svg",
        tags: [ "Home", "Contact", "Email", "PGP key", "Bug bounties" ],
        sections: [ SiteSearchPassages.section([
          "#{SiteProfile.name} (#{SiteProfile.handle})", "Welcome to my bug sanctuary 🐛",
          SiteProfile.landing_lead,
          "Timeline", "About me", "KITCTF", "KIT", "PGP key", @repository.bug_bounty_count, "Bug bounties"
        ]), SiteSearchPassages.section([ SiteProfile.landing_tagline ], anchor: "typing") ]),
      document(title: "Blog", url: "/blog", kind: "Page", icon: "task-bar/blog.svg", tags: [ "Blog posts", "Writing" ],
        text: SitePageCopy.description(:blog)),
      document(title: "CTF", url: "/ctf", kind: "Page", icon: "task-bar/flag.svg", tags: [ "CTF", "Capture The Flag", "Writeups" ],
        sections: [ SiteSearchPassages.section([ "CTF events", SitePageCopy.description(:ctf) ]) ] +
          @repository.ctf_events.map do |event|
            SiteSearchPassages.section([ event[:name], event[:metadata]["description"] ], heading: event[:name], anchor: "ctf-event-#{event[:slug]}")
          end),
      document(title: "Timeline", url: "/timeline", kind: "Page", icon: "task-bar/timeline.svg", tags: [ "Timeline", "Activity" ],
        text: SitePageCopy.description(:timeline))
        .merge(page_text: timeline_page_text)
    ]
  end

  def timeline_page_text
    controller = ApplicationController.new
    controller.set_request!(ActionDispatch::Request.new(Rack::MockRequest.env_for("/timeline")))
    controller.instance_variable_set(:@content_repository, @repository)
    view = controller.view_context
    view.assign(TimelinePagePresenter.new(repository: @repository).assigns.stringify_keys)
    html = view.render(template: "posts/timeline", layout: "layouts/application")
    SiteSearchPassages.page_text(html)
  end

  def profile_revision
    [ SiteProfile.name, SiteProfile.handle, SiteProfile.description, SiteProfile.landing_lead, SiteProfile.landing_tagline,
      SiteProfile.pgp_path, SiteProfile.modified, SiteProfile.social_links, SiteProfile.affiliations, SitePageCopy::DESCRIPTIONS ]
  end

  def document(title:, url:, kind:, icon:, tags:, text: nil, sections: nil)
    { title: plain_text(title), url: url, kind: kind, icon: { src: icon, inverted: icon.start_with?("task-bar/") },
      tags: tags.flatten.compact.map { |value| plain_text(value) }.reject(&:blank?).uniq,
      sections: sections || [ SiteSearchPassages.section([ text ]) ] }
  end

  def markdown_sections(body, introduction: "", has_math: false)
    html = Nokogiri::HTML.fragment(render_markdown(body, parsed: true, has_math: has_math))
    html.css("script, style, button, .copy-status, [hidden]:not([hidden='until-found'])").remove
    sections = [ SiteSearchPassages.section(Array(introduction)) ]
    html.at_css(".markdown-content").children.each do |node|
      anchor = node.element? && node.name.match?(/\Ah[1-6]\z/) && node.at_css("a[id]")
      if anchor
        heading = node.at_css(".markdown-heading-text")&.text.presence || node.text
        sections << SiteSearchPassages.section([], heading: heading.squish, anchor: anchor["id"])
      else
        sections.last[:passages].concat(SiteSearchPassages.extract(node))
        sections.last[:text] = sections.last[:passages].join(" ")
      end
    end
    sections
  end

  def profile_sections(entry, kind:)
    card = search_view.profile_about_card(entry, kind: kind)
    # Media has no searchable text and need not resolve assets while indexing.
    html = search_view.render(partial: "shared/profile_card", locals: { card: ProfileCardPresenter.new(card.merge(icon: nil)) })
    fragment = Nokogiri::HTML.fragment(html)
    milestones = fragment.css(".aboutme-timeline > li").map do |node|
      label = node.at_css(".aboutme-timeline-title, .aboutme-timeline-link")&.text.to_s.squish
      SiteSearchPassages.section(SiteSearchPassages.extract(node), heading: label, anchor: node["id"].presence)
    end
    fragment.css(".aboutme-timeline").remove
    [ SiteSearchPassages.section(SiteSearchPassages.extract(fragment)), *milestones ]
  end

  def article_introduction(post, metadata)
    ctf = post[:type] == "ctf"
    published = ContentDate.display_label(metadata["published"]) || metadata["published"]
    # In the order the article shows them: its title, then the line under it.
    passages = [ post[:title] ]
    if ctf
      passages << search_view.writeup_competition_label(metadata, post[:which])
      authors = search_view.send(:writeup_authors, metadata)
      passages.concat([ "Challenge by", *author_passages(authors) ]) if authors.any?
    end
    passages.concat([ published, metadata["reading_time_label"] ])
    passages << search_view.writeup_challenge_stats_label(metadata) if ctf
    if metadata["article_authors"].present?
      authors = post[:authors] || ArticleAuthor.normalize(metadata["article_authors"])
      passages.concat([ "Article by", *author_passages(authors) ])
    end
    if ctf
      badges = [ search_view.render_writeup_winner_badge(metadata, context: :article),
                 search_view.render_writeup_authored_badge(metadata, context: :article),
                 search_view.render_writeup_difficulty_badge(metadata, context: :article),
                 *search_view.render_writeup_category_badges(metadata, context: :article) ].compact
      passages.concat([ "Tags", *badges.flat_map { |badge| SiteSearchPassages.extract(badge) } ])
      hints = search_view.render_writeup_hints(metadata)
      passages.concat(SiteSearchPassages.extract(Nokogiri::HTML.fragment(hints).at_css(".writeup-hints-heading"))) if hints
      passages.concat([ "About this writeup", metadata["reader_summary"] ]) if metadata["reader_summary"].present?
    else
      badges = search_view.render_blog_category_badges(metadata)
      passages.concat([ "Tags", *badges.flat_map { |badge| SiteSearchPassages.extract(badge) } ]) if badges.any?
    end
    passages.concat([ "Description", metadata["description"] ]) if metadata["description"].present?
    passages
  end

  def author_passages(authors)
    html = search_view.safe_join(authors.map { |author| search_view.content_author_node(author) }, ", ")
    SiteSearchPassages.extract(html)
  end

  def search_view
    @search_view ||= begin
      controller = ApplicationController.new
      controller.set_request!(ActionDispatch::Request.new(Rack::MockRequest.env_for("/")))
      controller.instance_variable_set(:@content_repository, @repository)
      controller.view_context
    end
  end

  def public_metadata(value)
    case value
    when Hash
      return {} if @repository.hidden_content?(value)

      value.stringify_keys.slice(*PUBLIC_TEXT_KEYS).transform_values { |item| public_metadata(item) }
    when Array then value.map { |item| public_metadata(item) }
    when String, Numeric, TrueClass, FalseClass then value
    else nil
    end
  end

  def tag_labels(tags)
    Array(tags).filter_map do |tag|
      next if tag.is_a?(Hash) && @repository.hidden_content?(tag)

      tag.is_a?(Hash) ? tag["label"] : tag
    end
  end

  def author_names(authors)
    Array.wrap(authors).filter_map { |author| author.is_a?(Hash) ? author["name"] : author }
  end

  def plain_text(value)
    value.to_s.squish
  end
end
