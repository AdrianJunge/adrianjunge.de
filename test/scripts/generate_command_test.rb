require "test_helper"
require "fileutils"
require "open3"
require "tmpdir"

class GenerateCommandTest < ActiveSupport::TestCase
  setup do
    @temporary = Dir.mktmpdir("generate-command-")
    @repository = File.join(@temporary, "repository")
    @executables = File.join(@temporary, "executables")
    @log = File.join(@temporary, "commands.jsonl")
    FileUtils.mkdir_p([ @executables, File.join(@repository, "bin") ])
    FileUtils.cp(Rails.root.join("bin/generate"), File.join(@repository, "bin/generate"))
    [ "python3", "gpg" ].each { |name| write_stub(File.join(@executables, name)) }
    [ "bin/rails", "scripts/update_wkd.rb" ].each { |path| write_stub(File.join(@repository, path)) }
  end

  teardown do
    FileUtils.remove_entry(@temporary) if @temporary
  end

  test "rebuilds equations, changed images and CSS, and leaves a current key directory alone" do
    output, error, status = invoke
    assert status.success?, "#{output}\n#{error}"
    assert_equal [
      [ "rails", "math:render" ],
      [ "python3", "scripts/images/export.py", "--if-changed" ],
      [ "update_wkd.rb", "--check" ],
      [ "rails", "tailwindcss:build" ]
    ], work
    assert calls.all? { |call| call.fetch("cwd") == @repository }, "every step runs from the repository, wherever it was started"
    assert_includes output, "Generated files are current."
  end

  test "a stale key directory is rewritten, and --force rebuilds images whose sources did not change" do
    output, error, status = invoke("--force", failure: [ "update_wkd.rb", "--check" ], environment: { "IMAGE_FONT_DIR" => "/fonts dir" })
    assert status.success?, "#{output}\n#{error}"
    assert_equal [
      [ "rails", "math:render" ],
      [ "python3", "scripts/images/export.py", "--font-dir", "/fonts dir" ],
      [ "update_wkd.rb", "--check" ],
      [ "update_wkd.rb" ],
      [ "rails", "tailwindcss:build" ]
    ], work
  end

  test "--check reports everything that is out of date without rebuilding anything" do
    output, error, status = invoke("--check")
    assert status.success?, "#{output}\n#{error}"
    assert_equal [ [ "rails", "math:check" ], [ "python3", "scripts/images/export.py", "--quick-check" ], [ "update_wkd.rb", "--check" ] ], work
    assert_includes output, "Generated files match their sources."

    FileUtils.rm_f(@log)
    _output, error, status = invoke("--check", failure: [ "python3", "scripts/images/export.py" ])
    refute status.success?
    assert_includes error, "Out of date: images. Run bin/generate"
    assert_equal 3, work.length, "the remaining checks still run, so one commit attempt lists everything"
  end

  test "a failed or unavailable step is named and does not stop the others" do
    _output, error, status = invoke(failure: [ "rails", "math:render" ])
    refute status.success?
    assert_includes error, "Not generated: equations."
    assert_includes work, [ "rails", "tailwindcss:build" ]

    FileUtils.rm_f(@log)
    _output, error, status = invoke(failure: [ "python3", "-c" ])
    refute status.success?
    assert_includes error, "[images] not run: install Pillow"
    assert_includes error, "Not generated: images."
    refute work.any? { |command| command.include?("scripts/images/export.py") }
    assert_includes work, [ "rails", "math:render" ]

    FileUtils.rm_f(@log)
    FileUtils.rm(File.join(@executables, "gpg"))
    _output, error, status = invoke("--check")
    refute status.success?
    assert_includes error, "[WKD] not run: install GnuPG."
    assert_includes error, "Out of date: WKD."
  end

  test "names the generated files that still have to be staged" do
    git = File.join(@executables, "git")
    File.write(git, "#!#{RbConfig.ruby}\nprint \"?? config/image_sources.sha256\\nM  config/math.json\\n M config/image_variants.json\\n\"\n")
    File.chmod(0o755, git)

    output, error, status = invoke
    assert status.success?, "#{output}\n#{error}"
    assert_includes output, "Generated files are current. Stage these with the change they belong to:\n  config/image_sources.sha256\n  config/image_variants.json\n"
    refute_includes output, "config/math.json", "what is staged already is not listed"
  end

  test "help and invalid arguments run nothing" do
    [ [ "--help" ], [ "-h" ], [ "--unknown" ], [ "--check", "--force" ] ].each do |arguments|
      output, error, status = invoke(*arguments)
      assert_equal arguments.first.start_with?("-h", "--help"), status.success?, arguments.inspect
      assert_includes output + error, "Usage: bin/generate"
      assert_empty calls
    end
  end

  private

  def calls
    File.exist?(@log) ? File.readlines(@log).map { |line| JSON.parse(line) } : []
  end

  # The steps themselves, without the probes for Pillow and GnuPG.
  def work
    calls.map { |call| call.fetch("command") }.reject { |command| command[1] == "-c" || command == [ "gpg", "--version" ] }
  end

  def invoke(*arguments, failure: [], environment: {})
    environment = {
      "PATH" => @executables, "IMAGE_PYTHON" => "python3", "IMAGE_FONT_DIR" => nil,
      "GENERATE_TEST_LOG" => @log, "GENERATE_TEST_FAILURE" => JSON.generate(failure)
    }.merge(environment)
    Bundler.with_unbundled_env do
      Open3.capture3(environment, RbConfig.ruby, File.join(@repository, "bin/generate"), *arguments, chdir: @temporary)
    end
  end

  def write_stub(path)
    FileUtils.mkdir_p(File.dirname(path))
    File.write(path, "#!#{RbConfig.ruby}\n" + <<~'RUBY')
      require "json"
      command = [File.basename(__FILE__), *ARGV]
      File.open(ENV.fetch("GENERATE_TEST_LOG"), "a") { |file| file.puts JSON.generate(command: command, cwd: Dir.pwd) }
      failure = JSON.parse(ENV.fetch("GENERATE_TEST_FAILURE"))
      # A step fails when its command starts with the arguments named by the test.
      exit 1 if !failure.empty? && failure.each_with_index.all? { |argument, index| command[index] == argument }
    RUBY
    File.chmod(0o755, path)
  end
end
