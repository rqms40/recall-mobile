// The first callback can run before Android draws the newly revealed view.
// Keep the native navigator off that frame and cancel both steps on exit.
export function afterPortrait(
  mount: () => void,
  schedule: (fn: () => void) => number = requestAnimationFrame,
  cancel: (id: number) => void = cancelAnimationFrame,
) {
  let frame = schedule(() => {
    frame = schedule(mount);
  });
  return () => cancel(frame);
}
