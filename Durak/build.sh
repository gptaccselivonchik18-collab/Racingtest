set -eu
cd "$(dirname "$0")"
app=Payload/Durak.app
mkdir -p "$app"
xcrun --sdk iphoneos swiftc -swift-version 5 -target arm64-apple-ios16.0 -sdk "$(xcrun --sdk iphoneos --show-sdk-path)" -O main.swift -o "$app/Durak"
cp index.html "$app/"
python3 - <<'PY'
import plistlib
with open('Payload/Durak.app/Info.plist','wb') as f:
 plistlib.dump(dict(CFBundleExecutable='Durak',CFBundleDisplayName='Пики',CFBundleName='Durak',CFBundleIdentifier='app.cards.piki.review',CFBundleVersion='1',CFBundleShortVersionString='0.1',CFBundlePackageType='APPL',CFBundleInfoDictionaryVersion='6.0',CFBundleSupportedPlatforms=['iPhoneOS'],MinimumOSVersion='16.0',UIDeviceFamily=[1],LSRequiresIPhoneOS=True,UILaunchScreen={},UISupportedInterfaceOrientations=['UIInterfaceOrientationPortrait'],NSPhotoLibraryUsageDescription='Выбор записи партии для локального анализа',NSCameraUsageDescription='Снимок карт для разбора',NSMicrophoneUsageDescription='Запись видео через системную камеру'),f)
PY
plutil -lint "$app/Info.plist"
ditto -c -k --keepParent Payload Durak.ipa
unzip -t Durak.ipa
