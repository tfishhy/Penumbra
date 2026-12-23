import { firstLight } from "penumbra-light/first";
import "./style.css";

export const metadata = { title: "Penumbra · Next.js" };

// The sun's shadows with the first paint, until the scene has started. Made
// here, on the server: the browser gets half a kilobyte of CSS and no script.
const first = firstLight({ theme: "light" });

// A server component: the provider below is a client component ("use
// client" in penumbra-light/react), rendered on the server as plain markup.
export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: our own CSS */}
        <style dangerouslySetInnerHTML={{ __html: first }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
