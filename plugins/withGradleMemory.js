// Config plugin: raise the Gradle JVM heap/metaspace during prebuild.
// The Expo default (org.gradle.jvmargs=-Xmx2048m -XX:MaxMetaspaceSize=512m) is
// too small for this project's KSP + native build and causes
// "java.lang.OutOfMemoryError: Metaspace" during :expo-updates:kspReleaseKotlin.
const { withGradleProperties } = require('expo/config-plugins');

const JVM_ARGS =
  '-Xmx4096m -XX:MaxMetaspaceSize=2048m -XX:ReservedCodeCacheSize=512m -Dfile.encoding=UTF-8';

module.exports = function withGradleMemory(config) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter(
      (item) => !(item.type === 'property' && item.key === 'org.gradle.jvmargs')
    );
    cfg.modResults.push({
      type: 'property',
      key: 'org.gradle.jvmargs',
      value: JVM_ARGS,
    });
    return cfg;
  });
};
