# Local Expo module (006 contracts/store-billing-module.md): StoreKit 2 only, a system framework. No
# third-party dependency.
Pod::Spec.new do |s|
  s.name           = 'StoreBilling'
  s.version        = '0.1.0'
  s.summary        = 'App Store purchases for FaceBreak Premium'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'FaceBreak'
  s.homepage       = 'https://github.com/tombarreras/facebreak-rn'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/tombarreras/facebreak-rn.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'StoreKit'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
