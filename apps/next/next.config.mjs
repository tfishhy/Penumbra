// A Next.js app using penumbra-light/react (roadmap 6.5): server rendering,
// the App Router and client-side navigation. A dev app, not part of CI:
//   pnpm --filter @penumbra/next check   (build, start, drive it in Chromium)
//   pnpm --filter @penumbra/next dev     (http://localhost:3100)
// Build the package first (pnpm --filter penumbra-light build).

// In the workspace the package's exports point at its TypeScript source
// (with ?raw shader imports only Vite understands). Users install the
// built files (its publishConfig exports), so the app imports those.
export default {
  turbopack: {
    resolveAlias: {
      "penumbra-light/first": "../../packages/core/dist/first.js",
      "penumbra-light/react": "../../packages/core/dist/react.js",
      "penumbra-light": "../../packages/core/dist/index.js",
    },
  },
};
