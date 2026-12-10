module ApplicationHelper
  def upcoming_date?(value, today: Date.current)
    return false if value.blank?

    date = ContentDate.parse(value)&.to_date
    date.present? && date > today
  rescue ArgumentError, TypeError
    false
  end

  def content_upcoming_badge(class_name: nil)
    content_tag(
      :span,
      "Upcoming",
      class: [ "content-upcoming-badge", class_name ].compact.join(" ")
    )
  end

  def timeline_filter_path(tag: nil, tags: nil, q: nil, year: nil)
    tag_values = Array(tags.presence || tag).compact.map(&:to_s).map(&:strip).reject(&:blank?)
    params = {}
    params[:q] = q.to_s.strip if q.present?
    params[:year] = year.to_s.strip if year.present?
    canonical_tags = tag_values.map { |tag_value| ContentTagTaxonomy.canonical_value(tag_value) }
    params[:tag] = canonical_tags.first if canonical_tags.one?
    params[:tags] = canonical_tags.join("|") if canonical_tags.many?

    timeline_path(params)
  end

  def parent_path
    current_path = request.path.chomp("/")
    return nil if current_path.blank?

    parent = File.dirname(current_path)
    # An unknown nested path has no page above it either: climb to one that exists.
    parent = File.dirname(parent) until parent == "/" || @error_content.nil? || navigable_path?(parent)
    parent
  end

  # CSP sources for the inline scripts javascript_importmap_tags emits: the import
  # map (index 0) and the entry import, which must stay inline to run after it.
  def importmap_csp_sources
    [ Rails.application.importmap.to_json(resolver: self), %(import "application") ].map do |script|
      "'sha256-#{Digest::SHA256.base64digest(script)}'"
    end
  end

  def article_parent_label
    @ctf_name.present? ? "#{@ctf_name} writeups" : "All blog posts"
  end

  private

  def navigable_path?(path)
    route = Rails.application.routes.recognize_path(path)
    return false if route[:controller] == "errors"
    return content_repository.ctf_event(route[:which]).present? if route.values_at(:controller, :action) == %w[ctf which]

    true
  rescue ActionController::RoutingError
    false
  end
end
