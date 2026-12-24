#import <Foundation/Foundation.h>
#import <AudioToolbox/AudioToolbox.h>

#import "SineAudioUnit.h"

@interface AudioUnitFactory : NSObject <AUAudioUnitFactory>
@end

@implementation AudioUnitFactory

- (AUAudioUnit *)createAudioUnitWithComponentDescription:(AudioComponentDescription)desc
                                                    error:(NSError **)error {
  return [[TambourSineAudioUnit alloc] initWithComponentDescription:desc options:0 error:error];
}

// Requis par NSExtensionRequestHandling, hérité par AUAudioUnitFactory.
// Une AU audio n'utilise pas ce point d'entrée de requête d'extension.
- (void)beginRequestWithExtensionContext:(NSExtensionContext *)context {
}

@end
