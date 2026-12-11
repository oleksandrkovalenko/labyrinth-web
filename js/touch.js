// On-screen controls for phones and tablets: the left half of the screen is a
// joystick for walking, dragging on the right half looks around.
const STICK_RADIUS = 55; // pixels from the centre to full speed

// Add ?touch to the address to try these controls on a computer
export const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches
  || new URLSearchParams(window.location.search).has('touch');

function div(parent, style) {
  const node = document.createElement('div');
  node.style.cssText = style;
  parent.appendChild(node);
  return node;
}

export function createTouchControls(container, { onLook, onPress, onPause }) {
  const layer = div(container, 'position:fixed;inset:0;touch-action:none');
  layer.hidden = true;

  const circle = 'position:absolute;border-radius:50%;pointer-events:none;transform:translate(-50%,-50%);';
  const base = div(layer, `${circle}width:${2 * STICK_RADIUS}px;height:${2 * STICK_RADIUS}px;`
    + 'border:2px solid rgba(255,255,255,0.5);background:rgba(0,0,0,0.2)');
  const knob = div(layer, `${circle}width:50px;height:50px;background:rgba(255,255,255,0.6)`);

  const bar = div(layer, 'position:absolute;display:flex;gap:6px;'
    + 'left:max(10px,env(safe-area-inset-left));top:max(10px,env(safe-area-inset-top))');
  const button = (label, action) => {
    const node = document.createElement('button');
    node.textContent = label;
    node.style.cssText = 'min-width:44px;height:40px;padding:0 10px;border-radius:8px;color:#fff;'
      + 'border:1px solid rgba(255,255,255,0.4);background:rgba(0,0,0,0.4);font:14px system-ui,sans-serif';
    node.addEventListener('click', action);
    bar.appendChild(node);
  };
  button('Pause', onPause);
  button('Map', () => onPress('KeyM'));
  button('Sound', () => onPress('KeyN'));
  button('Shake', () => onPress('KeyB'));
  button('Light', () => onPress('KeyL'));

  const move = { forward: 0, strafe: 0 };
  let stick = null; // the finger on the joystick
  let look = null; // the finger turning the view

  const place = (node, x, y) => {
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
  };

  function releaseStick() {
    stick = null;
    move.forward = 0;
    move.strafe = 0;
    base.hidden = true;
    knob.hidden = true;
  }

  function reset() {
    releaseStick();
    look = null;
  }
  reset();

  layer.addEventListener('pointerdown', (event) => {
    if (event.target !== layer) return; // a button
    const { pointerId: id, clientX: x, clientY: y } = event;
    if (x < window.innerWidth / 2) {
      if (stick) return;
      stick = { id, x, y };
      base.hidden = false;
      knob.hidden = false;
      place(base, x, y);
      place(knob, x, y);
    } else if (!look) {
      look = { id, x, y };
    }
  });

  layer.addEventListener('pointermove', (event) => {
    const { pointerId: id, clientX: x, clientY: y } = event;
    if (stick?.id === id) {
      const [dx, dy] = [x - stick.x, y - stick.y];
      const scale = 1 / Math.max(STICK_RADIUS, Math.hypot(dx, dy));
      move.strafe = dx * scale;
      move.forward = -dy * scale;
      place(knob, stick.x + move.strafe * STICK_RADIUS, stick.y - move.forward * STICK_RADIUS);
    } else if (look?.id === id) {
      onLook(x - look.x, y - look.y);
      look = { id, x, y };
    }
  });

  const lift = (event) => {
    if (stick?.id === event.pointerId) releaseStick();
    if (look?.id === event.pointerId) look = null;
  };
  layer.addEventListener('pointerup', lift);
  layer.addEventListener('pointercancel', lift);

  return {
    move,
    show(visible) {
      layer.hidden = !visible;
      reset();
    },
  };
}
