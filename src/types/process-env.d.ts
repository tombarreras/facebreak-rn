// Expo (metro-require.d.ts) and @types/node both declare NodeJS.ProcessEnv through different
// base interfaces, which makes `process.env.X` resolve to `any`. Declaring the index signature on
// the merged interface itself restores `string | undefined`.
declare namespace NodeJS {
  interface ProcessEnv {
    [key: string]: string | undefined;
  }
}
