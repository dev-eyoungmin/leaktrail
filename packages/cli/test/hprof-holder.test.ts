// Native holder kinds from real Android heap dump paths (fixture app, anative screen,
// emulator API 36): what leaktrail names as the type and the holder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, holderOf } from '../src/lib/hprof.ts';

const P = {
 "ObserverLeak": [
  {
   "class": "android.view.inputmethod.InputMethodManager$2",
   "via": null
  },
  {
   "class": "android.view.inputmethod.InputMethodManager",
   "via": "this$0"
  },
  {
   "class": "android.view.ViewRootImpl",
   "via": "mCurRootView"
  },
  {
   "class": "android.view.View$AttachInfo",
   "via": "mAttachInfo"
  },
  {
   "class": "android.view.ViewTreeObserver",
   "via": "mTreeObserver"
  },
  {
   "class": "android.view.ViewTreeObserver$CopyOnWriteArray",
   "via": "mOnGlobalLayoutListeners"
  },
  {
   "class": "java.util.ArrayList",
   "via": "mData"
  },
  {
   "class": "java.lang.Object[]",
   "via": "elementData"
  },
  {
   "class": "expo.modules.ltnativeleaks.LtNativeLeaksView$$ExternalSyntheticLambda3",
   "via": "[1]"
  },
  {
   "class": "expo.modules.ltnativeleaks.LtNativeLeaksView",
   "via": "f$0"
  }
 ],
 "ListenerLeak": [
  {
   "class": "class expo.modules.ltnativeleaks.LtEventBus",
   "via": null
  },
  {
   "class": "java.util.ArrayList",
   "via": "static listeners"
  },
  {
   "class": "java.lang.Object[]",
   "via": "elementData"
  },
  {
   "class": "expo.modules.ltnativeleaks.LtNativeLeaksView$$ExternalSyntheticLambda0",
   "via": "[0]"
  },
  {
   "class": "expo.modules.ltnativeleaks.LtNativeLeaksView",
   "via": "f$0"
  }
 ],
 "HandlerLeak": [
  {
   "class": "android.app.ActivityThread$H",
   "via": null
  },
  {
   "class": "android.os.MessageQueue",
   "via": "mQueue"
  },
  {
   "class": "android.os.Message",
   "via": "mMessages"
  },
  {
   "class": "android.os.Message",
   "via": "next"
  },
  {
   "class": "expo.modules.ltnativeleaks.LtNativeLeaksView$$ExternalSyntheticLambda1",
   "via": "callback"
  },
  {
   "class": "expo.modules.ltnativeleaks.LtNativeLeaksView",
   "via": "f$0"
  }
 ],
 "ThreadLeak": [
  {
   "class": "thread \"lt-leak-thread\"",
   "via": null
  },
  {
   "class": "expo.modules.ltnativeleaks.LtNativeLeaksView",
   "via": "stack"
  }
 ],
 "StaticLeak": [
  {
   "class": "class expo.modules.ltnativeleaks.LtViewRegistry",
   "via": null
  },
  {
   "class": "java.util.ArrayList",
   "via": "static views"
  },
  {
   "class": "java.lang.Object[]",
   "via": "elementData"
  },
  {
   "class": "expo.modules.ltnativeleaks.LtNativeLeaksView",
   "via": "[0]"
  }
 ]
};
const h = (p: any) => { const x = holderOf(p); return x && `${x.class} .${x.field}`; };

test('static list, singleton listener, queued Handler message', () => {
  assert.equal(classify(P.StaticLeak), 'native-static');
  assert.equal(h(P.StaticLeak), 'expo.modules.ltnativeleaks.LtViewRegistry .static views');
  assert.equal(classify(P.ListenerLeak), 'native-listener');
  assert.equal(h(P.ListenerLeak), 'expo.modules.ltnativeleaks.LtEventBus .static listeners');
  assert.equal(classify(P.HandlerLeak), 'native-handler');
  assert.equal(h(P.HandlerLeak), 'expo.modules.ltnativeleaks.LtNativeLeaksView .Handler.post callback (still queued)');
});

test('a queued message behind another one (.next) names the code that posted it', () => {
  const p = [...P.HandlerLeak];
  const m = p.findIndex((s) => s.class === 'android.os.Message');
  p.splice(m + 1, 0, { class: 'android.os.Message', via: 'next' });
  assert.equal(h(p), 'expo.modules.ltnativeleaks.LtNativeLeaksView .Handler.post callback (still queued)');
});

test('a sleeping thread that holds the view', () => {
  assert.equal(classify(P.ThreadLeak), 'native-thread');
  assert.equal(h(P.ThreadLeak), 'thread "lt-leak-thread" .running code (a local variable)');
});

test('a listener list that belongs to Android (the window\'s layout listeners)', () => {
  assert.equal(classify(P.ObserverLeak), 'native-listener');
  assert.equal(h(P.ObserverLeak), 'android.view.ViewTreeObserver .mOnGlobalLayoutListeners');
});
