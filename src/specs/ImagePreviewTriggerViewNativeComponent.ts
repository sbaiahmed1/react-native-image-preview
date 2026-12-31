import { codegenNativeComponent, type ViewProps } from 'react-native';

export interface NativeProps extends ViewProps {
  group: string;
  photo: string;
}

export default codegenNativeComponent<NativeProps>('ImagePreviewTriggerView');
