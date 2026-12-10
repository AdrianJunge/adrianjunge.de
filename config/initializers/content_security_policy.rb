# The site serves only its own files, so everything defaults to same-origin.
# The only inline scripts are Rails' import map and its entry import. They are
# allowed by hash rather than a per-request nonce, which keeps pages
# byte-identical between requests (ETags and 304s keep working) while still
# blocking any injected script.
Rails.application.configure do
  config.content_security_policy do |policy|
    policy.default_src :self
    policy.script_src :self,
      -> { ApplicationController.helpers.importmap_csp_sources.first },
      -> { ApplicationController.helpers.importmap_csp_sources.last }
    # Templates set CSS custom properties through style attributes.
    policy.style_src :self, :unsafe_inline
    policy.img_src :self, :data
    policy.object_src :none
    policy.base_uri :none
    policy.form_action :self
    policy.frame_ancestors :none
  end
end
