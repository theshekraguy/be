/**
 * `babel-preset-expo` already includes the Reanimated and Worklets plugins from
 * SDK 55 on, so adding `react-native-reanimated/plugin` here would run it twice.
 */
module.exports = function babel(api) {
  api.cache(true);
  return { presets: ['babel-preset-expo'] };
};
