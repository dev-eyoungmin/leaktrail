// Leak fixtures 9–20 (docs/41 §4). Each screen leaks one way on purpose.
// fixtures.json says what leaktrail should report for each: type and line.
// Keep the lines stable: the expected lines are in fixtures.json.
import { useEffect, useState } from 'react';
import { Animated, Appearance, BackHandler, DeviceEventEmitter, Dimensions, Keyboard, Text } from 'react-native';

// 9 Keyboard listener never removed
function KeyboardLeak() {
  const [, set] = useState(0);
  useEffect(() => {
    Keyboard.addListener('keyboardDidShow', () => set((x) => x + 1));
  }, []);
  return <Text>keyboard</Text>;
}
// 10 Dimensions listener never removed
function DimensionsLeak() {
  const [, set] = useState(0);
  useEffect(() => {
    Dimensions.addEventListener('change', () => set((x) => x + 1));
  }, []);
  return <Text>dimensions</Text>;
}
// 11 DeviceEventEmitter listener never removed
function EmitterLeak() {
  const [, set] = useState(0);
  useEffect(() => {
    DeviceEventEmitter.addListener('lt-fixture', () => set((x) => x + 1));
  }, []);
  return <Text>emitter</Text>;
}
// 12 requestAnimationFrame loop never cancelled
function RafLeak() {
  const [, set] = useState(0);
  useEffect(() => {
    const loop = () => { set((x) => x + 1); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }, []);
  return <Text>raf</Text>;
}
// 13 setTimeout chain (polling) never stopped
function PollLeak() {
  const [, set] = useState(0);
  useEffect(() => {
    const poll = () => { set((x) => x + 1); setTimeout(poll, 300); };
    poll();
  }, []);
  return <Text>poll</Text>;
}
// 14 module array used as a cache of callbacks
const cache: Array<() => void> = [];
function CacheLeak() {
  const [, set] = useState(0);
  useEffect(() => {
    cache.push(() => set((x) => x + 1));
  }, []);
  return <Text>cache</Text>;
}
// 15 registry keyed by id, entry never deleted
const registry = new Map<number, () => void>();
let nextId = 0;
function RegistryLeak() {
  const [, set] = useState(0);
  useEffect(() => {
    registry.set(nextId++, () => set((x) => x + 1));
  }, []);
  return <Text>registry</Text>;
}
// 16 hand-written emitter class, on() without off()
class Bus {
  private handlers: Array<(n: number) => void> = [];
  on(h: (n: number) => void) { this.handlers.push(h); }
  off(h: (n: number) => void) { this.handlers = this.handlers.filter((x) => x !== h); }
}
const bus = new Bus();
function BusLeak() {
  const [, set] = useState(0);
  useEffect(() => {
    bus.on((n) => set(n));
  }, []);
  return <Text>bus</Text>;
}
// 17 listener on a module-level Animated.Value never removed
const progress = new Animated.Value(0);
function AnimatedListenerLeak() {
  const [, set] = useState(0);
  useEffect(() => {
    progress.addListener(({ value }) => set(value));
  }, []);
  return <Text>animated listener</Text>;
}
// 18 Appearance listener never removed
function AppearanceLeak() {
  const [, set] = useState(0);
  useEffect(() => {
    Appearance.addChangeListener(() => set((x) => x + 1));
  }, []);
  return <Text>appearance</Text>;
}
// 19 callback stored on the global object
function GlobalCallbackLeak() {
  const [, set] = useState(0);
  useEffect(() => {
    (globalThis as any).__ltFixtureRefresh = () => set((x) => x + 1);
  }, []);
  return <Text>global callback</Text>;
}
// 20 BackHandler listener never removed
function BackHandlerLeak() {
  const [, set] = useState(0);
  useEffect(() => {
    BackHandler.addEventListener('hardwareBackPress', () => { set((x) => x + 1); return false; });
  }, []);
  return <Text>back handler</Text>;
}

export const FIXTURES = {
  f09: KeyboardLeak,
  f10: DimensionsLeak,
  f11: EmitterLeak,
  f12: RafLeak,
  f13: PollLeak,
  f14: CacheLeak,
  f15: RegistryLeak,
  f16: BusLeak,
  f17: AnimatedListenerLeak,
  f18: AppearanceLeak,
  f19: GlobalCallbackLeak,
  f20: BackHandlerLeak,
};
