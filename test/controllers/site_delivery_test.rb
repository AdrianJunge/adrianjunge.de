require "test_helper"

class SiteDeliveryTest < ActionDispatch::IntegrationTest
  test "pages set no cookie and allow exactly their own inline import map and entry script" do
    [ root_path, about_path, timeline_path, "/blog/climbing-stairs", "/definitely-missing" ].each do |path|
      get path

      assert_nil response.headers["Set-Cookie"], "#{path} set a cookie"
      policy = response.headers.fetch("Content-Security-Policy")
      assert_includes policy, "default-src 'self'"
      assert_includes policy, "object-src 'none'"
      assert_includes policy, "frame-ancestors 'none'"
      assert_no_match(/script-src[^;]*unsafe-inline/, policy)
      assert_no_match(%r{https?://}, policy, "#{path} allows a third-party origin")

      executable = css_select("script").reject { |script| script["src"] || script["type"] == "application/ld+json" }
      assert_equal %w[importmap module], executable.map { |script| script["type"] }, "#{path} has unexpected inline scripts"
      executable.each do |script|
        assert_includes policy, "'sha256-#{Digest::SHA256.base64digest(script.children.to_s)}'", "#{path}: inline script hash is not allowed"
      end
      assert_select "meta[name=csrf-token]", 0
    end
  end

  test "open tabs can request the current import map without a cached response" do
    get root_path
    imports = JSON.parse(css_select('script[type="importmap"]').first.text)

    get "/importmap.json"
    assert_response :success
    assert_includes response.headers.fetch("Cache-Control"), "no-store"
    assert_equal imports, response.parsed_body
  end

  test "repeat visits can be answered from the browser cache" do
    get about_path
    etag = response.headers.fetch("ETag")

    get about_path, headers: { "If-None-Match" => etag }
    assert_response :not_modified
  end

  test "icons cover legacy, vector and touch requests" do
    get root_path

    assert_select "link[rel=icon][href='/favicon.ico']", 1
    assert_select "link[rel=icon][type='image/svg+xml'][href*='favicon']", 1
    assert_select "link[rel='apple-touch-icon'][href='/apple-touch-icon.png']", 1
    %w[favicon.ico apple-touch-icon.png].each { |file| assert_path_exists Rails.public_path.join(file) }
  end

  test "the www alias redirects to the canonical origin and keeps the request" do
    host! "www.#{URI(SiteProfile.origin).host}"

    get "/blog/joomla-sqli?utm=1"
    assert_redirected_to "#{SiteProfile.origin}/blog/joomla-sqli?utm=1"
    assert_response :moved_permanently

    post "/anything"
    assert_redirected_to "#{SiteProfile.origin}/anything"
  end

  test "requests other than GET reach the same pages without a forgery error" do
    post "/definitely-missing"
    assert_response :not_found
    assert_select "main.error-page"
  end

  test "an error page links back to the nearest page that exists" do
    {
      "/foo/bar/baz" => "/",
      "/ctf/cscg/not-a-writeup" => "/ctf/cscg",
      "/ctf/not-an-event/anything" => "/ctf",
      "/blog/not-a-post" => "/blog",
      "/missing" => "/"
    }.each do |path, parent|
      get path

      assert_response :not_found
      assert_select "nav[aria-label='Up one level'] a.back-button-floating[href=?]", parent, { count: 1 }, "wrong back target for #{path}"
    end
  end
end
