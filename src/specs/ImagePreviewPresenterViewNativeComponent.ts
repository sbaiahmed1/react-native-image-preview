import {
  codegenNativeComponent,
  type CodegenTypes,
  type ViewProps,
} from 'react-native';

export interface NativeProps extends ViewProps {
  visible?: boolean;
  /** Grows with every request to show. Native can get only the last of several commits, and then the number tells it what it missed. */
  request?: CodegenTypes.Int32;
  onShow?: CodegenTypes.DirectEventHandler<
    Readonly<{ request: CodegenTypes.Int32 }>
  >;
  /** Off the screen, never there, or replaced by a newer request. Ends every request up to this number. */
  onHidden?: CodegenTypes.DirectEventHandler<
    Readonly<{ request: CodegenTypes.Int32 }>
  >;
  onRequestClose?: CodegenTypes.DirectEventHandler<null>;
}

// The shadow node is written by hand, in cpp/react.
export default codegenNativeComponent<NativeProps>(
  'ImagePreviewPresenterView',
  {
    interfaceOnly: true,
  }
);
