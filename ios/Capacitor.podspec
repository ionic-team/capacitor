require 'json'
package = JSON.parse(File.read(File.join(__dir__, 'package.json')))
prefix = if ENV['NATIVE_PUBLISH'] == 'true'
           'ios/'
         else
           ''
         end

Pod::Spec.new do |s|
  s.name = 'Capacitor'
  s.version = package['version']
  s.summary = 'Capacitor for iOS'
  s.license = 'MIT'
  s.homepage = 'https://capacitorjs.com/'
  s.ios.deployment_target = '16.0'
  s.authors = { 'Ionic Team' => 'hi@ionicframework.com' }
  s.source = { git: 'https://github.com/ionic-team/capacitor.git', tag: package['version'] }
  s.source_files = [
    "#{prefix}Sources/Capacitor/**/*.swift",
    "#{prefix}Sources/CapacitorObjC/**/*.{h,m}",
    "#{prefix}Sources/CapacitorObjCShims/**/*.{h,m}"
  ]
  # SPM-only shim; CocoaPods generates the real Capacitor-Swift.h for the mixed-language module.
  s.exclude_files = ["#{prefix}Sources/CapacitorObjCShims/include/Capacitor/Capacitor-Swift.h"]
  s.module_map = "#{prefix}Sources/CapacitorObjCShims/Capacitor.modulemap"
  s.resources = ["#{prefix}Sources/Capacitor/assets/native-bridge.js", "#{prefix}Sources/Capacitor/assets/display-features.js"]
  s.resource_bundles = { 'Capacitor' => ["#{prefix}Sources/Capacitor/PrivacyInfo.xcprivacy"] }
  s.swift_version = '5.7'
end
