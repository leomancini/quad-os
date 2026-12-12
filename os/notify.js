// Notifications (toasts that drop from the top) and the beep.
import { $ } from './dom.js';

let audio;

export function notify({ title, body = '', onTap }) {
  const el = document.createElement('button');
  el.className = 'toast';
  el.innerHTML = '<b></b><span></span>';
  $('b', el).textContent = title;
  $('span', el).textContent = body;
  const dismiss = () => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 220);
  };
  el.addEventListener('click', () => { dismiss(); onTap?.(); });
  $('#toasts').append(el);
  setTimeout(dismiss, 8000);
}

export function beep(times = 3) {
  try {
    audio = audio || new AudioContext();
    audio.resume();
    for (let i = 0; i < times; i++) {
      const t = audio.currentTime + i * 0.32;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    }
  } catch { /* no audio device */ }
}
