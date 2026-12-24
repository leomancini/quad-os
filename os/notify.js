// Notifications: toasts that drop from the top. (No sound: the device has no speaker.)
import { $ } from './dom.js';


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
