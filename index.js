// App entry: set up LiveKit's WebRTC globals before anything else loads, then start Expo Router.
// `require` (not `import`) keeps this order: imports are hoisted and would run first.
const { registerGlobals } = require('@livekit/react-native');

registerGlobals();

require('expo-router/entry');
