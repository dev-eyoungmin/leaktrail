// The app's whole memory (docs/31 §2): reading dumpsys meminfo and footprint
// output, and "went up after every visit of a screen". No device is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMeminfo, parseFootprint, memTrend } from '../src/lib/memory.ts';
import type { MemGrowth } from '../src/lib/memory.ts';

// trimmed from an Android 16 emulator (React Navigation example app)
const MEMINFO = ` App Summary
                       Pss(KB)                        Rss(KB)
                        ------                         ------
           Java Heap:    61696                          84272
         Native Heap:   321076                         321972
                Code:    35108                         140540
               Stack:     3312                           3316
            Graphics:        0                              0
       Private Other:    77732
              System:    24764
             Unknown:                                   82076

           TOTAL PSS:   523688            TOTAL RSS:   632176       TOTAL SWAP PSS:      132

 Objects
               Views:      306         ViewRootImpl:        1
   Bitmap (malloced):        5                           2814
`;
// trimmed from macOS footprint on an iOS simulator app
const FOOTPRINT = `======================================================================
Expo Go [23412]: 64-bit    Footprint: 723 MB (16384 bytes per page)
======================================================================

  Dirty      Clean  Reclaimable    Regions    Category
    ---        ---          ---        ---    ---
 675 MB        0 B          0 B        309    Malloc Small
  19 MB      16 KB          0 B       1293    __DATA
3824 KB        0 B          0 B          1    Malloc Large
  12 MB        0 B          0 B         40    IOSurface
  32 KB        0 B          0 B          1    CG Raster Data
  16 KB        0 B          0 B          3    CoreAnimation
    0 B    3440 KB          0 B       1333    __TEXT
`;

test('dumpsys meminfo: total, Java, native, graphics and bitmaps in KB', () => {
  assert.deepEqual(parseMeminfo(MEMINFO), { totalKB: 523688, javaKB: 61696, nativeKB: 321076, graphicsKB: 0, codeKB: 35108, bitmaps: 5, bitmapsKB: 2814 });
  assert.equal(parseMeminfo('No process found for: x'), null);
});

test('footprint: total, malloc as native, IOSurface / CG / CoreAnimation as graphics', () => {
  const r = (parseFootprint(FOOTPRINT) as NonNullable<ReturnType<typeof parseFootprint>>);
  assert.equal(r.totalKB, 723 * 1024);
  assert.equal(r.nativeKB, 675 * 1024 + 3824);
  assert.equal(r.graphicsKB, 12 * 1024 + 32 + 16);
  assert.equal(parseFootprint('footprint: no such process'), null);
});

const at = (k: number) => 1000 + k * 20000;
test('memTrend: a kind that went up after each of the last 4 visits of a screen', () => {
  const closes = [0, 1, 2, 3, 4].map((k) => ({ at: at(k), screen: 'PhotoScreen' }));
  const samples = [0, 1, 2, 3, 4].map((k) => ({ at: at(k) + 3000, totalKB: 200000 + k * 3000, nativeKB: 100000 + k * 2900, bitmapsKB: 40000 + k * 2800, jsKB: 5000 }));
  const r = memTrend(samples, closes);
  assert.deepEqual(r.map((x) => x.metric).sort(), ['bitmapsKB', 'nativeKB', 'totalKB']);
  assert.equal((r.find((x) => x.metric === 'bitmapsKB') as MemGrowth).perVisitKB, 2800);
  assert.ok(r.every((x) => x.jsAlsoGrows === false));
});

test('memTrend: up and down, too small, or too few visits is not a trend', () => {
  const closes = [0, 1, 2, 3, 4].map((k) => ({ at: at(k), screen: 'S' }));
  const wobble = [0, 1, 2, 3, 4].map((k) => ({ at: at(k) + 1000, totalKB: 200000 + (k % 2 ? 4000 : 0) }));
  const tiny = [0, 1, 2, 3, 4].map((k) => ({ at: at(k) + 1000, totalKB: 200000 + k * 50 }));
  assert.deepEqual(memTrend(wobble, closes), []);
  assert.deepEqual(memTrend(tiny, closes), []);
  assert.deepEqual(memTrend(tiny.slice(0, 3).map((x, k) => ({ ...x, totalKB: 200000 + k * 5000 })), closes.slice(0, 3)), []);
  // a close with no reading in the next 15 s does not count
  assert.deepEqual(memTrend([{ at: at(4) + 60000, totalKB: 1 }], closes), []);
});
