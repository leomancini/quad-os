// Settings: square the picture up with the enclosure, and turn the screen off.
export default {
  id: 'settings',
  name: 'Settings',
  icon: '<g stroke="#f4f4f2" stroke-width="5" stroke-linecap="round"><path d="M24 32H76M24 50H76M24 68H76"/></g><circle cx="60" cy="32" r="8" fill="#ff4a1c"/><circle cx="38" cy="50" r="8" fill="#ff4a1c"/><circle cx="66" cy="68" r="8" fill="#ff4a1c"/>',

  mount(root, os) {
    root.innerHTML =
      `<div class="st">
         <div class="st-row">
           <div class="st-label"><b>Screen tilt</b><span>Turn the picture to sit square in the case</span></div>
           <div class="st-step"><button data-d="-1">−</button><output></output><button data-d="1">+</button></div>
         </div>
         <button class="st-row st-off">
           <div class="st-label"><b>Power off</b><span>Turns the screen off. Tap anywhere to wake it</span></div>
         </button>
       </div>`;
    const out = root.querySelector('output');
    const show = () => { out.textContent = `${os.tilt.get().toFixed(1)}°`; };
    root.querySelectorAll('.st-step button').forEach((b) => b.addEventListener('click', () => {
      os.tilt.set(Math.round((os.tilt.get() + Number(b.dataset.d) * 0.1) * 10) / 10);
      show();
    }));
    root.querySelector('.st-off').addEventListener('click', () => os.sleep());
    show();
    return { show };
  },
};
