#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@protocol ImagePreviewFrameClockDelegate <NSObject>
// Before every frame, with the time it shows at. That counts like CACurrentMediaTime and the time of a touch.
- (void)frameClockDidTick:(CFTimeInterval)time;
@end

// Stands still until it is told to run. It never keeps its delegate alive, and stops when that is gone.
@interface ImagePreviewFrameClock : NSObject

@property (nonatomic, weak, nullable) id<ImagePreviewFrameClockDelegate> delegate;
@property (nonatomic, getter=isRunning) BOOL running;

@end

NS_ASSUME_NONNULL_END
