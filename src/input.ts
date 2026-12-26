import type { Controls } from './flight';

export function createInput(target: Window, onRestart: () => void): () => Controls {
  const down = new Set<string>();
  target.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // leave browser shortcuts alone
    down.add(e.code);
    if (e.code === 'KeyR') onRestart();
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  target.addEventListener('keyup', e => down.delete(e.code));
  target.addEventListener('blur', () => down.clear());
  const axis = (plus: string, minus: string) => Number(down.has(plus)) - Number(down.has(minus));
  return () => ({
    throttle: axis('KeyW', 'KeyS'),
    pitch: axis('ArrowDown', 'ArrowUp'),
    roll: axis('ArrowRight', 'ArrowLeft'),
    rudder: axis('KeyD', 'KeyA'),
    brake: down.has('Space'),
  });
}
