require "json_schemer"

class ContentJsonSchemas
  class ValidationError < StandardError
    attr_reader :path, :errors

    def initialize(path, errors)
      @path = path
      @errors = errors
      super("Content JSON schema validation failed for #{path}: #{format_errors(errors)}")
    end

    private

    def format_errors(errors)
      errors.map { |error| "#{error["data_pointer"]}: #{error["type"]}" }.join(", ")
    end
  end

  DATE_PATTERN = "^(?:\\d{4}|\\d{4}\\s*[-–—]\\s*\\d{4}|\\d{4}-\\d{2}|\\d{4}-\\d{2}-\\d{2}(?:[T ]\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?(?:Z|[+-]\\d{2}:?\\d{2}))?)$"

  STRING = { "type" => "string" }.freeze
  DATE = { "type" => "string", "pattern" => DATE_PATTERN }.freeze

  LINK = {
    "type" => "object",
    "required" => %w[label url],
    "additionalProperties" => false,
    "properties" => {
      "label" => STRING,
      "url" => STRING
    }
  }.freeze

  TAG = {
    "oneOf" => [
      STRING,
      {
        "type" => "object",
        "required" => %w[label],
        "additionalProperties" => false,
        "properties" => {
          "label" => STRING,
          "url" => STRING
        }
      }
    ]
  }.freeze

  ABOUT_TIMELINE_ITEM = {
    "type" => "object",
    "additionalProperties" => false,
    "properties" => {
      "id" => STRING,
      "title" => STRING,
      "date" => DATE,
      "updated" => DATE,
      "modified" => DATE,
      "summary" => STRING,
      "url" => STRING,
      "slides_url" => STRING,
      "tags" => { "type" => "array", "items" => TAG },
      "timeline_group" => STRING,
      "hidden" => { "type" => "boolean" }
    }
  }.freeze

  ABOUT_CARD = {
    "type" => "object",
    "required" => %w[id title],
    "additionalProperties" => false,
    "properties" => {
      "id" => STRING,
      "title" => STRING,
      "title_as_tag" => { "type" => "boolean" },
      "subtitle" => STRING,
      "icon" => STRING,
      "url" => STRING,
      "summary" => STRING,
      "updated" => DATE,
      "modified" => DATE,
      "timeline_group" => STRING,
      "tags" => { "type" => "array", "items" => TAG },
      "links" => { "type" => "array", "items" => LINK },
      "timeline" => { "type" => "array", "items" => ABOUT_TIMELINE_ITEM },
      "hidden" => { "type" => "boolean" },
      "draft" => { "type" => "boolean" }
    }
  }.freeze

  BUG_BOUNTY_CATEGORY = {
    "type" => "object",
    "required" => %w[label count],
    "additionalProperties" => false,
    "properties" => {
      "label" => { "type" => "string", "pattern" => "\\S" },
      "count" => { "type" => "integer", "minimum" => 0 },
      "note" => STRING
    }
  }.freeze

  TIMELINE_EVENT = {
    "type" => "object",
    "required" => %w[id title date],
    "additionalProperties" => false,
    "properties" => {
      "id" => { "type" => "string", "pattern" => "^[a-z0-9]+(?:-[a-z0-9]+)*$" },
      "title" => STRING,
      "date" => DATE,
      "end_date" => DATE,
      "display_date" => STRING,
      "summary" => STRING,
      "icon" => STRING,
      "url" => STRING,
      "tags" => { "type" => "array", "items" => STRING },
      "updated" => DATE,
      "modified" => DATE,
      "hidden" => { "type" => "boolean" },
      "draft" => { "type" => "boolean" }
    }
  }.freeze

  CTF_ENTRY = {
    "type" => "object",
    "required" => %w[logo website description],
    "additionalProperties" => false,
    "properties" => {
      "directory" => STRING,
      "logo" => STRING,
      "writeups" => STRING,
      "website" => STRING,
      "description" => STRING,
      "hidden" => { "type" => "boolean" },
      "draft" => { "type" => "boolean" },
      "wip" => { "type" => "boolean" }
    }
  }.freeze

  ARRAY_SCHEMAS = {
    ContentConfiguration::ABOUTME_CVES_PATH.to_s => ABOUT_CARD,
    ContentConfiguration::ABOUTME_BUG_BOUNTIES_PATH.to_s => BUG_BOUNTY_CATEGORY,
    ContentConfiguration::ABOUTME_CERTIFICATES_PATH.to_s => ABOUT_CARD,
    ContentConfiguration::ABOUTME_CHALLENGES_PATH.to_s => ABOUT_CARD,
    ContentConfiguration::ABOUTME_TALKS_PATH.to_s => ABOUT_CARD,
    ContentConfiguration::ABOUTME_ACHIEVEMENTS_PATH.to_s => ABOUT_CARD,
    ContentConfiguration::TIMELINE_EVENTS_PATH.to_s => TIMELINE_EVENT
  }.freeze

  OBJECT_SCHEMAS = {
    ContentConfiguration::CTF_INFO_PATH.to_s => CTF_ENTRY
  }.freeze

  def self.validate!(path, data)
    errors = errors_for(path, data)
    raise ValidationError.new(path, errors) if errors.any?

    true
  end

  def self.errors_for(path, data)
    schema = schema_for(path)
    return [] unless schema

    errors = validation_errors(schema, data) + metadata_errors(data)
    errors.concat(timeline_event_errors(data)) if path.to_s == ContentConfiguration::TIMELINE_EVENTS_PATH.to_s
    errors
  end

  def self.validation_errors(schema, data)
    JSONSchemer.schema(schema).validate(data).flat_map do |error|
      missing = error.dig("details", "missing_keys")
      next error unless missing

      missing.map { |key| error.merge("data_pointer" => "#{error['data_pointer']}/#{pointer_key(key)}") }
    end
  end

  def self.pointer_key(key)
    key.to_s.gsub("~", "~0").gsub("/", "~1")
  end

  def self.metadata_errors(data, pointer = "")
    case data
    when Array
      data.each_with_index.flat_map { |item, index| metadata_errors(item, "#{pointer}/#{index}") }
    when Hash
      data.flat_map do |key, value|
        item_pointer = "#{pointer}/#{pointer_key(key)}"
        error = if %w[date end_date published updated modified].include?(key) && value.present? && ContentDate.parse(value).nil?
          "unsupported date"
        elsif %w[url slides_url website authorlink author_link author_url event_url event-url event_link event-link category_url proof_url proof].include?(key) && value.present? && !ContentUrl.valid?(value)
          "unsupported URL (use a local path, fragment, or HTTP(S) URL)"
        elsif %w[hidden draft wip has_math].include?(key) && ![ true, false ].include?(value)
          "must be a boolean"
        end

        (error ? [ { "data_pointer" => item_pointer, "type" => error } ] : []) + metadata_errors(value, item_pointer)
      end
    else
      []
    end
  end

  def self.timeline_event_errors(data)
    return [] unless data.is_a?(Array)

    data.each_with_index.flat_map do |event, index|
      next [] unless event.is_a?(Hash)

      errors = []
      if event["title"].is_a?(String) && event["title"].blank?
        errors << { "data_pointer" => "/#{index}/title", "type" => "must contain non-whitespace text" }
      end
      next errors unless event.key?("end_date")

      %w[date end_date].each do |key|
        if event[key].to_s.match?(ContentDate::RANGE)
          errors << { "data_pointer" => "/#{index}/#{key}", "type" => "period endpoints must be a single year, month, date or timestamp" }
        end
      end
      if event.key?("display_date")
        errors << { "data_pointer" => "/#{index}/display_date", "type" => "period labels are derived from date and end_date" }
      end
      first = ContentDate.bounds(event["date"])&.first
      last = ContentDate.bounds(event["end_date"])&.last
      if first && last && last < first
        errors << { "data_pointer" => "/#{index}/end_date", "type" => "end_date must not precede date" }
      end
      errors
    end
  end

  def self.schema_for(path)
    path = path.to_s

    if ARRAY_SCHEMAS.key?(path)
      array_schema(ARRAY_SCHEMAS.fetch(path))
    elsif OBJECT_SCHEMAS.key?(path)
      object_schema(OBJECT_SCHEMAS.fetch(path))
    end
  end

  def self.registered_paths
    (ARRAY_SCHEMAS.keys + OBJECT_SCHEMAS.keys).sort
  end

  def self.array_schema(item_schema)
    {
      "$schema" => "https://json-schema.org/draft/2020-12/schema",
      "type" => "array",
      "items" => item_schema
    }
  end

  def self.object_schema(value_schema)
    {
      "$schema" => "https://json-schema.org/draft/2020-12/schema",
      "type" => "object",
      "additionalProperties" => value_schema
    }
  end

  private_class_method :array_schema, :object_schema
end
