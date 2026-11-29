/**
 * One route-level fade, and nothing else. A template remounts on navigation,
 * so this replays a 220ms opacity + 4px lift without any client JavaScript.
 * Low-sensory mode and prefers-reduced-motion neutralise it in styles/theme.css.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="route-fade">{children}</div>;
}
