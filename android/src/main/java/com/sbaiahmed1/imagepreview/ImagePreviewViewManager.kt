package com.sbaiahmed1.imagepreview

import com.facebook.react.uimanager.PointerEvents
import com.facebook.react.uimanager.ReactStylesDiffMap
import com.facebook.react.uimanager.ViewGroupManager
import com.facebook.react.uimanager.ViewProps
import com.facebook.react.views.view.ReactViewGroup

/** Sets pointerEvents, which the generated delegates leave out. */
internal abstract class ImagePreviewViewManager<T : ReactViewGroup> : ViewGroupManager<T>() {
  override fun updateProperties(viewToUpdate: T, props: ReactStylesDiffMap) {
    if (props.hasKey(ViewProps.POINTER_EVENTS)) {
      val value = props.getString(ViewProps.POINTER_EVENTS)
      viewToUpdate.pointerEvents = PointerEvents.parsePointerEvents(value)
    }
    super.updateProperties(viewToUpdate, props)
  }
}
