// Vite turns "<file>?url" into the file's public address (used to load the bundled Devanagari font).
declare module '*.woff2?url' {
  const url: string;
  export default url;
}
