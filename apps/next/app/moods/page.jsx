import { Moods } from "./moods.jsx";

export const metadata = { title: "Penumbra · Moods" };

// A small example to copy: one page lit three ways, switched at runtime.
// The page is server-rendered as plain markup with data-depth; the client
// component below owns the scene and eases from one mood to the next.
export default function MoodsPage() {
  return <Moods />;
}
