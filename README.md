# adrianjunge.de

Source for [my website](https://adrianjunge.de): Rails-rendered pages, repository-authored Markdown/JSON, and small JavaScript modules loaded with importmaps. The asset engine is Propshaft; the standalone Tailwind compiler provided by `tailwindcss-rails` builds all site CSS. Node packages are development/authoring tools and are excluded from production.

## Development

Install the Ruby version in [.ruby-version](.ruby-version) with your preferred version manager, Bundler matching `Gemfile.lock`, and Node 24 LTS/npm. Chrome is required for browser/accessibility/performance checks. Native gems may require a C compiler and standard Ruby development libraries. The scripts do not install global Ruby/Rails/Homebrew tools, edit shell profiles, or change version-manager defaults.

```bash
bin/setup --skip-server
bin/dev
bin/generate               # After editing content: rebuild equations, image exports, WKD and CSS where needed
bin/update                 # Upgrade/install all project dependencies, rebuild everything, run checks
```

`bin/setup` verifies the active toolchain, installs **locked** gems/npm packages, and builds CSS. Repeating it must not upgrade dependencies or change lockfiles. Omit `--skip-server` to also start development. `bin/dev` resolves the repository directory, builds CSS once, and starts Rails; Puma's development-only Tailwind plugin manages the watcher. Watchman and Foreman are unnecessary. `PORT=3001 bin/dev` selects another port. Site content is file-backed; no database is required.

`bin/update` upgrades gems within `Gemfile` constraints, npm tools, and Pillow; installs Playwright browsers; rebuilds everything with `bin/generate --force`; and runs `bin/check`. It updates manifests/lockfiles and uses `.venv-images` for Python tools (requires Python 3.12+ with venv support; `IMAGE_PYTHON` selects its initial interpreter). Ruby, Node, Python, GnuPG, OS libraries, and DejaVu Sans fonts must already be installed (`IMAGE_FONT_DIR` overrides the Linux font directory).

## Checks and assets

```bash
bin/rails content:validate
bin/rails tailwindcss:build
bin/generate --check       # Report generated files that are out of date, without writing
bin/check                  # Ruby lint, whitespace, JavaScript, content and Rails tests
npx playwright install --with-deps chromium firefox webkit
bin/check browser          # Chrome and accessibility checks
bin/check cross-browser    # Firefox and WebKit
bin/check mobile           # Chromium/WebKit touch and viewport checks
bin/check performance      # Production build, budgets and screenshots
bin/check --help           # All modes, including images and dependency audits
bin/check-ci               # Locked setup, all checks, production Docker build and container check
RAILS_ENV=test bin/rails runner scripts/profile_content.rb  # Catalog timing
```

Image tooling: [scripts/images](scripts/images/README.md). The export also draws each article's link-preview card from its title, so adding or retitling an article needs it as much as changing an image does; `bin/generate` notices both.

Equations (`$…$`, `\(…\)`, `$$…$$`, `\[…\]` in articles with `has_math: true`) are typeset ahead of time by the npm MathJax package and stored as SVG in `config/math.json`. In development this is automatic: viewing an article with equations re-typesets them whenever an equation was added, changed or removed (it needs `npm ci`; `bin/generate` or `bin/rails math:render` does the same by hand). Commit `config/math.json` with the article. Pages ship no math script or font; an equation missing from the file is shown as TeX source and fails `content:validate`, so CI catches an article committed without its equations. A displayed equation too wide for a phone is also stored broken into lines for each width in `MathTypesetter::BREAKPOINTS`, and the stylesheet shows the widest version that fits.

## Generated files and Git hooks

Some committed files are built from others: the typeset equations in `config/math.json`; the image variants, link-preview cards and `config/image_variants.json`; and the Web Key Directory. `bin/generate` rebuilds all of them, and the CSS, and leaves alone whatever is already current. Equations are compared with the articles. The image export takes a few minutes, so it is skipped while `config/image_sources.sha256` still matches the originals, screenshots and article titles it was made from. Run `bin/generate` after editing content and commit what it changed.

```bash
bin/generate            # Rebuild what is out of date
bin/generate --check    # Only report it, in a couple of seconds
bin/generate --force    # Also re-export images whose sources did not change (after upgrading Pillow or SVGO)
```

Two of these need no command while `bin/dev` runs: the server typesets equations again when you open an article whose equations changed, and Tailwind rebuilds the CSS as you save.

Pre-commit hooks catch what was forgotten. [Overcommit](https://github.com/sds/overcommit) is installed with the gems; enable its hooks once per clone:

```bash
bundle exec overcommit --install            # Write the hooks into .git/hooks
bundle exec overcommit --sign               # Approve .overcommit.yml; repeat after reviewing a change to it
bundle exec overcommit --sign pre-commit    # Approve the commands the pre-commit hooks run
bundle exec overcommit --run                # Optional: run the pre-commit hooks now, on every tracked file
```

Before each commit they run RuboCop and whitespace checks, the JavaScript tests when scripts changed, `bin/rails content:validate` when content changed, and `bin/generate --check` when anything a generated file is built from changed. Hooks look only at what is staged and never rewrite files: when one reports something out of date, run `bin/generate`, stage the result and commit again. `SKIP=GeneratedFiles git commit` skips one hook; CI repeats every check, including a full rebuild of the images.

## Production

```bash
docker build --build-arg RUBY_VERSION=$(tr -d '\n' < .ruby-version) -t adrian-site:local .
scripts/container-check.sh adrian-site:local
```

The container needs no secrets or stored credentials. Nothing on the site is signed or kept per visitor, so the secret Rails requires is made at each boot unless `SECRET_KEY_BASE` is set.

## OpenPGP and Web Key Directory

After updating the **public** certificate, use GnuPG 2.2 or later to regenerate both exports (`bin/generate` does this too), then commit the public certificate and generated files together:

```bash
ruby scripts/update_wkd.rb
ruby scripts/update_wkd.rb --check    # Also required by bin/check and CI
bundle exec ruby scripts/post_deploy_check.rb --base-url https://adrianjunge.de
```

## Useful websites
- https://www.magnific.com/search?format=search&iconType=standard&last_filter=query&last_value=web+security+3d&query=web+security+3d&type=icon#uuid=54ee002c-935c-4814-a015-fc1f2278474c
- https://www.remove.bg/
- https://www.svgrepo.com/

## Latex to Markdown find and replace
- `\\textit\{([^}]+)\}` => `**$1**`
- `\\command\{([^}]+)\}` => `$1`
- `\\href\{([^}]+)\}\{([^}]+)\}` => `[$2]($1)`
- `\` => ``
