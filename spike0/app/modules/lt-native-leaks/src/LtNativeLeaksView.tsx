import { requireNativeView } from 'expo';
import * as React from 'react';

import { LtNativeLeaksViewProps } from './LtNativeLeaks.types';

const NativeView: React.ComponentType<LtNativeLeaksViewProps> = requireNativeView('LtNativeLeaks');

export default function LtNativeLeaksView(props: LtNativeLeaksViewProps) {
  return <NativeView {...props} />;
}
