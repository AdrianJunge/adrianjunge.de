class ImportmapsController < ApplicationController
  def show
    no_store
    render json: Rails.application.importmap.to_json(resolver: helpers)
  end
end
