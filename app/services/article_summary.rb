# A one-or-two sentence description of what an article covers, for search
# engines, link previews and feeds. A writeup's challenge prompt is the
# organisers' teaser, not a summary; its TL;DR says what was actually done.
module ArticleSummary
  LIMIT = 200
  SECTION = /^\#{1,6}[ \t]*TL;?DR[^\n]*\n(.*?)(?=^\#{1,6}[ \t]|\z)/im
  PREFERRED = /\A(?:Vulnerability|Exploitation)\b/i

  module_function

  def from_markdown(body)
    section = body.to_s[SECTION, 1]
    return if section.blank?

    points = section.lines.map { |line| plain_text(line) }.reject(&:blank?)
    selected = points.select { |point| point.match?(PREFERRED) }.presence || points
    summary = selected.map { |point| point.match?(/[.!?:]\z/) ? point : "#{point}." }.join(" ")
    summary.truncate(LIMIT, separator: " ", omission: "…").presence
  end

  def plain_text(markdown)
    markdown.strip
            .sub(/\A(?:[-*+]|\d+\.)\s+/, "")
            .gsub(/!\[[^\]]*\]\([^)]*\)/, "")
            .gsub(/\[([^\]]+)\]\([^)]*\)/, '\1')
            .gsub(/[*_`]+/, "")
            .squish
  end
end
