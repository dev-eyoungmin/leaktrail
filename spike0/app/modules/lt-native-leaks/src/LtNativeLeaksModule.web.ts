import { registerWebModule, NativeModule } from 'expo';

// LtNativeLeaksModule is not available on the web platform.
class LtNativeLeaksModule extends NativeModule<{}> {}

export default registerWebModule(LtNativeLeaksModule, 'LtNativeLeaksModule');
