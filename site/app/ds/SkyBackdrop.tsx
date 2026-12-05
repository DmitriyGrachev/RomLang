/**
 * The "living sky": three blurred colour blobs behind the app, plus stars at night.
 * Decorative only. Render it once, in the app shell. Styles live in tokens.css (`.rl-ds-sky`).
 */
export function SkyBackdrop() {
  return (
    <div className="rl-ds-sky" aria-hidden="true">
      <i />
      <i />
      <i />
      <b />
    </div>
  );
}
