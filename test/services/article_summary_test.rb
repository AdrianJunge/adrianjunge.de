require "test_helper"

class ArticleSummaryTest < ActiveSupport::TestCase
  test "a TL;DR list becomes one plain sentence per point, preferring what was wrong and how it was used" do
    body = <<~MARKDOWN
      # TL;DR

      - **Challenge Setup:** A small [Flask](https://example.com) app unpacks uploads.
      - **Vulnerability:** The `tarfile` module follows `../` in member names
      - **Exploitation:** Overwriting a template gives **RCE**.

      # Introduction

      Not part of the summary.
    MARKDOWN

    assert_equal "Vulnerability: The tarfile module follows ../ in member names. Exploitation: Overwriting a template gives RCE.",
                 ArticleSummary.from_markdown(body)
  end

  test "any TL;DR text is used when it has no such points, and long ones end at a word" do
    assert_equal "A short recap.", ArticleSummary.from_markdown("## TLDR\n\nA short recap.\n\n## Next\n\nMore.")

    summary = ArticleSummary.from_markdown("# TL;DR\n\n#{'word ' * 100}")
    assert_operator summary.length, :<=, ArticleSummary::LIMIT
    assert summary.end_with?("word…"), summary
  end

  test "articles without a TL;DR have no derived summary" do
    assert_nil ArticleSummary.from_markdown("# Introduction\n\nText.")
    assert_nil ArticleSummary.from_markdown("# TL;DR\n\n# Introduction\n\nText.")
    assert_nil ArticleSummary.from_markdown(nil)
  end

  test "a writeup is described by its own summary, then its TL;DR, then the challenge prompt" do
    metadata = { "description" => "Organisers' teaser." }
    tldr = "# TL;DR\n\n- **Vulnerability:** An overflow.\n"

    assert_equal "Vulnerability: An overflow.", ContentPost.summary_for("ctf", metadata, tldr)
    assert_equal "Organisers' teaser.", ContentPost.summary_for("ctf", metadata, "# Intro\n\nText.")
    assert_equal "Mine.", ContentPost.summary_for("ctf", metadata.merge("reader_summary" => "Mine."), tldr)
    assert_equal "Organisers' teaser.", ContentPost.summary_for("blog", metadata, tldr), "a blog post keeps its written description"
  end
end
