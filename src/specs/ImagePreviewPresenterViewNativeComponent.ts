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

// The shadow node is written by hand, in cpp/react.
export default codegenNativeComponent<NativeProps>(
  'ImagePreviewPresenterView',
  {
    interfaceOnly: true,
  }
);
