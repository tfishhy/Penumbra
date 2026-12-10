import Link from "next/link";
import { Depth, DepthProvider } from "penumbra-light/react";
import { Status } from "../status.jsx";

// A second route: client-side navigation unmounts the home page's provider
// (its scene is destroyed) and mounts this one's.
export default function About() {
  return (
    <DepthProvider theme="light" quality="medium" preset="desk-lamp">
      <header className="bar">
        <strong>About</strong>
        <Link href="/" id="to-home">
          Home
        </Link>
        <Status />
      </header>
      <main className="grid">
        <Depth z={20} material="paper" className="card" id="about-card">
          <h2>Under a desk lamp</h2>
          <p>A preset, passed as a prop.</p>
        </Depth>
      </main>
    </DepthProvider>
  );
}
