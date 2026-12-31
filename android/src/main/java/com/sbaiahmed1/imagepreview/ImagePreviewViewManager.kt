package com.sbaiahmed1.imagepreview

import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.BaseViewManagerDelegate
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.views.view.ReactClippingViewManager
import com.facebook.react.views.view.ReactViewGroup
import com.facebook.react.views.view.ReactViewManager

/** Lets React Native's own view manager set the View props. Generated delegates drop most. */
internal abstract class ImagePreviewViewManager<T : ReactViewGroup> :
    ReactClippingViewManager<T>() {

  /** The generated delegate, for the props and the commands of the component itself. */
  protected abstract val ownDelegate: ViewManagerDelegate<T>

  override fun getDelegate(): ViewManagerDelegate<T> =
      object : BaseViewManagerDelegate<T, ImagePreviewViewManager<T>>(this) {
        override fun setProperty(view: T, propName: String, value: Any?) {
          if (propName in PlainView.props) {
            PlainView.setProperty(view, propName, value)
          } else {
            ownDelegate.setProperty(view, propName, value)
          }
        }

        override fun receiveCommand(view: T, commandName: String, args: ReadableArray) {
          // Plays the ripple of a touchable around the view. It leaves the commands it does not know.
          PlainView.receiveCommand(view, commandName, args)
          ownDelegate.receiveCommand(view, commandName, args)
        }
      }

  override fun setTransformProperty(
      view: T,
      transforms: ReadableArray?,
      transformOrigin: ReadableArray?,
  ) {
    super.setTransformProperty(view, transforms, transformOrigin)
    // React Native's own view manager does this too, to hide a view that is turned around.
    view.setBackfaceVisibilityDependantOpacity()
  }

  override fun onDropViewInstance(view: T) {
    super.onDropViewInstance(view)
    view.cleanUpAxOrderListener()
  }

  private object PlainView : ReactViewManager() {
    /** Has the layout props too. A prop of ours with one of these names would never reach its setter. */
    val props: Set<String> = nativeProps.keys
    private val setters = delegate

    fun setProperty(view: ReactViewGroup, propName: String, value: Any?) {
      setters.setProperty(view, propName, value)
    }
  }
}
