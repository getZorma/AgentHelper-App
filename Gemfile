source "https://rubygems.org"

# fastlane für signierte Store-Builds (siehe docs/release.md).
# Aktualisieren: bundle update fastlane  (danach Gemfile.lock mit einchecken)
gem "fastlane", "~> 2.243"

# CocoaPods kommt über Bundler, damit lokal und in der CI dieselbe Version läuft.
gem "cocoapods", "~> 1.17"

plugins_path = File.join(File.dirname(__FILE__), "fastlane", "Pluginfile")
eval_gemfile(plugins_path) if File.exist?(plugins_path)
