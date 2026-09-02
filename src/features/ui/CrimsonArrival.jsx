/** Cinematic layers + fading text over the final chamber's seal cinematic. */
export default function CrimsonArrival() {
  return (
    <div className="crimson-arrival" aria-live="polite" data-testid="crimson-arrival">
      <div className="crimson-arrival-vignette" aria-hidden="true" />
      <div className="crimson-arrival-flash" aria-hidden="true" />
      <div className="crimson-arrival-bar crimson-arrival-bar-top" aria-hidden="true" />
      <div className="crimson-arrival-bar crimson-arrival-bar-bottom" aria-hidden="true" />
      <div className="crimson-arrival-inner">
        <p className="crimson-arrival-eyebrow">The way ends here</p>
        <h2 className="crimson-arrival-title">The Crimson Hexagon</h2>
        <div className="splash-rule crimson crimson-arrival-rule" aria-hidden="true" />
        <p className="crimson-arrival-body">
          The doors close behind you. The lamps turn to embers.
        </p>
      </div>
    </div>
  );
}
