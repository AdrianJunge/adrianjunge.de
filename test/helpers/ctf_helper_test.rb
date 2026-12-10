require "test_helper"

class CtfHelperTest < ActionView::TestCase
  def content_repository
    @content_repository ||= fixture_content_repository
  end

  test "writeup cards render complete descriptions" do
    description = "A" * 220 + " complete ending"

    render inline: "<%= render_writeup_card('Example', '/ctf/demo/Example', info) %>", locals: {
      info: {
        "title" => "Example",
        "description" => description,
        "categories" => [ "Web" ],
        "published" => "2026-01-01"
      }
    }

    assert_equal description, css_select(".blog-post-description").first.text
    assert_select ".blog-post-authors", 0
  end

  test "writeup cards can link a section icon to the CTF index" do
    render inline: "<%= render_writeup_card('Example', '/ctf/demo/Example', info, show_section_icon: true) %>", locals: {
      info: {
        "title" => "Example",
        "description" => "A CTF writeup.",
        "categories" => [ "Web" ],
        "published" => "2026-01-01"
      }
    }

    assert_select ".writeup-post-card.content-card-with-section-link"
    assert_select "a.content-card-section-link.content-card-section-link-ctf[href='/ctf'][data-content-section='ctf'][aria-label='Browse CTF writeups'][title='Browse CTF writeups']" do
      assert_select "img.content-card-section-icon[src*='task-bar/flag'][alt=''][aria-hidden='true']", 1
    end
  end

  test "content filter chips render shared severity classes" do
    render inline: "<%= content_filter_chip('High', scope: 'timeline', severity_key: 'High') %>"

    assert_select "button.content-tag.content-tag-filter.content-tag-action.filter-chip.severity-badge.severity-badge-high.aboutme-severity-high.severity-badge-filter[data-filter-tag='severity:high'] .content-tag-label", text: "High"
    assert_select "button.filter-chip[data-filter-tag='severity:high'] .content-tag-arrow", 0
  end

  test "content filter chips auto render CVE and CWE classes" do
    render inline: <<~ERB
      <%= content_filter_chip('CVE-2099-1234', scope: 'timeline') %>
      <%= content_filter_chip('CWE-284', scope: 'timeline') %>
    ERB

    assert_select "button.filter-chip.cve-badge.cve-badge-filter[data-filter-tag='CVE-2099-1234'] .content-tag-label", text: "CVE-2099-1234"
    assert_select "button.filter-chip.cwe-badge.cwe-badge-filter[data-filter-tag='CWE-284'] .content-tag-label", text: "CWE-284"
  end

  test "content card tags auto style recognized category and severity labels" do
    render inline: <<~ERB
      <%= content_card_tag('Privilege Escalation', default_scope: 'blogs', default_interactive: true) %>
      <%= content_card_tag('High', default_scope: 'timeline', default_interactive: true) %>
      <%= content_card_tag('CVE-2099-1234', default_scope: 'timeline', default_interactive: true) %>
      <%= content_card_tag('CWE-284', default_scope: 'timeline', default_interactive: true) %>
    ERB

    assert_select "button.filter-chip.category-badge.category-badge-privesc.category-badge-filter[data-filter-tag='Privilege Escalation'] .content-tag-label", text: "Privilege Escalation"
    assert_select "button.filter-chip.severity-badge.severity-badge-high.aboutme-severity-high.severity-badge-filter[data-filter-tag='severity:high'] .content-tag-label", text: "High"
    assert_select "a.cve-badge[href='https://www.cve.org/CVERecord?id=CVE-2099-1234'] .content-tag-label", text: "CVE-2099-1234"
    assert_select "a.cwe-badge[href='https://cwe.mitre.org/data/definitions/284.html'] .content-tag-label", text: "CWE-284"
  end

  test "writeup cards support multiple authors with independent urls" do
    render inline: "<%= render_writeup_card('Example', '/ctf/demo/Example', info) %>", locals: {
      info: {
        "title" => "Example",
        "description" => "A writeup with multiple challenge authors.",
        "categories" => [ "Web" ],
        "published" => "2026-01-01",
        "reading_time_label" => "4 min read",
        "authors" => [
          { "name" => "External Author", "url" => "https://example.com" },
          { "name" => "Local Author", "url" => "/about" },
          { "name" => "No Link", "url" => "" }
        ]
      }
    }

    assert_select ".blog-post-title + .blog-post-authors .content-author-list", text: "External Author, Local Author, No Link"
    assert_select ".blog-post-authors + .blog-post-meta", 1
    assert_select ".blog-post-reading-time", text: "4 min read"
    assert_select ".blog-post-author-link[href=?][target=?][rel=?]", "https://example.com", "_blank", "noopener noreferrer", text: "External Author"
    assert_select ".blog-post-author-link[href=?]", "/about", text: "Local Author"
    assert_select ".blog-post-author-name", text: "No Link"
  end

  test "challenge authors omit missing and placeholder names while retaining known contributors" do
    [ {}, { "author" => "" }, { "author" => " Unknown author " }, { "authors" => [ "unknown", { "name" => " " } ] } ].each do |metadata|
      assert_empty writeup_authors(metadata)
    end

    assert_equal [ { name: "nrg", url: "https://example.com/nrg" }, { name: "the_moon_guy", url: nil } ],
                 writeup_authors("authors" => [ { "name" => " nrg ", "url" => "https://example.com/nrg" }, "Unknown author", "the_moon_guy" ])
    assert_equal [ { name: "nrg", url: nil }, { name: "the_moon_guy", url: nil } ],
                 writeup_authors("author" => "nrg, unknown, the_moon_guy")
  end

  test "writeup cards render optional solve counts and points next to reading time" do
    render inline: "<%= render_writeup_card('Example', '/ctf/demo/Example', info) %>", locals: {
      info: {
        "title" => "Example",
        "description" => "A writeup with solve metadata.",
        "categories" => [ "Web" ],
        "published" => "2026-01-01",
        "reading_time_label" => "4 min read",
        "solves" => 7,
        "points" => 405
      }
    }

    assert_select ".blog-post-challenge-stats", text: "7 solves / 405 points"
    row = css_select(".blog-post-date").first
    assert_equal [ "1 Jan 2026", "4 min read", "7 solves / 405 points" ], row.css("> .content-card-fact").map { |fact| fact.text.squish }
    # Between two facts: one space for the stylesheet to paint a dot on, and no other whitespace.
    assert_equal [ " ", " " ], row.css("> .content-card-meta-separator[aria-hidden='true']").map(&:text)
    assert_equal 5, row.children.length
    assert_select ".writeup-post-card h2.blog-post-title", text: "Example"
    assert_select ".writeup-post-card time[datetime='2026-01-01']", text: "1 Jan 2026"
    assert_equal "1 solve", writeup_solve_count_label("solve_count" => "1")
    assert_equal "1 point", writeup_points_label("points" => "1")
    assert_equal "1 solve / 1 point", writeup_challenge_stats_label("solve_count" => "1", "points" => "1")
    assert_equal "0 solves", writeup_solve_count_label("solves" => "0")
    assert_equal "0 solves / 500 points", writeup_challenge_stats_label("solves" => "0", "points" => "500")
    assert_nil writeup_points_label("points" => "0")
  end

  test "writeup event urls prefer top-level metadata" do
    assert_equal "https://event.example/2026",
                 writeup_event_url(
                   {
                     "event_url" => "https://event.example/2026",
                     "ctf_event_url" => "https://collection.example/"
                   },
                   fallback: "https://fallback.example/"
                 )

    assert_equal "https://authored.example/ctf",
                 writeup_event_url(
                   {
                     "optional" => {
                       "authored_challenge" => {
                         "event_url" => "https://authored.example/ctf"
                       }
                     }
                   },
                   fallback: "https://fallback.example/"
                 )
  end

  test "writeup cards render contest win badge from metadata" do
    render inline: "<%= render_writeup_card('Winner', '/ctf/demo/Winner', info) %>", locals: {
      info: {
        "title" => "Winner",
        "description" => "A winning writeup.",
        "categories" => [ "Web" ],
        "published" => "2026-01-01",
        "writeup_winner" => {
          "label" => "Contest win",
          "proof_url" => "/ctf/certifications/example.pdf"
        }
      }
    }

    assert_select ".blog-post-meta-row > button.writeup-winner-badge:first-child[data-filter-tag=?]", "Writeup winner", text: /Contest win/
    assert_select ".blog-post-meta-row > a.writeup-winner-badge", 0
    assert_select ".writeup-winner-icon", 0
    assert_select ".blog-post-card[data-filter-tags*='Writeup winner']"
    assert_select ".blog-post-card[data-filter-tags*='Contest win']", false
  end

  test "non-interactive writeup cards link shiny badges instead of rendering static filter chips" do
    render inline: "<%= render_writeup_card('Winner', '/ctf/demo/Winner', info, interactive_tags: false) %>", locals: {
      info: {
        "title" => "Winner",
        "description" => "A winning authored writeup.",
        "categories" => [ "Web" ],
        "published" => "2026-01-01",
        "event_url" => "https://example.com/ctf",
        "writeup_winner" => {
          "label" => "Contest win",
          "proof_url" => "https://example.com/proof"
        },
        "optional" => {
          "authored_challenge" => {
            "event" => "DemoCTF 2026"
          }
        }
      }
    }

    assert_select ".blog-post-meta-row > a.writeup-winner-badge[href='https://example.com/proof'][target='_blank'][rel='noopener noreferrer']", text: /Contest win/
    assert_select ".blog-post-meta-row > a.authored-challenge-badge[href='https://example.com/ctf'][target='_blank'][rel='noopener noreferrer']", text: /Authored challenge/
    assert_select ".blog-post-meta-row > a.writeup-winner-badge.content-tag-link.content-tag-action .content-tag-chevron", 1
    assert_select ".blog-post-meta-row > a.authored-challenge-badge.content-tag-link.content-tag-action .content-tag-chevron", 1
    assert_select ".blog-post-meta-row > button.writeup-winner-badge", false
    assert_select ".blog-post-meta-row > button.authored-challenge-badge", false
    assert_select ".blog-post-meta-row > a.filter-chip.content-tag-timeline-link[href=?]", "/timeline?tag=Web", text: "Web"
    assert_select ".blog-post-meta-row > a.filter-chip.content-tag-timeline-link[href=?]:not([target])", "/timeline?tag=Web"
    assert_select ".blog-post-meta-row > .filter-chip.blog-post-static-chip", false
  end

  test "non-interactive writeup cards can send recognition badges to timeline filters" do
    render inline: "<%= render_writeup_card('Winner', '/ctf/demo/Winner', info, interactive_tags: false, external_recognition_links: false) %>", locals: {
      info: {
        "title" => "Winner",
        "description" => "A winning authored writeup.",
        "categories" => [ "Web" ],
        "published" => "2026-01-01",
        "event_url" => "https://example.com/ctf",
        "writeup_winner" => {
          "label" => "Best writeup",
          "proof_url" => "https://example.com/proof"
        },
        "optional" => {
          "authored_challenge" => {
            "event" => "DemoCTF 2026"
          }
        }
      }
    }

    assert_select ".blog-post-meta-row > a.writeup-winner-badge.content-tag-timeline-link[href='/timeline?tag=Writeup+winner']:not([target])[rel='noopener']",
                  text: /Best writeup/
    assert_select ".blog-post-meta-row > a.authored-challenge-badge.content-tag-timeline-link[href='/timeline?tag=Authored+challenge']:not([target])[rel='noopener']",
                  text: /Authored challenge/
    assert_select ".blog-post-meta-row > a.writeup-winner-badge[href='https://example.com/proof']", false
    assert_select ".blog-post-meta-row > a.authored-challenge-badge[href='https://example.com/ctf']", false
    assert_select ".blog-post-meta-row > a.writeup-winner-badge .content-tag-arrow", false
    assert_select ".blog-post-meta-row > a.authored-challenge-badge .content-tag-arrow", false
  end

  test "writeup cards render authored challenge badge from optional metadata" do
    render inline: "<%= render_writeup_card('Authored', '/ctf/demo/Authored', info) %>", locals: {
      info: {
        "title" => "Authored",
        "description" => "A challenge I authored.",
        "categories" => [ "Web" ],
        "published" => "2026-01-01",
        "optional" => {
          "authored_challenge" => {
            "event" => "DemoCTF 2026",
            "event_url" => "https://ctftime.org/event/demo"
          }
        }
      }
    }

    assert_select ".blog-post-meta-row > button.authored-challenge-badge:first-child[data-filter-tag=?]", "Authored challenge", text: /Authored challenge/
    assert_select ".blog-post-meta-row > a.authored-challenge-badge", 0
    assert_select ".authored-challenge-icon", 0
    assert_select ".blog-post-card[data-filter-tags*='Authored challenge']"
  end

  test "writeup cards render filterable difficulty metadata" do
    render inline: "<%= render_writeup_card('Difficulty', '/ctf/demo/Difficulty', info) %>", locals: {
      info: {
        "title" => "Difficulty",
        "description" => "A writeup with a challenge difficulty.",
        "categories" => [ "Web" ],
        "difficulty" => "Hard",
        "published" => "2026-01-01"
      }
    }

    assert_select ".blog-post-meta-row > button.difficulty-badge.content-tag-filter.content-tag-action.difficulty-badge-hard.difficulty-badge-filter[data-filter-tag='difficulty:hard'] .content-tag-label", text: "Hard"
    assert_select ".blog-post-meta-row > button.difficulty-badge[data-filter-tag='difficulty:hard'] .content-tag-arrow", 0
    assert_select ".blog-post-card[data-filter-text*='Hard']"
    assert_select ".blog-post-card[data-filter-tags*='difficulty:hard']"
    assert_select ".blog-post-meta-row > button.category-badge.category-badge-web.category-badge-filter[data-filter-tag='Web'] .content-tag-label", text: "Web"
  end

  test "writeup cards render colorful category badges after difficulty" do
    render inline: "<%= render_writeup_card('Categories', '/ctf/demo/Categories', info) %>", locals: {
      info: {
        "title" => "Categories",
        "description" => "A writeup with multiple categories.",
        "categories" => [ "Pwn", "Crypto" ],
        "difficulty" => "Medium",
        "published" => "2026-01-01"
      }
    }

    assert_select ".blog-post-meta-row > button.difficulty-badge:first-child .content-tag-label", text: "Medium"
    assert_select ".blog-post-meta-row > button.category-badge.category-badge-pwn.category-badge-filter[data-filter-tag='Pwn'] .content-tag-label", text: "Pwn"
    assert_select ".blog-post-meta-row > button.category-badge.category-badge-crypto.category-badge-filter[data-filter-tag='Crypto'] .content-tag-label", text: "Crypto"
    assert_select ".writeup-post-card-logo .category-split-icon[data-category-count='2'][role='img'][aria-label='Pwn and Crypto categories']"
    assert_select ".category-split-icon-slice[data-category='pwn'][style*='--category-index: 0; --category-count: 2; --category-clip: polygon(50% 50%'] .category-split-icon-image[src*='ctf/categories/pwn-']"
    assert_select ".category-split-icon-slice[data-category='crypto'][style*='--category-index: 1; --category-count: 2; --category-clip: polygon(50% 50%'] .category-split-icon-image[src*='ctf/categories/crypto-']"
    assert_select ".category-split-icon-divider[data-boundary]", 2
  end

  test "writeup cards split category icons into equal thirds for three categories" do
    render inline: "<%= render_writeup_card('Categories', '/ctf/demo/Categories', info) %>", locals: {
      info: {
        "title" => "Categories",
        "description" => "A writeup with three categories.",
        "categories" => [ "Web", "Pwn", "Crypto" ],
        "difficulty" => "Hard",
        "published" => "2026-01-01"
      }
    }

    assert_select ".writeup-post-card-logo .category-split-icon[data-category-count='3'][aria-label='Web, Pwn, and Crypto categories']"
    assert_select ".category-split-icon-slice", 3
    assert_select ".category-split-icon-slice[data-category='web'][style*='--category-index: 0; --category-count: 3; --category-clip: polygon(50% 50%'] .category-split-icon-image[src*='ctf/categories/web-']"
    assert_select ".category-split-icon-slice[data-category='pwn'][style*='--category-index: 1; --category-count: 3; --category-clip: polygon(50% 50%'] .category-split-icon-image[src*='ctf/categories/pwn-']"
    assert_select ".category-split-icon-slice[data-category='crypto'][style*='--category-index: 2; --category-count: 3; --category-clip: polygon(50% 50%'] .category-split-icon-image[src*='ctf/categories/crypto-']"
    assert_select ".category-split-icon-divider", 3
  end

  test "single category writeup cards keep the existing category icon" do
    render inline: "<%= render_writeup_card('Single', '/ctf/demo/Single', info) %>", locals: {
      info: {
        "title" => "Single",
        "description" => "A writeup with one category.",
        "categories" => [ "Web" ],
        "published" => "2026-01-01"
      }
    }

    assert_select ".writeup-post-card-logo .category-split-icon", false
    assert_select ".writeup-post-card-logo img.blog-logo[src*='ctf/categories/web-'][alt='Web category']"
  end

  test "category icons use normalized aliases for dotnet" do
    html = get_category_svg(".NET")

    assert_includes html, "ctf/categories/dotnet"
    assert_includes html, ".NET category"
    refute_includes html, CtfHelper::DEFAULT_CATEGORY_ICON
  end

  test "writeup cards render optional hint counts without making them filters" do
    render inline: "<%= render_writeup_card('Hints', '/ctf/demo/Hints', info) %>", locals: {
      info: {
        "title" => "Hints",
        "description" => "A writeup with hints.",
        "categories" => [ "Web" ],
        "difficulty" => "Easy",
        "published" => "2026-01-01",
        "optional" => {
          "hints" => [
            "Look at `parse_url` first.",
            "The second redirect matters."
          ]
        }
      }
    }

    assert_select ".blog-post-meta-row > span.writeup-hints-chip", text: /2 hints/
    assert_select ".blog-post-meta-row > button.writeup-hints-chip", false
    assert_select ".blog-post-card[data-filter-tags*='hint']", false
  end

  test "ctf event year stays separate from published year" do
    assert_equal "2025", writeup_ctf_year("ctf_year" => "2025", "published" => "2026-01-01")
    assert_equal 2026, writeup_year("ctf_year" => "2025", "published" => "2026-01-01")
    assert_equal "2024", writeup_ctf_year("year" => "2024", "published" => "2026-01-01")
  end

  test "article hints remain readable until the blur control is enhanced" do
    render inline: "<%= render_writeup_hints(info) %>", locals: {
      info: {
        "optional" => {
          "hints" => [
            "Look at `in_array`.",
            "Use the `__toString` gadget."
          ]
        }
      }
    }

    assert_select "details.writeup-hints", false
    assert_select "section.writeup-hints.writeup-hints-spoilers"
    assert_select "section.writeup-hints > h2.writeup-hints-heading:first-child", text: "Hints"
    assert_select "section.writeup-hints > h2 + ol.writeup-hints-list"
    assert_no_match(/\d+ hints?/, css_select("section.writeup-hints").first.text, "readers can count the hints themselves")
    assert_select "ol.writeup-hints-list li.writeup-hint-spoiler", 2
    assert_select ".writeup-hint-spoiler-content[inert], .writeup-hint-spoiler-content[aria-hidden='true']", false
    assert_select ".writeup-hint-spoiler-content code", text: "in_array"
    assert_select "button.writeup-hint-unhide[data-hint-spoiler-reveal='true'][hidden]", text: "Expose"
  end

  test "article difficulty badge falls back when metadata is omitted" do
    render inline: "<%= render_writeup_difficulty_badge(info, context: :article) %>", locals: {
      info: {
        "title" => "Unknown",
        "categories" => [ "Web" ]
      }
    }

    assert_select "a.difficulty-badge.difficulty-badge-unknown.difficulty-badge-article.content-tag-timeline-link[href=?]",
                  "/timeline?tag=difficulty%3Aunknown",
                  text: "unknown difficulty"
  end

  test "article category badges link to timeline filters" do
    render inline: "<%= safe_join(render_writeup_category_badges(info, context: :article)) %>", locals: {
      info: {
        "categories" => [ "Web", "Privilege Escalation" ]
      }
    }

    assert_select "a.category-badge.category-badge-web.category-badge-article.content-tag-timeline-link[href=?]", "/timeline?tag=Web", text: "Web"
    assert_select "a.category-badge.category-badge-privesc.category-badge-article.content-tag-timeline-link[href=?]", "/timeline?tag=Privilege+Escalation", text: "Privilege Escalation"
    assert_select ".category-badge[data-filter-tag]", false
  end

  test "writeup cards can render ctf organizer logos" do
    render inline: "<%= render_writeup_card('Logo', '/ctf/demo/Logo', info, logo: 'task-bar/flag.svg') %>", locals: {
      info: {
        "title" => "Logo",
        "description" => "A writeup with a CTF logo.",
        "categories" => [ "Web" ],
        "published" => "2026-01-01"
      }
    }

    assert_select ".writeup-post-card-logo img.blog-logo[alt='Logo Logo']"
    assert_select ".writeup-post-card-logo svg", false
  end

  test "category icons are selected by basename and alphabetic filename" do
    Dir.mktmpdir do |directory|
      icon_directory = Pathname(directory)
      png_path = icon_directory.join("temporary-category-icon.png")
      svg_path = icon_directory.join("temporary-category-icon.svg")
      png_path.binwrite("placeholder")
      svg_path.write("<svg></svg>")
      define_singleton_method(:category_icon_directory) { icon_directory }

      assert_equal png_path, category_icon_path("Temporary-Category-Icon")
    end
  end
end
