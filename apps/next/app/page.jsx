import Link from "next/link";
import { Depth, DepthProvider } from "penumbra-light/react";
import { Status } from "./status.jsx";

// The home page: a server component that renders lit elements. On the
// server they are plain markup with data-depth; in the browser the provider
// creates the scene after hydration.
export default function Home() {
  return (
    <DepthProvider theme="light" quality="medium">
      <header className="bar">
        <strong>Penumbra in Next.js</strong>
        <Link href="/about" id="to-about">
          About
        </Link>
        <Link href="/moods" id="to-moods">
          Moods
        </Link>
        <Status />
      </header>
      <main className="grid">
        <Depth z={12} material="gloss" className="card" id="card">
          <h2>Server-rendered card</h2>
          <p>Lit after hydration.</p>
        </Depth>
        <Depth as="button" z={4} className="button" id="button">
          A raised button
        </Depth>
      </main>
    </DepthProvider>
  );
}
