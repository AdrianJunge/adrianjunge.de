module SidebarHelper
  def default_taskbar_items
    [
      { image_path: "task-bar/home.svg", label: "Home", link: root_path },
      { image_path: "task-bar/about.svg", label: "About", link: about_path },
      { image_path: "task-bar/flag.svg", label: "CTF", link: ctf_path },
      { image_path: "task-bar/blog.svg", label: "Blog", link: blog_path }
    ]
  end

  def taskbar_icon_item(image_path:, label:, link: nil, icon_class:, label_class:, id: nil, target: nil, active: false, container_tag: :div)
    icon = taskbar_icon(image_path, icon_class)
    item_classes = [ "taskbar-item", ("is-active" if active) ].compact.join(" ")
    control_classes = [ (link ? "taskbar-link" : "taskbar-button-container"), ("is-active" if active) ].compact.join(" ")

    content_tag container_tag, class: item_classes do
      if link
        link_options = { class: control_classes, id: id, target: target, aria: { label: label } }
        link_options[:aria][:current] = "page" if active

        concat(
          link_to(link, link_options) do
            icon + content_tag(:span, label, class: label_class)
          end
        )
      else
        aria = { label: label }
        search_button = id == "search-taskbar-button"
        aria.merge!(controls: "site-search-dialog", expanded: false, haspopup: "dialog") if search_button
        content_tag(:button, type: "button", class: control_classes, id: id, aria: aria,
                    disabled: search_button, data: (search_button ? { site_search_open: true } : nil)) do
          concat(icon)
          concat(content_tag(:span, label, class: label_class))
        end
      end
    end
  end

  def taskbar_feed_item(icon_class:, label_class:)
    content_tag(:details, class: "taskbar-item taskbar-feed-menu") do
      concat(content_tag(:summary, class: "taskbar-button-container taskbar-feed-toggle", aria: { label: "Feeds" }, title: "Feeds") do
        concat(taskbar_icon("task-bar/feed.svg", icon_class))
        concat(content_tag(:span, "Feeds", class: label_class))
        concat(content_tag(:span, "", class: "taskbar-feed-chevron", aria: { hidden: true }))
      end)

      concat(content_tag(:ul, class: "taskbar-feed-dropdown") do
        safe_join(feed_dropdown_items.map { |item| content_tag(:li, item) })
      end)
    end
  end

  def render_taskbar_items(taskbar_items = [])
    taskbar_icon_class = "taskbar-icon"
    taskbar_label_class = "taskbar-label"

    content_tag(:nav, id: "top-taskbar", class: "top-taskbar", aria: { label: "Primary navigation" }) do
      concat(content_tag(:div, class: "top-taskbar-inner") do
        safe_join(top_taskbar_nodes(taskbar_items, taskbar_icon_class, taskbar_label_class))
      end)
    end
  end

  private

  def taskbar_icon(image_path, icon_class)
    content_tag(:span, class: icon_class) do
      image_tag(image_path, alt: "", width: 32, height: 32, class: "taskbar-icon-image", aria: { hidden: true })
    end
  end

  def top_taskbar_nodes(taskbar_items, taskbar_icon_class, taskbar_label_class)
    items = default_taskbar_items + Array(taskbar_items)
    items << { image_path: "task-bar/timeline.svg", label: "Timeline", link: timeline_path }
    items.uniq! { |item| item[:link].to_s.presence || item[:label] }
    current = items.find { |item| taskbar_link_active?(item[:link]) }
    label = current ? current[:label] : "Menu"

    nodes = []
    nodes << content_tag(:button, type: "button", class: "taskbar-page-toggle",
      aria: { controls: "taskbar-pages", expanded: false, label: "#{label}, navigation menu" }) do
      concat(taskbar_icon(current ? current[:image_path] : "task-bar/home.svg", taskbar_icon_class))
      concat(content_tag(:span, label, class: "taskbar-page-label"))
    end

    nodes << content_tag(:ul, id: "taskbar-pages", class: "taskbar-pages") do
      safe_join(items.map do |item|
        taskbar_icon_item(
          image_path: item[:image_path], label: item[:label], link: item[:link],
          icon_class: taskbar_icon_class, label_class: taskbar_label_class,
          target: item[:target], active: item == current, container_tag: :li
        )
      end)
    end

    nodes << taskbar_feed_item(
      icon_class: taskbar_icon_class,
      label_class: taskbar_label_class
    )

    nodes << taskbar_icon_item(
      image_path: "task-bar/search.svg",
      label: "Search",
      icon_class: taskbar_icon_class,
      label_class: taskbar_label_class,
      id: "search-taskbar-button"
    )

    nodes
  end

  def feed_dropdown_items
    [
      { href: feed_xml_path, icon: "task-bar/feed-rss.svg", label: "RSS" },
      { href: feed_path(format: :atom), icon: "task-bar/feed-atom.svg", label: "Atom" },
      { href: feed_json_path, icon: "task-bar/feed-json.svg", label: "JSON" }
    ].map do |item|
      link_to(
        item[:href],
        class: "taskbar-feed-option",
        title: "#{item[:label]} feed",
        aria: { label: "#{item[:label]} feed" }
      ) do
        image_tag(item[:icon], alt: "", width: 24, height: 24, class: "taskbar-feed-option-icon", aria: { hidden: true }) +
          content_tag(:span, item[:label], class: "taskbar-feed-option-label")
      end
    end
  end

  def taskbar_link_active?(link)
    path = link.to_s.split(/[?#]/).first
    return false unless path.start_with?("/")
    return request.path == root_path if path == root_path

    request.path == path || request.path.start_with?("#{path}/")
  end
end
