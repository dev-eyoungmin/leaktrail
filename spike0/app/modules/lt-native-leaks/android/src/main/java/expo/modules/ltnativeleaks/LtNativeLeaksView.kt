package expo.modules.ltnativeleaks

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.BitmapDrawable
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.widget.TextView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** A static list that is never cleared: the classic "registry" leak. */
object LtViewRegistry {
  @JvmField val views = mutableListOf<LtNativeLeaksView>()
}

/** An image cache with no size limit: every view adds its bitmap, nothing evicts. */
object LtBitmapCache {
  @JvmField val bitmaps = mutableListOf<Bitmap>()
}

/** A process-wide event bus: views subscribe and never unsubscribe. */
object LtEventBus {
  @JvmField val listeners = mutableListOf<() -> Unit>()
}

class LtNativeLeaksView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private var leaked = false

  init {
    addView(TextView(context).apply {
      text = "native view"
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#e8eef6"))
    }, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  /** "own": a 600x600 bitmap as the background (freed with the view unless the view leaks);
   *  "cache": the same, and also kept in LtBitmapCache forever. */
  fun bitmap(kind: String) {
    if (kind == "none") return
    val b = Bitmap.createBitmap(600, 600, Bitmap.Config.ARGB_8888)
    b.eraseColor(Color.parseColor("#cfe0f5"))
    background = BitmapDrawable(resources, b)
    if (kind == "cache") LtBitmapCache.bitmaps.add(b)
  }

  fun leak(kind: String) {
    if (leaked) return
    leaked = true
    when (kind) {
      "static" -> LtViewRegistry.views.add(this)
      "listener" -> LtEventBus.listeners.add { invalidate() }
      // a delayed task that still points at the view (10 minutes)
      "handler" -> Handler(Looper.getMainLooper()).postDelayed({ invalidate() }, 600_000)
      // a background thread that sleeps 10 minutes and then touches the view
      "thread" -> Thread({
        try { Thread.sleep(600_000) } catch (_: InterruptedException) {}
        post { invalidate() }
      }, "lt-leak-thread").start()
      // a layout listener on the Activity's window that is never removed
      "observer" -> appContext.currentActivity?.window?.decorView?.viewTreeObserver
        ?.addOnGlobalLayoutListener { invalidate() }
      else -> leaked = false
    }
  }
}
