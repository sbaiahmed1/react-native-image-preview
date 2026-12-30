import { codegenNativeComponent, type ViewProps } from 'react-native';

export interface NativeProps extends ViewProps {}

// The shadow node is written by hand, in cpp/react.
export default codegenNativeComponent<NativeProps>('ImagePreviewChromeView', {
  interfaceOnly: true,
});
