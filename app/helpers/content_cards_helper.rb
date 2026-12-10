module ContentCardsHelper
  def timeline_card_options(item, visible_tags: nil)
    visible_tags ||= Array(item[:tags]).reject { |tag| ContentTagTaxonomy.recognition?(tag) || ContentTagTaxonomy.content_type?(tag) }
    visible_tags = visible_tags.reject { |tag| tag == "Slides" } if item[:kind] == "talk" && item[:slides_url].present?
    tags = []
    if item[:writeup_winner].present?
      tags << { label: item[:writeup_winner][:label], tag_value: WriteupWinner::FILTER_LABEL, winner: true, class_name: "writeup-winner-badge-timeline" }
    end
    if item[:authored_challenge].present?
      tags << { label: item[:authored_challenge][:label], tag_value: AuthoredChallenge::FILTER_LABEL, authored: true, class_name: "authored-challenge-badge-timeline" }
    end
    # A batch lists its CVEs below; its pills summarize severities and weaknesses.
    visible_tags = visible_tags.reject { |tag| ContentVulnerabilityTag.cve?(tag) } if item[:batch].present?
    tags.concat(ContentVulnerabilityTag.cve_first(visible_tags).first(6).map do |value|
      group = ContentTagTaxonomy.group_for(value)
      {
        label: ContentTagTaxonomy.canonical_label(value),
        tag_value: ContentTagTaxonomy.canonical_value(value),
        class_name: "timeline-tag-pill",
        difficulty_filter: group == :difficulty,
        difficulty_key: (value if group == :difficulty),
        severity: group == :severity,
        severity_key: (value if group == :severity),
        category: group == :category,
        category_key: (value if group == :category)
      }
    end)
    if item[:kind] == "talk" && item[:slides_url].present?
      tags << {
        html: content_tag_badge(
          "Slides",
          classes: %w[timeline-tag-pill timeline-slides-link],
          url: item[:slides_url],
          link_target: "_blank",
          aria_label: "Slides for #{item[:source]}: #{item[:title]} (opens in a new tab)"
        )
      }
    end

    media = { wrapper_class: [ "blog-post-card-logo", ("writeup-post-card-logo" if item[:kind] == "writeup"), "timeline-card-logo" ].compact.join(" ") }
    if item[:kind] == "writeup" && item[:logo].blank?
      categories = Array(item[:tags]).select { |tag| ContentCategoryTag.recognized?(tag) }
      media_html = get_category_icon(categories).html_safe
    else
      icon = item[:logo].presence || ContentIconRegistry.for(item[:kind])
      image_class = [ "blog-logo", ("content-hero-icon-inverted" if icon.to_s.start_with?("task-bar/")) ].compact.join(" ")
      media.merge!(image: icon, alt: "#{item[:title]} icon", image_class: image_class)
    end

    section_link = case item[:kind]
    when "blog" then { url: blog_path, icon: "task-bar/blog.svg", kind: "blog", label: "Browse blog posts" }
    when "writeup" then { url: ctf_path, icon: "task-bar/flag.svg", kind: "ctf", label: "Browse CTF writeups" }
    end
    accessible_title = if item[:kind] == "cve" && item[:batch].blank?
      ContentVulnerabilityTag.card_label(item[:title], tags: item[:tags], subtitle: item[:description])
    else
      item[:title]
    end

    ContentCardPresenter.new(
      variant: :timeline, url: item[:link], media_html: media_html, media: media,
      title: item[:title], tags: ContentVulnerabilityTag.cve_first(tags), filter_scope: "timeline",
      description: item[:description], reading_time: item[:reading_time_label],
      section_link: section_link, aria_label: "Open #{accessible_title}", batch: item[:batch]
    )
  end
end
