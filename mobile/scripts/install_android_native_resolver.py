#!/usr/bin/env python3
"""Install the ArchiveTune-derived Android resolver into Flutter's generated Android project."""
from __future__ import annotations
import re
import shutil
from pathlib import Path

MOBILE_ROOT = Path(__file__).resolve().parents[1]
NATIVE_ROOT = MOBILE_ROOT / "native" / "android"
ANDROID_ROOT = MOBILE_ROOT / "android"
APP_ROOT = ANDROID_ROOT / "app"
MAIN_ROOT = APP_ROOT / "src" / "main"
DEPENDENCIES = [
    'implementation("io.github.dokar3:quickjs-kt:1.0.18")',
    'implementation("com.squareup.okhttp3:okhttp:5.5.1")',
    'implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")',
]
GROOVY_DEPENDENCIES = [
    "implementation 'io.github.dokar3:quickjs-kt:1.0.18'",
    "implementation 'com.squareup.okhttp3:okhttp:5.5.1'",
    "implementation 'org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0'",
]

def fail(message: str) -> None:
    raise SystemExit(f"[install_android_native_resolver] {message}")

def copy_tree(source: Path, destination: Path) -> None:
    if not source.exists():
        fail(f"missing native source directory: {source}")
    shutil.copytree(source, destination, dirs_exist_ok=True)

def package_name(main_activity: Path) -> str:
    match = re.search(r"^package\s+([\w.]+)", main_activity.read_text(), re.MULTILINE)
    return match.group(1) if match else "com.snapix.valotune"

def install_main_activity(main_activity: Path) -> None:
    package = package_name(main_activity)
    main_activity.write_text(
        f"""package {package}

import com.ryanheise.audioservice.AudioServiceActivity
import com.snapix.valotune.audio.ArchiveTuneAudioResolver
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : AudioServiceActivity() {{
    private val archiveTuneResolver by lazy {{ ArchiveTuneAudioResolver(this) }}

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {{
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            CHANNEL,
        ).setMethodCallHandler {{ call, result ->
            archiveTuneResolver.handle(call, result)
        }}
    }}

    private companion object {{
        const val CHANNEL = "com.snapix.valotune/audio_resolver"
    }}
}}
"""
    )

def patch_manifest(manifest: Path) -> None:
    text = manifest.read_text()
    permission = '    <uses-permission android:name="android.permission.INTERNET" />\n'
    if "android.permission.INTERNET" not in text:
        if "<application" not in text:
            fail("AndroidManifest.xml does not contain an application element")
        text = text.replace("    <application", permission + "    <application", 1)
    manifest.write_text(text)

def dependency_coordinate(declaration: str) -> str:
    match = re.search(r"""["']([^"']+)["']""", declaration)
    if not match:
        fail(f"cannot parse Gradle dependency declaration: {declaration}")
    parts = match.group(1).split(":")
    if len(parts) < 3:
        fail(f"invalid Gradle dependency coordinate: {declaration}")
    return ":".join(parts[:2])

def patch_compile_sdk(text: str) -> str:
    """Configure the explicitly published Android API 37.0 platform."""
    block_pattern = re.compile(
        r"(?ms)^(?P<indent>[ \t]*)compileSdk\s*\{[\s\S]*?^(?P=indent)\}"
    )
    match = block_pattern.search(text)
    if match is None:
        patterns = (
            re.compile(
                r"(?m)^(?P<indent>[ \t]*)compileSdk\s*=\s*(?:flutter\.compileSdkVersion|\d+)\s*$"
            ),
            re.compile(
                r"(?m)^(?P<indent>[ \t]*)compileSdkVersion\s+(?:flutter\.compileSdkVersion|\d+)\s*$"
            ),
            re.compile(
                r"(?m)^(?P<indent>[ \t]*)compileSdk\s+(?:flutter\.compileSdkVersion|\d+)\s*$"
            ),
        )
        match = next(
            (pattern.search(text) for pattern in patterns if pattern.search(text)),
            None,
        )
    if match is None:
        fail("could not find the Android compileSdk declaration to upgrade to API 37.0")

    indent = match.group("indent")
    replacement = "\n".join(
        (
            "{}compileSdk {{".format(indent),
            "{}    version = release(37) {{".format(indent),
            "{}        minorApiLevel = 0".format(indent),
            "{}    }}".format(indent),
            "{}}}".format(indent),
        )
    )
    return text[:match.start()] + replacement + text[match.end():]


def patch_build_gradle(path: Path, groovy: bool) -> None:
    text = path.read_text()
    text = patch_compile_sdk(text)
    text = re.sub(r"minSdk\s*=\s*(?:\d+|flutter\.minSdkVersion)", "minSdk = 26", text)
    text = re.sub(
        r"minSdkVersion\s+(?:\d+|flutter\.minSdkVersion)",
        "minSdkVersion 26",
        text,
    )
    declarations = GROOVY_DEPENDENCIES if groovy else DEPENDENCIES
    missing = [
        declaration
        for declaration in declarations
        if f"{dependency_coordinate(declaration)}:" not in text
    ]

    if missing:
        lines = text.splitlines()
        block_index = next(
            (
                index
                for index, line in enumerate(lines)
                if re.match(r"^\s*dependencies\s*\{\s*$", line)
            ),
            None,
        )
        if block_index is None:
            # Flutter's generated app templates can omit a dependencies block.
            block = ["dependencies {", *["    " + item for item in missing], "}"]
            text = text.rstrip() + "\n\n" + "\n".join(block) + "\n"
        else:
            indent = (
                lines[block_index][
                    : len(lines[block_index]) - len(lines[block_index].lstrip())
                ]
                + "    "
            )
            lines[block_index + 1 : block_index + 1] = [
                indent + item for item in missing
            ]
            text = "\n".join(lines) + ("\n" if text.endswith("\n") else "")

    still_missing = [
        dependency_coordinate(declaration)
        for declaration in declarations
        if f"{dependency_coordinate(declaration)}:" not in text
    ]
    if still_missing:
        fail(
            "failed to add required Android dependencies: "
            + ", ".join(still_missing)
        )
    if not re.search(r"minSdk\s*=\s*26|minSdkVersion\s+26", text):
        fail("could not set Android minSdk to 26 for the ArchiveTune resolver")
    if not re.search(
        r"(?s)compileSdk\s*\{\s*version\s*=\s*release\(37\)\s*\{\s*minorApiLevel\s*=\s*0\s*\}\s*\}",
        text,
    ):
        fail("could not set compileSdk to Android API 37.0")

    path.write_text(text)

def main() -> None:
    if not APP_ROOT.exists():
        fail(
            "generated Android project not found. Run flutter create "
            "--platforms=android --org com.snapix.valotune . first."
        )
    copy_tree(NATIVE_ROOT / "kotlin", MAIN_ROOT / "kotlin")
    copy_tree(NATIVE_ROOT / "assets", MAIN_ROOT / "assets")
    activities = list((MAIN_ROOT / "kotlin").rglob("MainActivity.kt"))
    if not activities:
        fail("MainActivity.kt not found in generated Android project")
    install_main_activity(activities[0])
    patch_manifest(MAIN_ROOT / "AndroidManifest.xml")

    gradle_kts = APP_ROOT / "build.gradle.kts"
    gradle_groovy = APP_ROOT / "build.gradle"
    if gradle_kts.exists():
        patch_build_gradle(gradle_kts, groovy=False)
    elif gradle_groovy.exists():
        patch_build_gradle(gradle_groovy, groovy=True)
    else:
        fail("app/build.gradle.kts or app/build.gradle not found")
    print(
        "[install_android_native_resolver] installed ArchiveTune sources "
        "and verified all Android dependencies"
    )

if __name__ == "__main__":
    main()
