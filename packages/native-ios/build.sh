#!/bin/sh
# Builds the simulator dylib (arm64 + x86_64). Nothing goes into the app's project.
set -e
cd "$(dirname "$0")"
mkdir -p dist
for a in arm64 x86_64; do
  xcrun -sdk iphonesimulator clang -arch $a -mios-simulator-version-min=15.0 -dynamiclib -fobjc-arc -O2 \
    -framework UIKit -framework Foundation -framework QuartzCore -framework CoreGraphics -o dist/leaktrail-native-$a.dylib LeaktrailNative.m
done
lipo -create dist/leaktrail-native-arm64.dylib dist/leaktrail-native-x86_64.dylib -output dist/leaktrail-native.dylib
rm dist/leaktrail-native-arm64.dylib dist/leaktrail-native-x86_64.dylib
codesign -f -s - dist/leaktrail-native.dylib
ls -l dist/leaktrail-native.dylib
