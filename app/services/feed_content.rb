# The full text of an article for feed readers: the page's rendered Markdown
# reduced to plain, portable HTML. Readers strip scripts and styles and resolve
# nothing relative, so controls are dropped and every address is absolute.
class FeedContent
  include MarkdownHelper

  CACHE = ActiveSupport::Cache::MemoryStore.new(size: 8.megabytes)
  VERSION = "1".freeze
  TAGS = %w[p br hr strong em del sup sub a code pre img figure figcaption blockquote
            h2 h3 h4 h5 h6 ul ol li table thead tbody tr th td].freeze
  ATTRIBUTES = %w[href src alt title width height].freeze

  def self.html(post)
    key = [ VERSION, MarkdownHelper::RENDER_VERSION, ContentImageHelper.manifest_version, post[:link], Digest::SHA256.hexdigest(post[:body].to_s) ]
    CACHE.fetch(key) { new.html(post) }
  end

  def html(post)
    # Equations stay as TeX source: their typeset form relies on the page's stylesheet.
    fragment = Nokogiri::HTML.fragment(render_markdown(post[:body], parsed: true))
    fragment.css(".code-tools, .copy-status, .code-expand, button, script, style").remove
    fragment.css(".code-block").each do |block|
      pre = Nokogiri::XML::Node.new("pre", fragment.document)
      code = Nokogiri::XML::Node.new("code", fragment.document)
      code.content = block.at_css("code")&.text.to_s
      pre.add_child(code)
      block.replace(pre)
    end
    # Heading anchors are empty targets for the page's table of contents.
    fragment.css("a[id]:not([href])").remove
    fragment.css("[href], [src]").each do |node|
      %w[href src].each do |attribute|
        node[attribute] = absolute(node[attribute], post[:link]) if node[attribute]
      end
    end
    content = fragment.at_css(".markdown-content")&.inner_html.to_s
    ActionController::Base.helpers.sanitize(content, tags: TAGS, attributes: ATTRIBUTES).to_s.strip
  end

  private

  def absolute(address, article_path)
    return SiteProfile.absolute_url("#{article_path}#{address}") if address.start_with?("#")
    return SiteProfile.absolute_url(address) if address.start_with?("/") && !address.start_with?("//")

    address
  end
end
