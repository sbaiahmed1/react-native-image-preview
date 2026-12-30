import { StyleSheet } from 'react-native';

import NativePresenter, {
  type NativeProps,
} from '../specs/ImagePreviewPresenterViewNativeComponent';

export type PresenterProps = NativeProps;

/** Shows its children above the whole app, sheets included. They are mounted only while it is visible, so a viewer starts at the photo that was tapped each time. */
export function Presenter({ children, ...props }: PresenterProps) {
  return (
    // The style counts until native has sent the size of the screen.
    <NativePresenter
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
      {...props}
    >
      {props.visible ? children : null}
    </NativePresenter>
  );
}
