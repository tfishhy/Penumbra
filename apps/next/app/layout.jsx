import "./style.css";

export const metadata = { title: "Penumbra · Next.js" };

// A server component: the provider below is a client component ("use
// client" in penumbra-light/react), rendered on the server as plain markup.
export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
