import { useInsertionEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import NativePresenter, {
  type NativeProps,
} from '../specs/ImagePreviewPresenterViewNativeComponent';

export interface PresenterProps
  extends Omit<NativeProps, 'request' | 'onShow' | 'onHidden'> {
  onShow?: () => void;
  /** The children are off the screen, or never got there. Not called when the app has asked for them again. */
  onHidden?: () => void;
}

/** Shows its children above the whole app, sheets included. They are mounted only while it is visible, so a viewer starts at the photo that was tapped each time. */
export function Presenter({
  visible = false,
  onShow,
  onHidden,
  children,
  ...props
}: PresenterProps) {
  const [last, setLast] = useState({ visible: false, request: 0 });
  // Set while rendering, so the number is in the same commit, and a render that React drops does not count.
  if (visible !== last.visible) {
    setLast({ visible, request: last.request + (visible ? 1 : 0) });
  }
  const { request } = last;
  /** For the events, because React Native gives a view its new handlers while React renders, before the commit. */
  const committed = useRef({ request, onShow, onHidden });
  useInsertionEffect(() => {
    committed.current = { request, onShow, onHidden };
  });
  /** The last request the app was told about. Native tells about one again when it makes a new view for it, as after React has hidden the screen. */
  const told = useRef({ onShow: 0, onHidden: 0 });
  const tell = (name: 'onShow' | 'onHidden', request: number) => {
    const isNewest = request === committed.current.request;
    if (!isNewest || request === told.current[name]) return;
    told.current[name] = request;
    committed.current[name]?.();
  };
  return (
    // The style counts until native has sent the size of the screen.
    <NativePresenter
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
      {...props}
      visible={visible}
      request={request}
      onShow={({ nativeEvent }) => tell('onShow', nativeEvent.request)}
      onHidden={({ nativeEvent }) => tell('onHidden', nativeEvent.request)}
    >
      {visible ? children : null}
    </NativePresenter>
  );
}
