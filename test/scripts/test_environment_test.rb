require "test_helper"
require "open3"

class TestEnvironmentTest < ActiveSupport::TestCase
  test "test boot initializes a usable secret without credentials or a shared secret file" do
    script = <<~RUBY
      require_relative "config/application"

      Rails::Application::Configuration.prepend(Module.new do
        private

        def generate_local_secret
          raise "Test boot must not read or write the shared local secret file"
        end
      end)

      Rails.application.define_singleton_method(:credentials) do
        raise "Test boot must not depend on deployment credentials"
      end

      require_relative "config/environment"
      secret = Rails.application.secret_key_base
      abort "Test secret is missing or too short" unless secret.is_a?(String) && secret.length >= 64
      verifier = Rails.application.message_verifier("test-boot")
      abort "Test secret cannot sign messages" unless verifier.verify(verifier.generate("ready")) == "ready"
    RUBY

    output, error, status = Open3.capture3(
      { "RAILS_ENV" => "test", "CI" => "true", "SECRET_KEY_BASE" => nil, "SECRET_KEY_BASE_DUMMY" => nil, "RAILS_MASTER_KEY" => nil },
      RbConfig.ruby, "-e", script, chdir: Rails.root
    )
    assert status.success?, "Test environment boot failed:\n#{output}\n#{error}"
  end

  test "production starts without stored credentials, on a secret of its own or the one it is given" do
    assert_not Rails.root.join("config/credentials.yml.enc").exist?, "there are no stored credentials to decrypt"
    script = <<~RUBY
      require_relative "config/application"

      Rails.application.define_singleton_method(:credentials) do
        raise "Production boot must not depend on stored credentials"
      end

      require_relative "config/environment"
      secret = Rails.application.secret_key_base
      abort "Production secret is missing or too short" unless secret.is_a?(String) && secret.length >= 64
      abort "The secret from the environment was not used" if ENV["SECRET_KEY_BASE"] && secret != ENV["SECRET_KEY_BASE"]
      response = Rack::MockRequest.new(Rails.application).get("/up", "HTTPS" => "on")
      abort "Health check answered \#{response.status}" unless response.status == 200
    RUBY
    environment = { "RAILS_ENV" => "production", "SECRET_KEY_BASE" => nil, "SECRET_KEY_BASE_DUMMY" => nil, "RAILS_MASTER_KEY" => nil, "RAILS_LOG_LEVEL" => "fatal" }

    [ environment, environment.merge("SECRET_KEY_BASE" => SecureRandom.hex(64)) ].each do |given|
      output, error, status = Open3.capture3(given, RbConfig.ruby, "-e", script, chdir: Rails.root)
      assert status.success?, "Production boot failed:\n#{output}\n#{error}"
    end
  end
end
