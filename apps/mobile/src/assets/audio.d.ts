/** A sound under `@boro/assets/sfx` is a Metro asset: importing one gives its asset id. */
declare module '*.m4a' {
  const asset: number;
  export default asset;
}
