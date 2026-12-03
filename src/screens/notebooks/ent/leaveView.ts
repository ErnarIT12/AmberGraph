/** After the ENT view closes: focus goes to its tile, or to the composer when that is hidden. */
export function leaveView() {
  requestAnimationFrame(() => {
    const tile = document.querySelector<HTMLElement>('[data-ent-tile]');
    const target = tile?.offsetParent
      ? tile
      : document.querySelector<HTMLElement>('[data-composer]');
    target?.focus();
  });
}
