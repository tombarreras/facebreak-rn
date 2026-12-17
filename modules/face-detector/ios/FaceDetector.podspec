# Local Expo module (contracts/face-detector-module.md). Depends on the ML Kit pod already linked
# by @react-native-ml-kit/face-detection 2.0.1.
Pod::Spec.new do |s|
  s.name           = 'FaceDetector'
  s.version        = '0.1.0'
  s.summary        = 'ML Kit face detection on RGBA frames for FaceBreak'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'FaceBreak'
  s.homepage       = 'https://github.com/tombarreras/facebreak-rn'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/tombarreras/facebreak-rn.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.dependency 'GoogleMLKit/FaceDetection', '8.0.0'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
