export function androidTarget(alpha, baseVersion, code, buildToolsVersion) {
  if (!/^[1-9]\d*$/.test(code) || Number(code) > 2100000000) throw new Error('VERSION_CODE non valido')
  if (alpha && buildToolsVersion != null && !/^\d+\.\d+\.\d+$/.test(buildToolsVersion)) {
    throw new Error('ANDROID_BUILD_TOOLS_VERSION non valida')
  }
  if (alpha) return {
    alpha, buildToolsVersion, packageId: 'com.quadriamo.alpha', name: 'Quadriamo Alpha',
    site: 'https://quadriamo-alpha.pages.dev/', out: 'dist-android-alpha', apk: 'Quadriamo-Alpha.apk',
    version: baseVersion + '+' + code, versionCode: Number(code),
  }
  return {
    alpha, packageId: 'com.quadriamo.app', site: 'https://carloludovicocapizzoto.github.io/quadriamo-app/',
    out: 'dist-android', apk: 'Quadriamo.apk', version: baseVersion, versionCode: Number(code),
  }
}
