import { NativeModule, requireNativeModule } from 'expo';

declare class LtNativeLeaksModule extends NativeModule<{}> {}

export default requireNativeModule<LtNativeLeaksModule>('LtNativeLeaks');
