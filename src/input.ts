import type { Controls } from './flight';

export function createInput(target: Window, onPress: (code: string) => void): () => Controls {
  const down = new Set<string>();
  // Keys are told apart by where they are, except Y and Z, which German keyboards swap:
  // there the key that is labelled Z has to count as Z.
  const code = (e: KeyboardEvent) => (e.code === 'KeyY' || e.code === 'KeyZ') && /^[yz]$/i.test(e.key) ? `Key${e.key.toUpperCase()}` : e.code;
  target.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // leave browser shortcuts alone
    down.add(code(e));
    if (!e.repeat) onPress(code(e));
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  target.addEventListener('keyup', e => down.delete(code(e)));
  target.addEventListener('blur', () => down.clear());
  const axis = (plus: string, minus: string) => Number(down.has(plus)) - Number(down.has(minus));
  return () => ({
    throttle: axis('KeyW', 'KeyS'),
    pitch: axis('ArrowDown', 'ArrowUp'),
    roll: axis('ArrowRight', 'ArrowLeft'),
    rudder: axis('KeyD', 'KeyA'),
    trim: axis('KeyE', 'KeyQ'),
    orbit: axis('KeyL', 'KeyJ'),
    tilt: axis('KeyI', 'KeyK'),
    brake: down.has('Space'),
  });
}
