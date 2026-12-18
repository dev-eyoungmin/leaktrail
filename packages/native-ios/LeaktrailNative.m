// leaktrail native layer (F2), iOS simulator spike.
// Loaded into a development app at launch with DYLD_INSERT_LIBRARIES: nothing
// is added to the app's project. Watches Fabric component views that React
// Native deleted and reports the ones that stay alive.
//
// How Fabric lets a view go (RCTComponentViewRegistry.mm, RN 0.88):
//   delete:  view.tag = 0, then either the recycle pool keeps it
//            (prepareForRecycle) or the registry drops its last reference.
//   reuse:   view.tag = <new tag>.
// So: tag set to 0 → deleted (watch it weakly); prepareForRecycle → pooled by
// design (not a leak); tag set non-zero → in use again. A deleted view that is
// not pooled and still alive after the grace period is a native suspect.
//
// Cost: one associated object per deleted view, a scan of deleted-and-alive
// views every 2 s on the main thread (the scan drops freed views first).
#import <UIKit/UIKit.h>
#import <objc/runtime.h>

static const double kGraceSeconds = 10.0;

@interface LTNativeRecord : NSObject
@property (nonatomic, weak) UIView *view;
@property (nonatomic, copy) NSString *cls, *testID, *nativeId, *label;
@property (nonatomic) NSInteger tag;
@property (nonatomic) CFTimeInterval at;
@property (nonatomic) BOOL pooled, reused;
@end
@implementation LTNativeRecord
@end

static NSMutableArray<LTNativeRecord *> *gLive; // deleted, maybe alive
static NSMutableArray *gTestRetained; // test mode only: simulates a library that keeps views
static NSString *gTestRetainId;
static char kRecKey;
static unsigned long gDeleted, gPooled, gFreed, gReused;
static double gScanMs, gMaxScanMs;
static IMP gOrigSetTag, gOrigPrepare;

static double gHookMs, gHookBurstMs, gHookMaxBurstMs;
static CFTimeInterval gBurstAt;

static unsigned long gCalls;
static NSString *gInstallInfo = @"";
static void lt_setTag(UIView *self, SEL _cmd, NSInteger tag) {
  gCalls++;
  NSInteger old = self.tag;
  ((void (*)(id, SEL, NSInteger))gOrigSetTag)(self, _cmd, tag);
  if (tag == 0 && old != 0) {
    // inside React's mount transaction: record only what is needed to tell
    // later whether it is still alive; names are read for suspects only
    CFTimeInterval t0 = CACurrentMediaTime();
    LTNativeRecord *r = [LTNativeRecord new];
    r.view = self;
    r.tag = old;
    r.at = t0;
    objc_setAssociatedObject(self, &kRecKey, r, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    [gLive addObject:r];
    gDeleted++;
    if (gTestRetainId && [[(id)self valueForKey:@"nativeId"] isEqual:gTestRetainId]) [gTestRetained addObject:self];
    double ms = (CACurrentMediaTime() - t0) * 1000;
    gHookMs += ms;
    if (t0 - gBurstAt > 0.016) { gBurstAt = t0; gHookBurstMs = 0; } // ~one frame
    gHookBurstMs += ms;
    if (gHookBurstMs > gHookMaxBurstMs) gHookMaxBurstMs = gHookBurstMs;
  } else if (tag != 0 && old == 0) {
    LTNativeRecord *r = objc_getAssociatedObject(self, &kRecKey);
    if (r) {
      r.reused = YES;
      gReused++;
      objc_setAssociatedObject(self, &kRecKey, nil, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    }
  }
}

static void lt_prepareForRecycle(UIView *self, SEL _cmd) {
  ((void (*)(id, SEL))gOrigPrepare)(self, _cmd);
  LTNativeRecord *r = objc_getAssociatedObject(self, &kRecKey);
  if (r && !r.pooled) {
    r.pooled = YES;
    gPooled++;
  }
}

static NSString *outPath(void) { return [NSTemporaryDirectory() stringByAppendingPathComponent:@"leaktrail-native.json"]; }

static void scan(void) {
  CFTimeInterval t0 = CACurrentMediaTime();
  NSMutableArray *keep = [NSMutableArray arrayWithCapacity:gLive.count];
  NSMutableDictionary<NSString *, NSMutableDictionary *> *groups = [NSMutableDictionary new];
  NSUInteger alive = 0;
  for (LTNativeRecord *r in gLive) {
    UIView *v = r.view;
    if (!v) { gFreed++; continue; }
    if (r.reused || r.pooled) continue; // pooled: kept by Fabric on purpose (bounded), reuse clears it
    [keep addObject:r];
    alive++;
    if (t0 - r.at < kGraceSeconds) continue;
    if (!r.cls) {
      r.cls = NSStringFromClass(object_getClass(v));
      r.testID = v.accessibilityIdentifier;
      r.label = v.accessibilityLabel;
      if ([v respondsToSelector:@selector(nativeId)]) r.nativeId = [(id)v valueForKey:@"nativeId"];
    }
    NSString *key = [NSString stringWithFormat:@"%@|%@|%@", r.cls, r.testID ?: @"", r.nativeId ?: @""];
    NSMutableDictionary *g = groups[key];
    if (!g) {
      g = [@{ @"class": r.cls, @"testID": r.testID ?: [NSNull null], @"nativeID": r.nativeId ?: [NSNull null], @"label": r.label ?: [NSNull null], @"count": @0, @"oldestS": @0, @"tags": [NSMutableArray new], @"inWindow": @NO, @"hasSuperview": @NO } mutableCopy];
      groups[key] = g;
    }
    g[@"count"] = @([g[@"count"] integerValue] + 1);
    g[@"oldestS"] = @(MAX([g[@"oldestS"] doubleValue], round((t0 - r.at) * 10) / 10));
    if ([g[@"tags"] count] < 5) [g[@"tags"] addObject:@(r.tag)];
    if (v.window) g[@"inWindow"] = @YES;
    if (v.superview) g[@"hasSuperview"] = @YES;
  }
  gLive = keep;
  double ms = (CACurrentMediaTime() - t0) * 1000;
  gScanMs += ms;
  if (ms > gMaxScanMs) gMaxScanMs = ms;
  NSDictionary *out = @{
    @"version": @"0.1.0-dev",
    @"pid": @(getpid()),
    @"bundle": NSBundle.mainBundle.bundleIdentifier ?: @"",
    @"t": @([[NSDate date] timeIntervalSince1970] * 1000),
    @"graceS": @(kGraceSeconds),
    @"deleted": @(gDeleted), @"pooled": @(gPooled), @"freed": @(gFreed), @"reused": @(gReused), @"aliveNotPooled": @(alive),
    @"suspects": [groups.allValues sortedArrayUsingDescriptors:@[ [NSSortDescriptor sortDescriptorWithKey:@"count" ascending:NO] ]],
    @"debug": @{ @"calls": @(gCalls), @"install": gInstallInfo },
    @"cost": @{ @"scanMsTotal": @(round(gScanMs * 100) / 100), @"scanMaxMs": @(round(gMaxScanMs * 1000) / 1000), @"hookMsTotal": @(round(gHookMs * 100) / 100), @"hookMaxFrameMs": @(round(gHookMaxBurstMs * 1000) / 1000) },
  };
  NSData *d = [NSJSONSerialization dataWithJSONObject:out options:0 error:nil];
  [d writeToFile:outPath() atomically:YES];
}

// ---- in-app notice (F11, opt-in: `--toast`) ----
// The CLI writes tmp/leaktrail-toast.json ({ "text": "..." }) into the app's data
// container after a Confirm that found leaks; this shows it for 4 s at the bottom,
// on top of the app, without taking touches, then removes the view. Simulator
// only (this library is loaded only by `leaktrail native --launch`).
static NSString *toastPath(void) { return [NSTemporaryDirectory() stringByAppendingPathComponent:@"leaktrail-toast.json"]; }
static UIView *gToast;

/** The leaktrail mark (website/src/assets/leaktrail-mark-black.svg), drawn at 20 pt. */
static CALayer *markLayer(void) {
  CALayer *root = [CALayer layer];
  root.frame = CGRectMake(0, 0, 20, 20);
  CGFloat k = 20.0 / 64.0;
  UIColor *ink = [UIColor colorWithRed:0x14 / 255.0 green:0x14 / 255.0 blue:0x16 / 255.0 alpha:1];
  UIBezierPath *arrows = [UIBezierPath bezierPath];
  [arrows moveToPoint:CGPointMake(17, 18)]; [arrows addLineToPoint:CGPointMake(5, 32)]; [arrows addLineToPoint:CGPointMake(17, 46)];
  [arrows moveToPoint:CGPointMake(47, 18)]; [arrows addLineToPoint:CGPointMake(59, 32)]; [arrows addLineToPoint:CGPointMake(47, 46)];
  UIBezierPath *drop = [UIBezierPath bezierPath];
  [drop moveToPoint:CGPointMake(32, 20)];
  [drop addCurveToPoint:CGPointMake(40.68, 38.2) controlPoint1:CGPointMake(36.2, 25.88) controlPoint2:CGPointMake(40.68, 31.2)];
  [drop addArcWithCenter:CGPointMake(32, 38.2) radius:8.68 startAngle:0 endAngle:M_PI clockwise:YES];
  [drop addCurveToPoint:CGPointMake(32, 20) controlPoint1:CGPointMake(23.32, 31.2) controlPoint2:CGPointMake(27.8, 25.88)];
  [drop closePath];
  CGAffineTransform t = CGAffineTransformMakeScale(k, k);
  [arrows applyTransform:t]; [drop applyTransform:t];
  CAShapeLayer *a = [CAShapeLayer layer];
  a.path = arrows.CGPath; a.fillColor = nil; a.strokeColor = ink.CGColor; a.lineWidth = 6.5 * k; a.lineCap = kCALineCapRound; a.lineJoin = kCALineJoinRound;
  CAShapeLayer *d = [CAShapeLayer layer];
  d.path = drop.CGPath; d.fillColor = ink.CGColor;
  [root addSublayer:a]; [root addSublayer:d];
  return root;
}

static UIWindow *keyWindow(void) {
  for (UIScene *sc in UIApplication.sharedApplication.connectedScenes) {
    if (![sc isKindOfClass:UIWindowScene.class]) continue;
    for (UIWindow *w in ((UIWindowScene *)sc).windows) if (w.isKeyWindow) return w;
  }
  return nil;
}

static void showToast(NSString *name, NSString *rest) {
  UIWindow *w = keyWindow();
  if (!w) return;
  [gToast removeFromSuperview];
  UIView *pill = [UIView new];
  pill.userInteractionEnabled = NO; // never takes a touch from the app
  pill.backgroundColor = [UIColor colorWithRed:242 / 255.0 green:242 / 255.0 blue:247 / 255.0 alpha:0.97];
  pill.layer.shadowColor = UIColor.blackColor.CGColor;
  pill.layer.shadowOpacity = 0.12; pill.layer.shadowRadius = 9; pill.layer.shadowOffset = CGSizeMake(0, 3);
  UILabel *l = [UILabel new];
  NSMutableAttributedString *s = [[NSMutableAttributedString alloc] initWithString:name ?: @"" attributes:@{ NSFontAttributeName: [UIFont systemFontOfSize:15 weight:UIFontWeightSemibold] }];
  [s appendAttributedString:[[NSAttributedString alloc] initWithString:rest ?: @"" attributes:@{ NSFontAttributeName: [UIFont systemFontOfSize:15] }]];
  l.attributedText = s;
  l.textColor = [UIColor colorWithRed:28 / 255.0 green:28 / 255.0 blue:30 / 255.0 alpha:1];
  l.lineBreakMode = NSLineBreakByTruncatingMiddle;
  CGFloat maxW = MIN(w.bounds.size.width - 32, 520);
  CGSize ts = [l sizeThatFits:CGSizeMake(maxW - 12 - 20 - 9 - 16, 40)];
  CGFloat tw = MIN(ts.width, maxW - 12 - 20 - 9 - 16), h = 40;
  pill.frame = CGRectMake(0, 0, 12 + 20 + 9 + tw + 16, h);
  pill.layer.cornerRadius = h / 2;
  CALayer *m = markLayer();
  m.frame = CGRectMake(12, (h - 20) / 2, 20, 20);
  [pill.layer addSublayer:m];
  l.frame = CGRectMake(12 + 20 + 9, (h - ts.height) / 2, tw, ts.height);
  [pill addSubview:l];
  CGFloat bottom = w.safeAreaInsets.bottom > 0 ? w.safeAreaInsets.bottom + 24 : 32;
  pill.center = CGPointMake(w.bounds.size.width / 2, w.bounds.size.height - bottom - h / 2);
  pill.alpha = 0;
  [w addSubview:pill];
  gToast = pill;
  // short fade in and out, no movement (calm UI)
  [UIView animateWithDuration:0.15 animations:^{ pill.alpha = 1; }];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(4.0 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [UIView animateWithDuration:0.2 animations:^{ pill.alpha = 0; } completion:^(__unused BOOL f) {
      [pill removeFromSuperview];
      if (gToast == pill) gToast = nil;
    }];
  });
}

static void checkToast(void) {
  NSString *p = toastPath();
  if (![[NSFileManager defaultManager] fileExistsAtPath:p]) return;
  NSData *d = [NSData dataWithContentsOfFile:p];
  [[NSFileManager defaultManager] removeItemAtPath:p error:nil];
  NSDictionary *j = d ? [NSJSONSerialization JSONObjectWithData:d options:0 error:nil] : nil;
  if (![j isKindOfClass:NSDictionary.class]) return;
  NSString *name = [j[@"name"] isKindOfClass:NSString.class] ? j[@"name"] : @"";
  NSString *rest = [j[@"rest"] isKindOfClass:NSString.class] ? j[@"rest"] : @"";
  if (name.length || rest.length) showToast(name, rest);
}

static BOOL install(void) {
  Class c = NSClassFromString(@"RCTViewComponentView");
  if (!c) return NO;
  Method setTag = class_getInstanceMethod(c, @selector(setTag:));
  gOrigSetTag = method_getImplementation(setTag);
  // add on RCTViewComponentView itself so plain UIViews are untouched
  BOOL added = class_addMethod(c, @selector(setTag:), (IMP)lt_setTag, method_getTypeEncoding(setTag));
  if (!added) method_setImplementation(class_getInstanceMethod(c, @selector(setTag:)), (IMP)lt_setTag);
  gInstallInfo = [NSString stringWithFormat:@"%@ added=%d image=%s", NSStringFromClass(c), added, class_getImageName(c)];
  Method prep = class_getInstanceMethod(c, @selector(prepareForRecycle));
  if (prep) {
    gOrigPrepare = method_getImplementation(prep);
    method_setImplementation(prep, (IMP)lt_prepareForRecycle);
  }
  [NSTimer scheduledTimerWithTimeInterval:2.0 repeats:YES block:^(__unused NSTimer *t) { scan(); }];
  // a stat of one small file twice a second; nothing else runs until the CLI writes it
  [NSTimer scheduledTimerWithTimeInterval:0.5 repeats:YES block:^(__unused NSTimer *t) { checkToast(); }];
  NSLog(@"[leaktrail-native] watching Fabric views in %@ → %@", NSBundle.mainBundle.bundleIdentifier, outPath());
  return YES;
}

__attribute__((constructor)) static void leaktrail_native_init(void) {
  gLive = [NSMutableArray new];
  gTestRetained = [NSMutableArray new];
  const char *tr = getenv("LEAKTRAIL_NATIVE_TEST_RETAIN");
  if (tr && *tr) gTestRetainId = [NSString stringWithUTF8String:tr];
  [[NSFileManager defaultManager] removeItemAtPath:outPath() error:nil];
  [[NSFileManager defaultManager] removeItemAtPath:toastPath() error:nil];
  dispatch_async(dispatch_get_main_queue(), ^{
    if (install()) return;
    // React may be in a framework that loads later: try again after launch
    __block id obs = [[NSNotificationCenter defaultCenter] addObserverForName:UIApplicationDidFinishLaunchingNotification object:nil queue:nil usingBlock:^(__unused NSNotification *n) {
      if (!install()) NSLog(@"[leaktrail-native] RCTViewComponentView not found: not a Fabric app?");
      [[NSNotificationCenter defaultCenter] removeObserver:obs];
    }];
  });
}
