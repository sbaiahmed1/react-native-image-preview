#import <React/RCTFabricModalHostViewController.h>
#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

// The viewer inside the presenter. It finds the controller above it and sets itself as its viewer.
@protocol ImagePreviewPresentedViewer <NSObject>
// Sent once for every request, when the controller is on the screen. A viewer that is set later gets it too.
- (void)presenterDidShow;
// Inside the layout pass of UIKit that gives the view of the controller another size, and inside its animation when the screen turns.
- (void)presenterDidResize;
// The VoiceOver escape gesture.
- (void)closeFromPresenter;
@end

// The component view that owns the controller.
@protocol ImagePreviewPresenterDelegate <RCTFabricModalHostViewControllerDelegate>
// The window to show in. Without one the controller is taken down, and it comes back when there is one again.
- (nullable UIWindow *)hostWindow;
// The controller of the screen the presenter is in.
- (nullable UIViewController *)reactViewController;
// Sent at most once for every request, when the controller is on the screen.
- (void)presenterDidShowRequest:(NSInteger)request;
// Off the screen, never there, or replaced by a newer one. Ends every request up to this number.
- (void)presenterDidHideRequest:(NSInteger)request;
// The VoiceOver escape gesture when there is no viewer inside.
- (void)presenterDidRequestClose;
@end

// A subclass of React Native's modal controller, because Gesture Handler only cancels React touches below that one.
@interface ImagePreviewPresenterController : RCTFabricModalHostViewController

@property (nonatomic, weak, nullable) id<ImagePreviewPresenterDelegate> delegate;
// To be set back to nil when the viewer is unmounted, because React Native uses its view again.
@property (nonatomic, weak, nullable) id<ImagePreviewPresentedViewer> viewer;

// The size React has laid the content out for. After a turn of the screen it is the one from before until React answers.
@property (nonatomic) CGSize contentSize;

// The newest size that a layout pass of the view has brought. None before the first one since it went off the screen, also when it is back at the same size.
@property (nonatomic) CGSize screenSize;

// Whether the newest request still wants to be on the screen.
@property (nonatomic, readonly, getter=isRequested) BOOL requested;

// A higher number is a new request, whatever visible says. Without numbers, visible from NO to YES is one.
// To be called again after the window of the delegate has changed.
- (void)setVisible:(BOOL)visible request:(NSInteger)request;
- (void)hide;

// Closes React Native's own modals with these tags when they are below. The controller comes back without them.
- (void)closeModalsBelowWithTags:(NSIndexSet *)tags;

// Takes the controller down at once, without waiting for JS. It stays down until the next request.
- (void)viewerDidClose;

// Fades the status bar. One that the app has hidden stays hidden.
- (void)setStatusBarHidden:(BOOL)hidden;

@end

NS_ASSUME_NONNULL_END
