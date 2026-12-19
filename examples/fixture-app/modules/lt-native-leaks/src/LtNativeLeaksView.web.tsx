import { LtNativeLeaksViewProps } from './LtNativeLeaks.types';

// LtNativeLeaksView is not available on the web platform.
export default function LtNativeLeaksView(_props: LtNativeLeaksViewProps) {
  throw new Error('LtNativeLeaksView is not available on the web platform.');
}
