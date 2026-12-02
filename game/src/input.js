// input.js — keyboard and mouse, one input object the physics reads. Arrows or WASD
// drive, Space is the handbrake, Shift spends boost, R resets to the track, P pauses,
// M mutes. The mouse clicks menus and buttons, and holding the pointer on the road
// steers toward it — keyboard and mouse both play the whole game.

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    throttle: 0,
    brake: 0,
    steer: 0,
    drift: false,
    boost: false,
    mouseX: 0,
    mouseY: 0,
    mouseDown: false,
    mouseSteer: false,
    pressed: new Set(), // one-shot keys consumed by the menu/race logic each frame
    click: null, // { x, y } of the latest click, consumed by menus
  };

  const down = (code) => keys.has(code);

  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    if (!e.repeat) state.pressed.add(e.code);
    keys.add(e.code);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => keys.clear());

  canvas.addEventListener("pointermove", (e) => {
    const rect = canvas.getBoundingClientRect();
    state.mouseX = ((e.clientX - rect.left) / rect.width) * 1280;
    state.mouseY = ((e.clientY - rect.top) / rect.height) * 720;
  });
  canvas.addEventListener("pointerdown", (e) => {
    const rect = canvas.getBoundingClientRect();
    state.mouseX = ((e.clientX - rect.left) / rect.width) * 1280;
    state.mouseY = ((e.clientY - rect.top) / rect.height) * 720;
    state.mouseDown = true;
    state.click = { x: state.mouseX, y: state.mouseY };
  });
  window.addEventListener("pointerup", () => {
    state.mouseDown = false;
  });

  // Reads the held keys into the driving input. Mouse steering: while the pointer is
  // held down on the road, the car steers toward the pointer's side of the screen.
  function poll() {
    state.throttle = down("ArrowUp") || down("KeyW") ? 1 : 0;
    state.brake = down("ArrowDown") || down("KeyS") ? 1 : 0;
    let steer = 0;
    if (down("ArrowLeft") || down("KeyA")) steer -= 1;
    if (down("ArrowRight") || down("KeyD")) steer += 1;
    if (steer === 0 && state.mouseDown) {
      steer = state.mouseX < 640 ? -0.85 : 0.85;
      state.mouseSteer = true;
    } else {
      state.mouseSteer = false;
    }
    state.steer = steer;
    state.drift = down("Space");
    state.boost = down("ShiftLeft") || down("ShiftRight");
    return state;
  }

  function consumePressed(code) {
    if (state.pressed.has(code)) {
      state.pressed.delete(code);
      return true;
    }
    return false;
  }

  function consumeClick() {
    const c = state.click;
    state.click = null;
    return c;
  }

  function endFrame() {
    state.pressed.clear();
    state.click = null;
  }

  return { state, poll, consumePressed, consumeClick, endFrame };
}

export function hitBox(click, x, y, w, h) {
  return click && click.x >= x && click.x <= x + w && click.y >= y && click.y <= y + h;
}
