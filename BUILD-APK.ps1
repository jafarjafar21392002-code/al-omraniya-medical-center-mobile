param([switch]$Local, [switch]$LowMemory, [string]$Architectures = 'arm64-v8a')
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'scripts\Common.ps1')
Require-Command 'npm.cmd'
Push-Location (Join-Path $PSScriptRoot 'mobile')
try {
    & npx.cmd tsc --noEmit
    if ($LASTEXITCODE -ne 0) { throw 'Mobile typecheck failed' }
    if ($Local) {
        Require-Command 'java'
        Require-Command 'python'
        if (-not $env:AMRONIYA_KEYSTORE -or -not $env:AMRONIYA_KEY_ALIAS -or -not $env:AMRONIYA_STORE_PASSWORD) { throw 'Set the three AMRONIYA signing variables in a protected session.' }
        $env:NODE_ENV = 'production'
        if (-not $env:ANDROID_HOME -or -not (Test-Path $env:ANDROID_HOME)) { throw 'Set ANDROID_HOME to your installed Android SDK for a local build.' }
        if ($Architectures -notmatch '^(arm64-v8a|armeabi-v7a|x86|x86_64)(,(arm64-v8a|armeabi-v7a|x86|x86_64))*$') { throw 'Invalid Android architecture list.' }
        & npx.cmd expo prebuild --platform android --no-install
        if ($LASTEXITCODE -ne 0) { throw 'Android native generation failed' }
        Push-Location android
        try {
            $GradleArguments = @(':app:assembleRelease','-Pandroid.enableMinifyInReleaseBuilds=false','--no-build-cache','--no-daemon',("-PreactNativeArchitectures=" + $Architectures),'-I',(Join-Path $PSScriptRoot 'scripts\android-architectures.gradle'))
            if ($LowMemory) { $GradleArguments += @('--max-workers=1','-Pkotlin.compiler.execution.strategy=in-process','-Dorg.gradle.jvmargs=-Xmx1536m','-I',(Join-Path $PSScriptRoot 'scripts\android-low-memory.gradle')) }
            & .\gradlew.bat @GradleArguments
            if ($LASTEXITCODE -ne 0) { throw 'Local APK build failed. Inspect the Gradle error.' }
        } finally { Pop-Location }
        $Tools = Join-Path $env:ANDROID_HOME 'build-tools\37.0.0'
        $Unsigned = 'android\app\build\outputs\apk\release\app-release-unsigned.apk'
        $Output = Join-Path $PSScriptRoot 'release'
        New-Item -Path $Output -ItemType Directory -Force | Out-Null
        $Apk = Join-Path $Output 'Al-Amroniya.apk'
        $Aligned = Join-Path $Output 'aligned.apk'
        & "$Tools\zipalign.exe" -P 16 -f 4 $Unsigned $Aligned
        if ($LASTEXITCODE -ne 0) { throw 'Alignment failed' }
        & "$Tools\apksigner.bat" sign --ks $env:AMRONIYA_KEYSTORE --ks-key-alias $env:AMRONIYA_KEY_ALIAS --ks-pass env:AMRONIYA_STORE_PASSWORD --key-pass env:AMRONIYA_STORE_PASSWORD --v4-signing-enabled false --out $Apk $Aligned
        if ($LASTEXITCODE -ne 0) { throw 'Signing failed' }
        $Report = & "$Tools\apksigner.bat" verify --verbose --print-certs $Apk
        if ($LASTEXITCODE -ne 0 -or ($Report -match 'CN=Android Debug')) { throw 'Unexpected signing certificate' }
        $Report
        & "$Tools\zipalign.exe" -c -P 16 4 $Apk
        if ($LASTEXITCODE -ne 0) { throw 'Alignment verification failed' }
        & python (Join-Path $PSScriptRoot 'scripts\verify-apk.py') $Apk
        if ($LASTEXITCODE -ne 0) { throw 'Structural checks failed' }
        Get-FileHash -Algorithm SHA256 $Apk
    } else {
        & npx.cmd eas-cli@latest build --platform android --profile preview
        if ($LASTEXITCODE -ne 0) { throw 'APK build failed. EAS requires your Expo account and project/signing configuration. Alternatively use BUILD-APK.ps1 -Local with Android SDK installed.' }
    }
} finally { Pop-Location }
