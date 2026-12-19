import type { StyleProp, ViewStyle } from 'react-native';

export type LtNativeLeaksViewProps = {
  style?: StyleProp<ViewStyle>;
  /** Test fixture: how this view leaks after React Native deletes it. */
  leak?: 'static' | 'listener' | 'handler' | 'none';
  testID?: string;
  nativeID?: string;
};
