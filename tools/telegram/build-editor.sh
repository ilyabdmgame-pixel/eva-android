#!/usr/bin/env bash
# Compile against the public Android SDK and the device's UI Automator 1 API.
set -eu
: "${ANDROID_JAR:?}" "${UIAUTOMATOR_JAR:?}" "${JUNIT_JAR:?}" "${D8_JAR:?}" "${JAVA_HOME:?}"
here=$(cd "${BASH_SOURCE[0]%/*}" && pwd)
build=$(python3 -c 'import tempfile; print(tempfile.mkdtemp(prefix="eva-editor-"))')
trap 'rm -rf "$build"' EXIT
"$JAVA_HOME/bin/javac" --release 8 -encoding UTF-8 -cp "$ANDROID_JAR:$UIAUTOMATOR_JAR:$JUNIT_JAR" -d "$build" "$here/Editor.java"
"$JAVA_HOME/bin/jar" cf "$build/input.jar" -C "$build" org
"$JAVA_HOME/bin/java" -cp "$D8_JAR" com.android.tools.r8.D8 --min-api 26 --lib "$ANDROID_JAR" --classpath "$UIAUTOMATOR_JAR" --classpath "$JUNIT_JAR" --output "$build" "$build/input.jar"
"$JAVA_HOME/bin/jar" cMf "$here/../../runtime/codex-mobile/telegram-editor.jar" -C "$build" classes.dex
