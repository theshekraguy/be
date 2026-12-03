/** Storybook (Vite) imports an SVG under `@boro/assets` as its URL. Stories only. */
declare module '*.svg' {
  const url: string;
  export default url;
}
