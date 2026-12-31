import {
  codegenNativeComponent,
  type CodegenTypes,
  type ViewProps,
} from 'react-native';

export interface NativeProps extends ViewProps {
  photo: string;
  index: CodegenTypes.Int32;
  contentWidth?: CodegenTypes.Double;
  contentHeight?: CodegenTypes.Double;
  zoomable?: CodegenTypes.WithDefault<boolean, true>;
  fillsPage?: CodegenTypes.WithDefault<boolean, false>;
  contentReady?: boolean;
  announcement?: string;
}

export default codegenNativeComponent<NativeProps>('ImagePreviewPageView');
