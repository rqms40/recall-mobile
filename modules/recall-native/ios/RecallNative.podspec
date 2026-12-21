Pod::Spec.new do |s|
  s.name = 'RecallNative'
  s.version = '1.0.0'
  s.summary = 'Local system model and storage protection for Recall'
  s.homepage = 'https://github.com/rqms40/recall-mobile'
  s.license = { :type => 'Proprietary' }
  s.author = 'Recall'
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.source = { :git => 'https://github.com/rqms40/recall-mobile.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.weak_frameworks = 'FoundationModels'
end
