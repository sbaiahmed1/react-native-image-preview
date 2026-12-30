package com.sbaiahmed1.imagepreview.viewer

import com.facebook.react.bridge.ReadableMap
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.viewmanagers.ImagePreviewViewerViewManagerDelegate
import com.facebook.react.viewmanagers.ImagePreviewViewerViewManagerInterface
import com.sbaiahmed1.imagepreview.ImagePreviewViewManager

@ReactModule(name = ViewerViewManager.NAME)
internal class ViewerViewManager :
    ImagePreviewViewManager<ViewerView>(), ImagePreviewViewerViewManagerInterface<ViewerView> {

  private val delegate = ImagePreviewViewerViewManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<ViewerView> = delegate

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext): ViewerView = ViewerView(context)

  override fun setRevision(view: ViewerView, value: Int) = Unit

  override fun setListRevision(view: ViewerView, value: Int) = Unit

  override fun setItemCount(view: ViewerView, value: Int) = Unit

  override fun setFocusIndex(view: ViewerView, value: Int) = Unit

  override fun setJumpRevision(view: ViewerView, value: Int) = Unit

  override fun setJumpAnimated(view: ViewerView, value: Boolean) = Unit

  override fun setTriggerGroup(view: ViewerView, value: String?) = Unit

  override fun setOpenAnimation(view: ViewerView, value: String?) = Unit

  override fun setBackdropColor(view: ViewerView, value: Int?) = Unit

  override fun setReduceMotion(view: ViewerView, value: String?) = Unit

  override fun setPageGap(view: ViewerView, value: Double) = Unit

  override fun setDoubleTapScale(view: ViewerView, value: Double) = Unit

  override fun setSwipeToClose(view: ViewerView, value: Boolean) = Unit

  override fun setPinchToClose(view: ViewerView, value: Boolean) = Unit

  override fun setTapTogglesChrome(view: ViewerView, value: Boolean) = Unit

  override fun setHaptics(view: ViewerView, value: Boolean) = Unit

  override fun setActionLabels(view: ViewerView, value: ReadableMap?) = Unit

  override fun close(view: ViewerView) = Unit

  override fun zoomIn(view: ViewerView) = Unit

  override fun zoomOut(view: ViewerView) = Unit

  override fun resetZoom(view: ViewerView) = Unit

  override fun sendFrame(view: ViewerView) = Unit

  companion object {
    const val NAME = "ImagePreviewViewerView"
  }
}
