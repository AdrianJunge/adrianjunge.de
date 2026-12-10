// Typesets equations to SVG for config/math.json. Run through `bin/rails
// math:render`, which collects the equations from the rendered articles.
//
// stdin:  { "breakpoints": [em, …], "equations": [{ "key": "…", "tex": "…", "display": true }, …] }
// stdout: { "mathjax": "<version>", "breakpoints": [em, …], "equations": { key: html },
//           "narrow": { key: [{ "until": breakpoint index | null, "html": "…" }, …] }, "glyphs": { id: path } }
//
// A displayed equation wider than a breakpoint is also typeset broken into
// lines that fit that breakpoint, so a narrow screen shows line breaks instead
// of a scrollbar. `narrow` lists those versions from the narrowest up; the
// page's stylesheet shows the widest one that fits (see MathTypesetter).
import MathJax from 'mathjax';

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { breakpoints, equations } = JSON.parse(Buffer.concat(chunks).toString('utf8'));

// MathJax measures in pixels for a 16px font whose x-height is 8px.
const EX_PIXELS = 8;
// MathJax sizes its SVG in ex, which differs between the fonts of the site's
// system font stack. Sizes are written in em instead (1ex = 0.52em, the
// stack's typical x-height) so that an equation's width is known exactly.
const EM_PER_EX = 0.52;
const UNBROKEN = 1e6;

await MathJax.init({
  loader: { load: ['input/tex', 'output/svg', '[tex]/color', 'a11y/assistive-mml'] },
  tex: {
    packages: { '[+]': ['color'], '[-]': ['noundefined', 'noerrors'] },
    // A broken equation must fail the run, not ship as red error text.
    formatError: (_jax, error) => { throw error; }
  },
  svg: {
    // Equations on a page share one sheet of glyph outlines instead of repeating them.
    fontCache: 'global',
    // Displayed equations break to the container width given per call;
    // equations inside a sentence stay in one piece.
    displayOverflow: 'linebreak',
    linebreaks: { inline: false, width: '100%' }
  },
  options: { enableAssistiveMml: true },
  startup: {
    typeset: false,
    ready() {
      // The assistive MathML component also leaves a setting for MathJax's
      // right-click menu. That menu exists only in a browser; here the unknown
      // option would just be reported as invalid on every run.
      delete MathJax.config.options.menuOptions;
      MathJax.startup.defaultReady();
    }
  }
});

const adaptor = MathJax.startup.adaptor;
const inEm = tag => tag.replace(/(-?\d*\.?\d+)ex\b/g, (_match, value) => `${+(value * EM_PER_EX).toFixed(3)}em`);
const ASSISTIVE_MML = /<mjx-assistive-mml\b.*<\/mjx-assistive-mml>/s;

// MathJax's markup carries bookkeeping for its own browser runtime, which
// the site does not load. Without it an equation is about half the size.
function slim(html) {
  const kept = [];
  return html
    .replace(/ data-[a-z-]+="[^"]*"/g, '')
    .replace(/ xmlns(?::xlink)?="http:\/\/www\.w3\.org\/(?:2000\/svg|1999\/xlink)"/g, '')
    .replace(/ xlink:href=/g, ' href=')
    .replace(/><\/(?:use|rect)>/g, '/>')
    // A group left without attributes only wraps its children.
    .replace(/<(\/?)g\b([^>]*)>/g, (tag, closing, attributes) => {
      if (!closing) {
        kept.push(attributes.trim() !== '');
        return kept.at(-1) ? tag : '';
      }
      return kept.pop() ? tag : '';
    });
}

async function typesetAt(tex, display, containerWidth) {
  const node = await MathJax.tex2svgPromise(tex, { display, em: 2 * EX_PIXELS, ex: EX_PIXELS, containerWidth });
  const html = slim(adaptor.outerHTML(node));
  const width = Number(html.match(/<svg[^>]* width="([\d.]+)ex"/)?.[1] || 0) * EM_PER_EX;
  return { html: html.replace(/<(?:svg|mjx-container)\b[^>]*>/g, inEm), width };
}

const typeset = {};
const narrow = {};
const failures = [];
const unbreakable = [];
for (const { key, tex, display } of equations) {
  try {
    const full = await typesetAt(tex, display, UNBROKEN);
    typeset[key] = full.html;
    if (!display) continue;

    // One version for every breakpoint the equation does not fit.
    const versions = [];
    for (const [index, breakpoint] of breakpoints.entries()) {
      if (full.width <= breakpoint) break;
      const version = await typesetAt(tex, true, breakpoint / EM_PER_EX * EX_PIXELS);
      // The versions of one equation share the MathML kept with the unbroken one.
      version.html = version.html.replace(ASSISTIVE_MML, '');
      if (index === 0 && version.width > breakpoint + 0.01) unbreakable.push(`${version.width.toFixed(1)}em: ${tex.replace(/\s+/g, ' ').slice(0, 100)}`);
      const until = index + 1 < breakpoints.length ? index + 1 : null;
      const previous = versions.at(-1);
      // The same line breaks often serve several breakpoints.
      if (previous?.html === version.html) previous.until = until;
      else versions.push({ until, html: version.html });
    }
    if (versions.length) narrow[key] = versions;
  } catch (error) {
    failures.push(`${error.message}\n    ${tex.replace(/\s+/g, ' ').slice(0, 160)}`);
  }
}
if (failures.length) {
  console.error(`${failures.length} equation(s) could not be typeset:\n  ${failures.join('\n  ')}`);
  process.exit(1);
}
if (unbreakable.length) {
  console.error(`${unbreakable.length} equation(s) stay wider than ${breakpoints[0]}em and will scroll on the narrowest screens:\n  ${unbreakable.join('\n  ')}`);
}

const glyphs = {};
for (const path of adaptor.childNodes(MathJax.startup.output.fontCache.getCache())) {
  glyphs[adaptor.getAttribute(path, 'id')] = adaptor.outerHTML(path);
}
const sorted = object => Object.fromEntries(Object.keys(object).sort().map(key => [key, object[key]]));
process.stdout.write(`${JSON.stringify({ mathjax: MathJax.version, breakpoints, equations: sorted(typeset), narrow: sorted(narrow), glyphs: sorted(glyphs) }, null, 1)}\n`);
