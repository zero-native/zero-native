// <!-- zn:checkout -->
// The Android host. zero-native comes from a local checkout as a composite build (zeroNativeDir in
// gradle.properties): the runtime and plugins are built from its source, so a change there shows up at once.
// <!-- /zn:checkout -->
// <!-- zn:npm -->
// The Android host. zero-native's runtime and plugins come from Maven Central as io.github.zero-native:<name>, at the
// same version as the @zeronative/* packages in package.json (app/build.gradle.kts names it).
// <!-- /zn:npm -->
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "__APP_NAME__"

// <!-- zn:checkout -->
val zeroNativeDir = providers.gradleProperty("zeroNativeDir").get()
includeBuild("$zeroNativeDir/android") {
    dependencySubstitution {
        substitute(module("io.github.zero-native:runtime")).using(project(":runtime"))
        // An official plugin the app uses, e.g. location (also in app/build.gradle.kts and package.json):
        // substitute(module("io.github.zero-native:plugin-location")).using(project(":plugin-location"))
    }
}
// <!-- /zn:checkout -->

include(":app")
// A plugin of the app's own (docs/plugins.md):
// include(":plugin-mine")
// project(":plugin-mine").projectDir = file("../plugins/mine/android")
