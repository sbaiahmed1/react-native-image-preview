require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

Pod::Spec.new do |s|
  s.name         = "ImagePreview"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = package["homepage"]
  s.license      = package["license"]
  s.authors      = package["author"]

  s.platforms    = { :ios => min_ios_version_supported }
  s.source       = { :git => "https://github.com/sbaiahmed1/react-native-image-preview.git", :tag => "v#{s.version}" }

  s.source_files = "ios/**/*.{h,m,mm}"
  s.private_header_files = "ios/**/*.h"

  header_dirs = ["cpp", "cpp/engine/include", "cpp/shell/include"]
  s.pod_target_xcconfig = {
    "HEADER_SEARCH_PATHS" => header_dirs.map { |dir| "\"$(PODS_TARGET_SRCROOT)/#{dir}\"" }.join(" ")
  }

  install_modules_dependencies(s)

  s.subspec "fabric" do |ss|
    ss.source_files         = "cpp/react/**/*.{h,cpp}"
    ss.private_header_files = "cpp/react/**/*.h"
    ss.header_dir           = "react/renderer/components/RNImagePreviewSpec"
  end

  s.subspec "engine" do |ss|
    ss.source_files         = "cpp/engine/{include,src}/**/*.{h,cpp}", "cpp/shell/**/*.{h,cpp}"
    ss.private_header_files = "cpp/engine/{include,src}/**/*.h", "cpp/shell/**/*.h"
    ss.header_dir           = "imagepreview"
    # Without -ffp-contract=off the numbers differ from the ones the tests check.
    ss.compiler_flags       = "-fno-exceptions", "-fno-rtti", "-ffp-contract=off"
  end
end
