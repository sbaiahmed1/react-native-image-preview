import NativeTrigger, {
  type NativeProps,
} from '../specs/ImagePreviewTriggerViewNativeComponent';

/** photo is the key of the photo in the viewer. */
export type TriggerProps = NativeProps;

/** Holds the thumbnail of a photo. The viewer of the same group opens from it and closes onto it. */
export function Trigger(props: TriggerProps) {
  return <NativeTrigger {...props} />;
}
