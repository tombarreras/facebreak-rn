# Local Expo module (004 contracts/still-image-module.md). ImageIO and CoreGraphics only: no
# third-party dependency.
Pod::Spec.new do |s|
  s.name           = 'StillImage'
  s.version        = '0.1.0'
  s.summary        = 'Still-image decoding and viewport rendering for FaceBreak'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'FaceBreak'
  s.homepage       = 'https://github.com/tombarreras/facebreak-rn'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/tombarreras/facebreak-rn.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
