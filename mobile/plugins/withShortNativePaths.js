// Windows long paths for native builds.
//
// Some native libraries (react-native-worklets, reanimated, gesture-handler) compile sources whose
// CMake object paths embed the full source path, so from a deep project folder they run past
// Windows' classic 260-character limit. The Ninja bundled with the Android SDK's default CMake
// (3.22.1, Ninja 1.10.2) cannot handle longer paths and fails with
// "ninja: error: mkdir(...): No such file or directory". CMake's CMAKE_OBJECT_PATH_MAX does not
// shorten these paths with the Ninja generator.
//
// The SDK's CMake 3.31.6 ships Ninja 1.12.1, which handles long paths when Windows has them enabled
// (LongPathsEnabled=1, the default on recent Windows builds), so every module builds with it.
// Gradle downloads that CMake automatically if it is missing (or: sdkmanager "cmake;3.31.6").
//
// The hook must be registered before React Native's root-project plugin is applied: that plugin
// evaluates every module straight away, after which their build settings can no longer change.
const { withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = '// civicsense-native-cmake';
const CMAKE_VERSION = '3.31.6';

const SNIPPET = `${MARKER}
subprojects { sub ->
    ['com.android.library', 'com.android.application'].each { pluginId ->
        sub.plugins.withId(pluginId) {
            sub.extensions.getByName('androidComponents').finalizeDsl { ext ->
                ext.externalNativeBuild.cmake.version = '${CMAKE_VERSION}'
            }
        }
    }
}

`;

module.exports = function withShortNativePaths(config) {
  return withProjectBuildGradle(config, (cfg) => {
    let gradle = cfg.modResults.contents;
    if (gradle.includes(MARKER)) return cfg;
    const anchor = gradle.indexOf('apply plugin: "expo-root-project"');
    if (anchor < 0) throw new Error('withShortNativePaths: expected `apply plugin: "expo-root-project"` in android/build.gradle');
    gradle = gradle.slice(0, anchor) + SNIPPET + gradle.slice(anchor);
    cfg.modResults.contents = gradle;
    return cfg;
  });
};
