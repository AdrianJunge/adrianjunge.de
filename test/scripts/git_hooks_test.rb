require "test_helper"
require "yaml"

# The hooks are only run by Git on the author's machine; this keeps their
# definitions pointing at commands and files that exist.
class GitHooksTest < ActiveSupport::TestCase
  setup do
    @hooks = YAML.safe_load_file(Rails.root.join(".overcommit.yml")).fetch("PreCommit")
  end

  test "pre-commit hooks that run a project command name one that exists" do
    commands = @hooks.select { |_name, hook| hook["enabled"] && hook["command"] }
    assert_equal %w[ContentValidate GeneratedFiles RunTests], commands.keys.sort
    commands.each do |name, hook|
      executable = hook.fetch("command").first
      next unless executable.include?("/")

      assert File.executable?(Rails.root.join(executable)), "#{name} runs #{executable}, which is missing or not executable"
    end
    assert_equal [ "bin/generate", "--check" ], @hooks.dig("GeneratedFiles", "command"), "a hook never rewrites files"
  end

  test "changes to anything a generated file is built from are checked before they are committed" do
    sources = [
      "app/assets/blog/posts/climbing-stairs.md", "app/assets/ctf/writeups/cscg/KDF dream.md", "app/assets/ctf/ctfs.json",
      "app/assets/images/blog/posts/example/screenshot.png", "content/images/originals/ctf/example.png",
      "config/math.json", "config/image_variants.json", "config/image_sources.sha256",
      "scripts/images/export.py", "scripts/images/requirements.txt", "scripts/math/render.mjs", "scripts/update_wkd.rb",
      "app/services/math_typesetter.rb", "package-lock.json", "bin/generate",
      "public#{SiteProfile.pgp_path}", "public/.well-known/openpgpkey/policy"
    ]
    sources.each { |path| assert runs?("GeneratedFiles", path), "#{path} must trigger the generated-files check" }
    [ "app/javascript/blog.js", "app/views/blog/show.html.erb", "README.md", "test/test_helper.rb" ].each do |path|
      refute runs?("GeneratedFiles", path), "#{path} needs no generated-files check"
    end

    [ "app/assets/blog/posts/climbing-stairs.md", "app/assets/aboutme/cves.json", "config/math.json" ].each do |path|
      assert runs?("ContentValidate", path), "#{path} must be validated"
    end
  end

  test "every generator the hook checks is one bin/generate can rebuild" do
    script = Rails.root.join("bin/generate").read
    %w[math:render math:check scripts/images/export.py --quick-check --if-changed scripts/update_wkd.rb tailwindcss:build].each do |step|
      assert_includes script, step
    end
    assert_match(/^  task check: :environment do$/, Rails.root.join("lib/tasks/math.rake").read)
  end

  private

  def runs?(hook, path)
    @hooks.fetch(hook).fetch("include").any? { |pattern| Overcommit::Utils.matches_path?(pattern, path) }
  end
end
