// Settings: square the picture up with the enclosure, and turn the screen off.
export default {
  id: 'settings',
  name: 'Settings',
  icon: '<path d="M14 27H86M14 50H86M14 73H86" stroke="#5a5a57" stroke-width="7"/><g fill="#f4f4f2" stroke="#000" stroke-width="4"><circle cx="62" cy="27" r="11"/><circle cx="34" cy="50" r="11"/><circle cx="70" cy="73" r="11"/></g>',
  color: '#f4f4f2',   // the app's own colour: its icon's, and --spot inside it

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
