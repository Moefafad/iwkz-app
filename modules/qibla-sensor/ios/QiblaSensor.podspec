Pod::Spec.new do |s|
  s.name = 'QiblaSensor'
  s.version = '1.0.0'
  s.summary = 'High-accuracy Qibla heading sensor module'
  s.platforms = { :ios => '16.4' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = "**/*.{h,m,swift}"
  s.homepage = 'https://iwkz.de'
  s.license = 'MIT'
  s.author = 'IWKZ Berlin'
  s.source = { :path => '.' }
end
