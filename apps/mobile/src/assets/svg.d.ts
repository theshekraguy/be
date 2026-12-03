/**
 * An SVG under `@boro/assets` is a Metro asset (`svg` is in Metro's default `assetExts`): importing one
 * gives its asset id, which `expo-image` takes as a source. Never a component.
 */
declare module '*.svg' {
  const asset: number;
  export default asset;
}
