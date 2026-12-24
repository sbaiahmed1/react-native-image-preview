import {
  codegenNativeComponent,
  type CodegenTypes,
  type ViewProps,
} from 'react-native';

export interface NativeProps extends ViewProps {
  visible?: boolean;
  onShow?: CodegenTypes.DirectEventHandler<null>;
  onHidden?: CodegenTypes.DirectEventHandler<null>;
  onRequestClose?: CodegenTypes.DirectEventHandler<null>;
}

export default codegenNativeComponent<NativeProps>('ImagePreviewPresenterView');
