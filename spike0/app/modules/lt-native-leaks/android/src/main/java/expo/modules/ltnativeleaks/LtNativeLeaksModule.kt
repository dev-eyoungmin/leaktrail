package expo.modules.ltnativeleaks

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Test fixture for leaktrail's Android native layer: views that leak on purpose.
class LtNativeLeaksModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LtNativeLeaks")

    // C++ memory kept on every call (leak) and C++ memory freed (control)
    Function("nativeKeep") { kb: Int -> LtNative.keep(kb) }
    Function("nativeScratch") { kb: Int -> LtNative.scratch(kb) }
    Function("nativeKeepSmall") { count: Int, bytes: Int -> LtNative.keepSmall(count, bytes) }

    View(LtNativeLeaksView::class) {
      // "static" | "listener" | "handler" | "thread" | "observer" | "none"
      Prop("leak") { view: LtNativeLeaksView, leak: String ->
        view.leak(leak)
      }
      // "own" | "cache" | "none": a 600x600 bitmap (image memory tests)
      Prop("bitmap") { view: LtNativeLeaksView, bitmap: String ->
        view.bitmap(bitmap)
      }
    }
  }
}
