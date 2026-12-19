/** Detox config for checking leaktrail's E2E helper against this test app.
 *  Run: leaktrail e2e --port 8092 -- npx detox test -c android.att.debug
 *  iOS (simulator, the Debug build from `npx expo run:ios --port 8092`; Detox adds its
 *  framework at launch, so the app is not rebuilt for it):
 *       leaktrail e2e --port 8092 -- npx detox test -c ios.sim.debug */
module.exports = {
  testRunner: { args: { $0: 'jest', config: 'e2e/jest.config.js' }, jest: { setupTimeout: 240000 } },
  apps: {
    'android.debug': {
      type: 'android.apk',
      binaryPath: 'android/app/build/outputs/apk/debug/app-debug.apk',
      testBinaryPath: 'android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk',
      build: 'cd android && ./gradlew assembleDebug assembleAndroidTest -DtestBuildType=debug -PreactNativeDevServerPort=8092 -PreactNativeArchitectures=arm64-v8a',
      reversePorts: [8092],
    },
    'ios.debug': {
      type: 'ios.app',
      binaryPath: process.env.FIXTURE_IOS_APP || 'ios/build/Build/Products/Debug-iphonesimulator/app.app',
    },
  },
  devices: {
    emulator: { type: 'android.attached', device: { adbName: 'emulator-5554' } },
    simulator: { type: 'ios.simulator', device: process.env.FIXTURE_IOS_UDID ? { id: process.env.FIXTURE_IOS_UDID } : { type: 'iPhone 18 Pro' } },
  },
  configurations: {
    'android.att.debug': { device: 'emulator', app: 'android.debug' },
    'ios.sim.debug': { device: 'simulator', app: 'ios.debug' },
  },
};
