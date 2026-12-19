// No leaktrail import here on purpose: `leaktrail watch/run/check` injects the
// runtime over the debugger connection, so nothing ships in any build.
// (Optional in-app import, for catching leaks from the very first render:
//   if (__DEV__) require('../../packages/runtime/src').install(); )
import { registerRootComponent } from 'expo';

import App from './App';

registerRootComponent(App);
