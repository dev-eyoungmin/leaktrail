import { useEffect, useState } from 'react';
import { AppState, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { store } from './src/store';
import { useClock } from './src/hooks';

// LEAK 1: interval never cleared; its callback captures setTick (bound to the fiber).
function TickerBadge() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    setInterval(() => setTick((t) => t + 1), 1000);
  }, []);
  return <Text style={s.body}>tick {tick}</Text>;
}
function TimerLeakScreen() {
  return (
    <View>
      <Text style={s.h}>Timer leak</Text>
      <TickerBadge />
    </View>
  );
}

// LEAK 2: subscribes to a global store, never unsubscribes.
function StoreCounter() {
  const [v, setV] = useState(store.get());
  useEffect(() => {
    store.subscribe((nv) => setV(nv));
  }, []);
  return <Text style={s.body}>store {v}</Text>;
}
function StoreLeakScreen() {
  return (
    <View>
      <Text style={s.h}>Store leak</Text>
      <StoreCounter />
    </View>
  );
}


// LEAK 3: cleanup exists but is wrong (returns the unsubscribe function instead
// of calling it). Passes "has cleanup" lint checks.
function WrongCleanupCounter() {
  const [v, setV] = useState(store.get());
  useEffect(() => {
    const unsub = store.subscribe((nv) => setV(nv));
    return () => {
      unsub;
    };
  }, []);
  return <Text style={s.body}>wrong cleanup {v}</Text>;
}
function WrongCleanupScreen() {
  return (
    <View>
      <Text style={s.h}>Wrong cleanup</Text>
      <WrongCleanupCounter />
    </View>
  );
}

// LEAK 4: RN event listener never removed.
function AppStateBadge() {
  const [st, setSt] = useState<string>(String(AppState.currentState));
  useEffect(() => {
    AppState.addEventListener('change', (next) => setSt(next));
  }, []);
  return <Text style={s.body}>app state {st}</Text>;
}
function ListenerLeakScreen() {
  return (
    <View>
      <Text style={s.h}>Listener leak</Text>
      <AppStateBadge />
    </View>
  );
}

// LEAK 5: module variable keeps the last setter (imperative-API singleton pattern).
let lastSetter: ((v: number) => void) | null = null;
export function bumpLast() {
  lastSetter?.(Date.now());
}
function LastSetterLabel() {
  const [v, setV] = useState(0);
  lastSetter = setV;
  return <Text style={s.body}>last {v}</Text>;
}
function GlobalRefScreen() {
  return (
    <View>
      <Text style={s.h}>Global reference</Text>
      <LastSetterLabel />
    </View>
  );
}

// LEAK 6: cross-file custom hook with an interval.
function ClockLabel() {
  const now = useClock();
  return <Text style={s.body}>clock {now % 100000}</Text>;
}
function HookLeakScreen() {
  return (
    <View>
      <Text style={s.h}>Hook leak</Text>
      <ClockLabel />
    </View>
  );
}

// LEAK 7: heavy state (≈100k small objects) kept by a missed unsubscribe.
function HeavyFeed() {
  const [items] = useState(() => Array.from({ length: 100000 }, (_, i) => ({ id: i, title: 'item ' + i })));
  const [v, setV] = useState(0);
  useEffect(() => {
    // the listener reads `items`, so the closure keeps the list alive
    store.subscribe((nv) => setV(nv + items.length));
  }, []);
  return <Text style={s.body}>feed {items.length} / {v}</Text>;
}
function HeavyLeakScreen() {
  return (
    <View>
      <Text style={s.h}>Heavy leak</Text>
      <HeavyFeed />
    </View>
  );
}

// NOT A LEAK: one-shot timer that fires 2 s after unmount, then lets go.
function LateUpdate() {
  const [v, setV] = useState(0);
  useEffect(() => {
    setTimeout(() => setV(1), 2000);
  }, []);
  return <Text style={s.body}>late {v}</Text>;
}
function AsyncScreen() {
  return (
    <View>
      <Text style={s.h}>Pending async</Text>
      <LateUpdate />
    </View>
  );
}

// CLEAN listener
function CleanAppState() {
  const [st, setSt] = useState<string>(String(AppState.currentState));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => setSt(next));
    return () => sub.remove();
  }, []);
  return <Text style={s.body}>app state {st}</Text>;
}

// CLEAN: same patterns, properly cleaned up.
function CleanTicker() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return <Text style={s.body}>tick {tick}</Text>;
}
function CleanStore() {
  const [v, setV] = useState(store.get());
  useEffect(() => store.subscribe((nv) => setV(nv)), []);
  return <Text style={s.body}>store {v}</Text>;
}
function CleanScreen() {
  return (
    <View>
      <Text style={s.h}>Clean</Text>
      <CleanTicker />
      <CleanStore />
      <CleanAppState />
    </View>
  );
}

function Row({ i }: { i: number }) {
  return <Text style={s.row}>row {i}</Text>;
}
function BigScreen() {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {Array.from({ length: 2000 }, (_, i) => <Row key={i} i={i} />)}
    </View>
  );
}

// Worst case for the watcher: 2000 stateful rows (every row is watched).
function StatefulRow({ i }: { i: number }) {
  const [n] = useState(i);
  return <Text style={s.row}>row {n}</Text>;
}
function BigStatefulScreen() {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {Array.from({ length: 2000 }, (_, i) => <StatefulRow key={i} i={i} />)}
    </View>
  );
}

// LEAK 8: in a list of 500 stateful rows, only the selected row subscribes
// and never unsubscribes. A watcher that samples "the first N of a type"
// misses it; leaktrail watches every instance.
function SelectableRow({ i, selected }: { i: number; selected: boolean }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (selected) store.subscribe((nv) => setV(nv));
  }, [selected]);
  return <Text style={s.row}>{selected ? 'sel ' + v : 'row ' + i}</Text>;
}
function SelectedRowScreen() {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {Array.from({ length: 500 }, (_, i) => <SelectableRow key={i} i={i} selected={i === 400} />)}
    </View>
  );
}

function HomeScreen() {
  return <Text style={s.h}>Home</Text>;
}

const SCREENS = {
  home: HomeScreen,
  timer: TimerLeakScreen,
  store: StoreLeakScreen,
  wrong: WrongCleanupScreen,
  listener: ListenerLeakScreen,
  global: GlobalRefScreen,
  hook: HookLeakScreen,
  heavy: HeavyLeakScreen,
  async: AsyncScreen,
  clean: CleanScreen,
  big: BigScreen,
  bigstate: BigStatefulScreen,
  selrow: SelectedRowScreen,
  native: NativeLeakScreen,
  anative: AndroidNativeScreen,
} as const;
type Name = keyof typeof SCREENS;

export default function App() {
  const [screen, setScreen] = useState<Name>('home');
  useEffect(() => {
    (globalThis as any).__spike_nav = (n: Name) => setScreen(n);
  }, []);
  const Screen = SCREENS[screen];
  return (
    <View style={s.root}>
      <View style={s.nav}>
        {(Object.keys(SCREENS) as Name[]).map((n) => (
          <Pressable key={n} onPress={() => setScreen(n)} style={s.btn}>
            <Text style={[s.btnText, n === screen && s.on]}>{n}</Text>
          </Pressable>
        ))}
      </View>
      <Screen key={screen} />
      <Text style={s.foot}>listeners {store.listenerCount()}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, paddingTop: 80, paddingHorizontal: 24, backgroundColor: '#fff' },
  nav: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 24 },
  btn: { paddingVertical: 6 },
  btnText: { fontSize: 16, color: '#1a73e8' },
  on: { fontWeight: '700' },
  h: { fontSize: 22, fontWeight: '600', marginBottom: 8 },
  body: { fontSize: 16 },
  row: { fontSize: 4, width: 18 },
  foot: { marginTop: 24, color: '#888' },
});

// ---- native layer test (kept at the end so the leak lines above stay put) ----
import { requireNativeViewManager, requireOptionalNativeModule } from 'expo-modules-core';

const ExpoImageView: any = requireOptionalNativeModule('ExpoImage') ? requireNativeViewManager('ExpoImage') : View;

// Native layer test: the view with nativeID "lt-test-retain" is kept by the
// leaktrail dylib's test mode (LEAKTRAIL_NATIVE_TEST_RETAIN), like a native
// library that holds on to a view. The others must be freed or pooled.
function NativeLeakScreen() {
  return (
    <View>
      <Text style={s.h}>Native</Text>
      <View nativeID="lt-test-retain" testID="RetainedCard" style={{ width: 120, height: 40, backgroundColor: '#fde' }} collapsable={false} />
      {/* Expo views are never pooled: one is kept by the test mode, one must be freed */}
      <ExpoImageView nativeID="lt-test-retain-expo" testID="RetainedPhoto" style={{ width: 60, height: 60, backgroundColor: '#eef' }} />
      <ExpoImageView nativeID="plain-expo" testID="FreedPhoto" style={{ width: 60, height: 60, backgroundColor: '#efe' }} />
      {Array.from({ length: 20 }, (_, i) => (
        <View key={i} nativeID={'plain-' + i} style={{ width: 20 + i, height: 4, backgroundColor: '#ddd', marginTop: 2 }} collapsable={false} />
      ))}
    </View>
  );
}

// ---- Android native layer test (debug build only: Expo Go has no LtNativeLeaks) ----
// modules/lt-native-leaks: views that leak on purpose after React Native deletes
// them (a static list, a listener on a singleton, a delayed Handler task, a sleeping
// thread, a layout listener on the Activity's window).

const LtLeakView: any = requireOptionalNativeModule('LtNativeLeaks') ? requireNativeViewManager('LtNativeLeaks') : null;

function AndroidNativeScreen() {
  if (!LtLeakView) return <Text style={s.body}>needs the Android debug build (LtNativeLeaks module)</Text>;
  return (
    <View>
      <Text style={s.h}>Android native</Text>
      <LtLeakView leak="static" testID="StaticLeak" style={{ height: 30, marginBottom: 4 }} />
      <LtLeakView leak="listener" testID="ListenerLeak" style={{ height: 30, marginBottom: 4 }} />
      <LtLeakView leak="handler" testID="HandlerLeak" style={{ height: 30, marginBottom: 4 }} />
      <LtLeakView leak="thread" testID="ThreadLeak" style={{ height: 30, marginBottom: 4 }} />
      <LtLeakView leak="observer" testID="ObserverLeak" style={{ height: 30, marginBottom: 4 }} />
      {Array.from({ length: 5 }, (_, i) => (
        <LtLeakView key={i} leak="none" testID={'Plain' + i} style={{ height: 8, marginBottom: 2 }} />
      ))}
    </View>
  );
}

// ---- growth tests (memory that grows on every visit without a closed screen being kept) ----
// Must be found: an array and a Map at module level that only grow.
// Must NOT be found: a cache capped at 5 entries, and a table filled once.
const growLog: { at: number; payload: number[] }[] = [];
const growById = new Map<number, { at: number; rows: string[] }>();
const capped = new Map<number, number[]>();
let lookup: Record<string, number> | null = null;
let growVisit = 0;

function GrowthScreen() {
  useEffect(() => {
    growVisit++;
    growLog.push({ at: Date.now(), payload: new Array(200).fill(growVisit) });
    growById.set(growVisit, { at: Date.now(), rows: Array.from({ length: 50 }, (_, i) => 'row ' + growVisit + ':' + i) });
    capped.set(growVisit, new Array(200).fill(growVisit));
    if (capped.size > 5) capped.delete(capped.keys().next().value as number);
    if (!lookup) { lookup = {}; for (let i = 0; i < 500; i++) lookup['k' + i] = i; }
  }, []);
  return <Text style={s.h}>Growth</Text>;
}

// ---- image memory tests (Android debug build) ----
// 1 bitmap kept by a deleted view (static list), 1 bitmap in a cache that never
// evicts (one more per visit), 1 bitmap that is freed, and a 3000x3000 picture
// shown at 60x60 (decoded far larger than it is drawn).
const BIG = require('./assets/big.png');
function ImagesScreen() {
  return (
    <View>
      <Text style={s.h}>Images</Text>
      {LtLeakView ? (
        <>
          <LtLeakView leak="static" bitmap="own" testID="LeakedBitmapView" style={{ height: 30, marginBottom: 4 }} />
          <LtLeakView leak="none" bitmap="cache" testID="CachedBitmapView" style={{ height: 30, marginBottom: 4 }} />
          <LtLeakView leak="none" bitmap="own" testID="FreedBitmapView" style={{ height: 30, marginBottom: 4 }} />
        </>
      ) : null}
      <Image source={BIG} resizeMethod="scale" testID="OversizedImage" style={{ width: 60, height: 60 }} />
    </View>
  );
}
Object.assign(SCREENS, { growth: GrowthScreen, images: ImagesScreen });

// ---- native module memory (Android debug build, docs/32) ----
// On every visit the C++ part of a native module keeps 512 KB (never freed) and
// uses 512 KB of scratch memory it frees, and keeps 2,000 small objects of 64 B.
const LtNativeMod = requireOptionalNativeModule<{ nativeKeep(kb: number): void; nativeScratch(kb: number): void; nativeKeepSmall(count: number, bytes: number): void }>('LtNativeLeaks');
function NativeMemScreen() {
  useEffect(() => {
    LtNativeMod?.nativeKeep(512);
    LtNativeMod?.nativeScratch(512);
    LtNativeMod?.nativeKeepSmall(2000, 64); // 2,000 small objects, 125 KB of requested bytes
  }, []);
  return <Text style={s.h}>Native memory</Text>;
}
Object.assign(SCREENS, { nativemem: NativeMemScreen });

// ---- leak fixtures 9–20 (docs/41 §4) ----
import { FIXTURES } from './src/fixtures';
Object.assign(SCREENS, FIXTURES);
