require "test_helper"

class SitePresentationTest < ActionDispatch::IntegrationTest
  test "findings published together share one timeline entry that lists each of them" do
    repository = production_content_repository
    items = ContentIndex.new(repository: repository).all_items
    cves = repository.about_entries(ApplicationController::ABOUTME_CVES_PATH)
    batches = items.select { |item| item[:batch].present? }

    assert_operator batches.length, :>=, 2
    batches.each do |batch|
      assert_operator batch[:batch].length, :>=, 2
      assert_nil batch[:link], "a batch is not itself a destination"
      assert_equal batch[:batch].length, batch[:merged_item_ids].length
      batch[:batch].each do |entry|
        finding = cves.find { |cve| "/about##{cve.fetch('id')}" == entry[:url] }
        assert finding, "#{entry[:url]} is not a published CVE"
        assert_equal batch[:title], finding["title"]
        assert_equal finding["subtitle"], entry[:title]
        assert ContentVulnerabilityTag.cve?(entry[:identifier])
        assert_includes batch[:search_text], entry[:identifier].downcase
      end
    end
    listed = batches.sum { |batch| batch[:batch].length } + items.count { |item| item[:kind] == "cve" && item[:batch].blank? }
    assert_equal cves.length, listed, "every CVE appears exactly once"

    get timeline_path
    assert_response :success
    assert_select ".timeline-item .content-card-batch", batches.length
    batch = batches.first
    assert_select ".timeline-item[data-filter-kind='cve'] .content-card-batch" do
      assert_select "summary", text: "#{batch[:batch].length} CVEs published together"
      # The count reads like any card's description; the arrow is the filled one About cards have.
      assert_select "summary > .content-card-batch-label.timeline-meta", batches.length
      assert_select "summary > svg.profile-card-chevron[aria-hidden='true']", batches.length
      batch[:batch].each do |entry|
        assert_select "a.content-card-batch-link[href=?] .content-card-batch-id", entry[:url], text: entry[:identifier]
      end
    end
    card = css_select(".timeline-content").find { |node| node.at_css(".content-card-batch") }
    assert_nil card.at_css(".timeline-card-hitbox"), "the batch card must not be one large link over its list"
    assert_empty card.css(".timeline-tags .cve-badge"), "CVE identifiers are listed, not repeated as pills"
    assert_equal 1, card.text.scan("published together").length, "the count line is the disclosure itself, not repeated above it"
    assert_select "[data-filter-count='timeline']", text: "#{items.length} of #{items.length} items"
  end

  test "event pages and cards use one spelling of each competition and name their editions" do
    repository = production_content_repository
    get ctf_path
    assert_response :success
    repository.ctf_events.each do |event|
      posts = repository.ctf_posts_for_event(event[:slug])
      editions = posts.filter_map { |post| repository.ctf_event_year(post[:metadata])&.to_i }.minmax.uniq.join(" – ")
      assert_select "#ctf-event-#{event[:slug]} .ctf-name", text: event[:name]
      assert_select "#ctf-event-#{event[:slug]} .ctf-event-editions", text: editions
    end

    event = repository.ctf_events.find { |candidate| candidate[:name].match?(/ctf\z/i) }
    get "/ctf/#{event[:slug]}"
    assert_select "title", text: "#{event[:name]} writeups | #{SiteProfile.handle}"
    assert_select "h1", text: event[:name]
    assert_no_match(/CTF CTF/i, response.body)

    plain = repository.ctf_events.find { |candidate| !candidate[:name].match?(/ctf\z/i) }
    get "/ctf/#{plain[:slug]}"
    assert_select "title", text: "#{plain[:name]} CTF writeups | #{SiteProfile.handle}"
  end

  test "severity reads the same on About and the timeline" do
    get about_path
    about = css_select(".aboutme-card-tag.severity-badge .content-tag-label").map(&:text).uniq
    get timeline_path
    timeline = css_select(".content-card-batch-severity .content-tag-label, .timeline-tags .severity-badge .content-tag-label").map(&:text).uniq

    assert_includes about, "Medium"
    assert_empty (about + timeline) & [ "Moderate" ]
    assert_equal about.sort, timeline.sort
  end

  test "related reading shares topics first and never includes the article itself" do
    repository = fixture_content_repository
    post = repository.ctf_post("democtf", "space-writeup")
    related = repository.related_posts(post)

    assert_includes 1..2, related.length
    assert_not_includes related.map { |item| item[:link] }, post[:link]
    shared = ->(item) { (Array(item[:categories]).map(&:downcase) & Array(post[:categories]).map(&:downcase)).length }
    assert_equal related.map(&shared), related.map(&shared).sort.reverse, "posts sharing more topics come first"
    assert_equal related, repository.related_posts(post), "the choice is stable"
  end

  test "the search dialog explains itself without suggesting searches" do
    [ root_path, "/definitely-missing" ].each do |path|
      get path
      assert_select "dialog#site-search-dialog [data-site-search-hints]" do
        assert_select "p", text: /Searches every post, writeup, CVE, talk and timeline entry/
        assert_select "kbd", minimum: 3
        assert_select "button", 0
      end
    end
  end

  test "list filters offer the full-text search for what they cannot see" do
    [ blog_path, ctf_path, timeline_path ].each do |path|
      get path
      assert_select ".content-filter-state button[data-filter-full-text][hidden]", 1
    end
  end
end
