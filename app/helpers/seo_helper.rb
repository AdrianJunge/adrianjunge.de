require "cgi"

module SeoHelper
  SITE_NAME = SiteProfile.handle
  SITE_AUTHOR = SiteProfile.name
  DEFAULT_DESCRIPTION = SiteProfile.description
  DEFAULT_IMAGE = "landing/social-card.png".freeze
  SOCIAL_IMAGE_ALT = "Doge wearing sunglasses above “#{SITE_AUTHOR}”, “#{SiteProfile.handle} · KITCTF” and “CTF writeups, CVEs & bug bounties”.".freeze

  def seo_meta_tags(title: nil, description: DEFAULT_DESCRIPTION, type: "website", canonical_path: nil,
                    noindex: false, published_time: nil, modified_time: nil, tags: [],
                    section: nil, authors: [], json_ld: nil, breadcrumbs: nil, image: nil, image_alt: SOCIAL_IMAGE_ALT)
    page_title = seo_title(title)
    page_description = seo_description(description)
    canonical = canonical_url(canonical_path)
    image = image.presence || DEFAULT_IMAGE
    image_url = seo_image_url(image)
    image_dimensions = ContentImageHelper.image_attributes(image).slice(:width, :height)
    tag_values = Array(tags).map(&:to_s).reject(&:blank?)
    author_values = seo_author_names(authors)

    meta_tags = [
      content_tag(:title, page_title),
      tag.meta(name: "description", content: page_description),
      tag.meta(name: "author", content: author_values.join(", ")),
      tag.meta(name: "robots", content: noindex ? "noindex, nofollow" : "index, follow"),
      tag.meta(property: "og:site_name", content: SITE_NAME),
      tag.meta(property: "og:locale", content: "en_US"),
      tag.meta(property: "og:title", content: page_title),
      tag.meta(property: "og:description", content: page_description),
      tag.meta(property: "og:type", content: type),
      tag.meta(property: "og:image", content: image_url),
      tag.meta(property: "og:image:type", content: "image/png"),
      *image_dimensions.map { |axis, size| tag.meta(property: "og:image:#{axis}", content: size) },
      tag.meta(property: "og:image:alt", content: image_alt),
      tag.meta(name: "twitter:card", content: "summary_large_image"),
      tag.meta(name: "twitter:image", content: image_url),
      tag.meta(name: "twitter:image:alt", content: image_alt),
      tag.meta(name: "twitter:title", content: page_title),
      tag.meta(name: "twitter:description", content: page_description)
    ]

    unless noindex
      meta_tags << tag.link(rel: "canonical", href: canonical)
      meta_tags << tag.meta(property: "og:url", content: canonical)
    end

    if type == "article"
      meta_tags << tag.meta(property: "article:published_time", content: seo_time(published_time)) if published_time.present?
      meta_tags << tag.meta(property: "article:modified_time", content: seo_time(modified_time)) if modified_time.present?
      meta_tags << tag.meta(property: "article:section", content: seo_plain_text(section)) if section.present?
      author_values.each { |author_name| meta_tags << tag.meta(property: "article:author", content: author_name) }
      tag_values.each { |tag_name| meta_tags << tag.meta(property: "article:tag", content: tag_name) }
    end

    schemas = json_ld.is_a?(Array) ? json_ld.compact : [ json_ld ].compact
    breadcrumb_schema = seo_breadcrumb_schema(breadcrumbs)
    schemas << breadcrumb_schema if breadcrumb_schema.present?
    meta_tags << json_ld_tag(schemas.length == 1 ? schemas.first : schemas) if schemas.any?

    safe_join(meta_tags, "\n")
  end

  # The link-preview card generated for an article by scripts/images/export.py,
  # or nil (the site card) for one published since the last export.
  def article_social_image(post)
    path = post[:type] == "ctf" ? "social/ctf/#{post[:directory]}/#{post[:slug]}.png" : "social/blog/#{post[:slug]}.png"
    path if ContentImageHelper.manifest.key?(path)
  end

  def article_social_image_alt(post)
    "“#{post[:title]}” by #{SITE_AUTHOR} on #{SiteProfile.feed_title}."
  end

  def seo_website_schema(description: DEFAULT_DESCRIPTION)
    {
      "@context" => "https://schema.org",
      "@type" => "WebSite",
      "name" => SITE_NAME,
      "alternateName" => SITE_AUTHOR,
      "url" => canonical_url(root_path),
      "description" => seo_description(description),
      "author" => seo_person_reference
    }
  end

  def seo_person_schema(description: DEFAULT_DESCRIPTION)
    {
      "@context" => "https://schema.org",
      "@type" => "Person",
      "name" => SITE_AUTHOR,
      "alternateName" => SiteProfile.handle,
      "url" => canonical_url(about_path),
      "image" => seo_image_url(DEFAULT_IMAGE),
      "description" => seo_description(description),
      "sameAs" => SiteProfile.social_links.values_at(:github, :linkedin),
      "affiliation" => SiteProfile.affiliations
    }
  end

  def seo_collection_schema(title:, description:, canonical_path:, items: [])
    schema = {
      "@context" => "https://schema.org",
      "@type" => "CollectionPage",
      "name" => seo_plain_text(title),
      "description" => seo_description(description),
      "url" => canonical_url(canonical_path),
      "isPartOf" => {
        "@type" => "WebSite",
        "name" => SITE_NAME,
        "url" => canonical_url(root_path)
      }
    }

    item_list = seo_item_list_schema(items)
    schema["mainEntity"] = item_list if item_list.present?
    schema
  end

  def seo_article_schema(title:, description:, canonical_path:, published: nil, modified: nil, tags: [],
                         image: DEFAULT_IMAGE, section: nil, authors: [])
    author_refs = seo_author_references(authors)
    schema = {
      "@context" => "https://schema.org",
      "@type" => "TechArticle",
      "headline" => seo_plain_text(title),
      "description" => seo_description(description),
      "url" => canonical_url(canonical_path),
      "image" => seo_image_url(image.presence || DEFAULT_IMAGE),
      "author" => author_refs.length == 1 ? author_refs.first : author_refs,
      "publisher" => seo_person_reference
    }

    schema["datePublished"] = seo_time(published) if published.present?
    schema["dateModified"] = seo_time(modified) if modified.present?
    schema["keywords"] = Array(tags).map(&:to_s).reject(&:blank?).join(", ") if tags.present?
    schema["articleSection"] = seo_plain_text(section) if section.present?
    schema
  end

  def seo_breadcrumb_schema(items)
    normalized_items = Array(items).filter_map do |item|
      breadcrumb_name = seo_item_title(item)
      breadcrumb_url = seo_item_url(item)
      next if breadcrumb_name.blank? || breadcrumb_url.blank?

      {
        "@type" => "ListItem",
        "name" => breadcrumb_name,
        "item" => breadcrumb_url
      }
    end

    return nil if normalized_items.empty?

    {
      "@context" => "https://schema.org",
      "@type" => "BreadcrumbList",
      "itemListElement" => normalized_items.each_with_index.map { |item, index| item.merge("position" => index + 1) }
    }
  end

  private

  def seo_title(title)
    clean_title = seo_plain_text(title)
    return SITE_NAME if clean_title.blank? || clean_title == SITE_NAME

    "#{clean_title} | #{SITE_NAME}"
  end

  def seo_description(description)
    seo_plain_text(description).presence || DEFAULT_DESCRIPTION
  end

  def seo_plain_text(value)
    CGI.unescapeHTML(strip_tags(value.to_s)).squish
  end

  def canonical_url(path = nil)
    target = path.presence || request.path
    SiteProfile.absolute_url(target)
  end

  def seo_image_url(image)
    selected_image = image.presence || DEFAULT_IMAGE
    return selected_image if selected_image.to_s.match?(%r{\Ahttps?://}i)

    SiteProfile.absolute_url(asset_path(selected_image))
  end

  def seo_time(value)
    ContentDate.parse(value)&.iso8601
  end

  def seo_person_reference
    {
      "@type" => "Person",
      "name" => SITE_AUTHOR,
      "url" => canonical_url(about_path)
    }
  end

  def seo_item_list_schema(items)
    item_elements = Array(items).filter_map do |item|
      title = seo_item_title(item)
      url = seo_item_url(item)
      next if title.blank? || url.blank?

      {
        "@type" => "ListItem",
        "name" => title,
        "url" => url
      }
    end

    return nil if item_elements.empty?

    {
      "@type" => "ItemList",
      "itemListElement" => item_elements.each_with_index.map { |item, index| item.merge("position" => index + 1) }
    }
  end

  def seo_item_title(item)
    if item.respond_to?(:[])
      seo_plain_text(item[:title].presence || item["title"].presence || item[:name].presence || item["name"].presence)
    else
      seo_plain_text(item)
    end
  end

  def seo_item_url(item)
    return nil unless item.respond_to?(:[])

    raw_url = item[:link].presence || item["link"].presence || item[:url].presence || item["url"].presence
    canonical_url(raw_url) if raw_url.present?
  end

  def seo_author_references(authors)
    ArticleAuthor.normalize(authors).map do |author|
      reference = {
        "@type" => "Person",
        "name" => author[:name]
      }
      reference["url"] = author[:url] if author[:url].present?
      reference
    end
  end

  def seo_author_names(authors)
    seo_author_references(authors).filter_map { |author| author["name"].presence }
  end

  def json_ld_tag(data)
    content_tag(
      :script,
      ERB::Util.json_escape(data.to_json).html_safe,
      type: "application/ld+json"
    )
  end
end
