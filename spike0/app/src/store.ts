// Tiny global store (like a hand-rolled zustand / event emitter).
type Listener = (v: number) => void;
const listeners = new Set<Listener>();
let value = 0;
export const store = {
  subscribe(l: Listener) {
    listeners.add(l);
    return () => { listeners.delete(l); };
  },
  get: () => value,
  bump() {
    value++;
    listeners.forEach((l) => l(value));
  },
  listenerCount: () => listeners.size,
};
setInterval(() => store.bump(), 500);
