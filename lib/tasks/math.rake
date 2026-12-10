namespace :math do
  desc "Typeset every equation in the published articles into config/math.json (needs `npm ci`)"
  task render: :environment do
    result = MathTypesetter.render!
    puts "#{result[:equations]} equations typeset with MathJax #{result[:mathjax]}, #{result[:narrow]} of them also with line breaks for narrow screens; config/math.json #{result[:changed] ? 'updated' : 'already current'}."
  rescue MathTypesetter::RenderError, Errno::ENOENT => error
    abort "Equations were not typeset (#{error.message}); config/math.json is unchanged."
  end

  desc "Fail when config/math.json no longer matches the equations in the articles"
  task check: :environment do
    abort "config/math.json no longer matches the equations in the articles. Run bin/generate." if MathTypesetter.stale?
    puts "Typeset equations are current."
  end
end
