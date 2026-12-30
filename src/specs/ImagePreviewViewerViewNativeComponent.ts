import {
  codegenNativeCommands,
  codegenNativeComponent,
  type CodegenTypes,
  type ColorValue,
  type HostComponent,
  type ViewProps,
} from 'react-native';
import type * as React from 'react';

export interface NativeProps extends ViewProps {
  revision: CodegenTypes.Int32;
  listRevision: CodegenTypes.Int32;
  itemCount: CodegenTypes.Int32;
  focusIndex: CodegenTypes.Int32;
  jumpRevision?: CodegenTypes.Int32;
  jumpAnimated?: boolean;
  triggerGroup?: string;
  openAnimation?: CodegenTypes.WithDefault<'trigger' | 'none', 'trigger'>;
  backdropColor?: ColorValue;
  reduceMotion?: CodegenTypes.WithDefault<
    'system' | 'always' | 'never',
    'system'
  >;
  pageGap?: CodegenTypes.WithDefault<CodegenTypes.Double, 20>;
  doubleTapScale?: CodegenTypes.WithDefault<CodegenTypes.Double, 0>;
  swipeToClose?: CodegenTypes.WithDefault<boolean, true>;
  pinchToClose?: CodegenTypes.WithDefault<boolean, true>;
  tapTogglesChrome?: CodegenTypes.WithDefault<boolean, true>;
  haptics?: CodegenTypes.WithDefault<boolean, false>;
  actionLabels?: Readonly<{
    next: string;
    previous: string;
    zoomIn: string;
    zoomOut: string;
    close: string;
  }>;
  onFrame?: CodegenTypes.DirectEventHandler<
    Readonly<{
      position: CodegenTypes.Double;
      index: CodegenTypes.Int32;
      scale: CodegenTypes.Double;
      translateX: CodegenTypes.Double;
      translateY: CodegenTypes.Double;
      dismissProgress: CodegenTypes.Double;
      chromeVisibility: CodegenTypes.Double;
      transitionProgress: CodegenTypes.Double;
    }>
  >;
  onPosition?: CodegenTypes.DirectEventHandler<
    Readonly<{
      index: CodegenTypes.Int32;
      revision: CodegenTypes.Int32;
      settled: boolean;
      firstShown: CodegenTypes.Int32;
      lastShown: CodegenTypes.Int32;
    }>
  >;
  onIndexChange?: CodegenTypes.DirectEventHandler<
    Readonly<{ index: CodegenTypes.Int32; revision: CodegenTypes.Int32 }>
  >;
  onZoomSettled?: CodegenTypes.DirectEventHandler<
    Readonly<{
      index: CodegenTypes.Int32;
      revision: CodegenTypes.Int32;
      scale: CodegenTypes.Double;
    }>
  >;
  onOpened?: CodegenTypes.DirectEventHandler<null>;
  onCloseRequest?: CodegenTypes.DirectEventHandler<
    Readonly<{
      index: CodegenTypes.Int32;
      revision: CodegenTypes.Int32;
      reason: string;
    }>
  >;
  onClosed?: CodegenTypes.DirectEventHandler<
    Readonly<{ index: CodegenTypes.Int32; revision: CodegenTypes.Int32 }>
  >;
  onTap?: CodegenTypes.DirectEventHandler<Readonly<{ onContent: boolean }>>;
  onLongPress?: CodegenTypes.DirectEventHandler<
    Readonly<{
      index: CodegenTypes.Int32;
      revision: CodegenTypes.Int32;
      x: CodegenTypes.Double;
      y: CodegenTypes.Double;
    }>
  >;
  onInsetsChange?: CodegenTypes.DirectEventHandler<
    Readonly<{
      top: CodegenTypes.Double;
      left: CodegenTypes.Double;
      bottom: CodegenTypes.Double;
      right: CodegenTypes.Double;
    }>
  >;
}

interface NativeCommands {
  close: (viewRef: React.ElementRef<HostComponent<NativeProps>>) => void;
  zoomIn: (viewRef: React.ElementRef<HostComponent<NativeProps>>) => void;
  zoomOut: (viewRef: React.ElementRef<HostComponent<NativeProps>>) => void;
  resetZoom: (viewRef: React.ElementRef<HostComponent<NativeProps>>) => void;
  sendFrame: (viewRef: React.ElementRef<HostComponent<NativeProps>>) => void;
}

export const Commands = codegenNativeCommands<NativeCommands>({
  supportedCommands: ['close', 'zoomIn', 'zoomOut', 'resetZoom', 'sendFrame'],
});

// The shadow node is written by hand, in cpp/react.
export default codegenNativeComponent<NativeProps>('ImagePreviewViewerView', {
  interfaceOnly: true,
});
