// Ghost: ask it a question out loud, then tap it. It has opinions.
import { CREATURES, GHOST } from '../lib/creatures.js';

const ANSWERS = [
  'Yes. Obviously.', 'No, and I would know.', 'Ask again after a snack.', 'Only on a Tuesday.',
  'The signs say yes. The signs are me.', 'Absolutely not. Boo.', 'Yes, but wear a hat.',
  'I asked the other ghosts. They said no.', 'It is certain. Mostly.', 'Try it and report back.',
  'Hmm. Flip a coin, then ignore it.', 'Yes! I am so excited for you.', 'Not today.',
  'I would, but I am a ghost.', 'Sleep on it. I never do.', 'The answer is inside the fridge.',
  'Big yes.', 'Small no.', 'Maybe. I was not listening.', 'Do it for the story.',
  'Ooooooh. No.', 'Ooooooh. Yes.', 'Without a doubt, whatever it was.', 'Ask the triangle.',
];
const THINKING = ['Hmm…', 'Let me float on it…', 'Consulting the beyond…', 'One moment…'];

export default {
  id: 'ghost',
  name: 'Ghost',
  icon: `<g transform="translate(4 1) scale(.92)">${CREATURES[GHOST]}</g>`,
  color: '#f4f4f2',   // the app's own colour: its icon's, and --spot inside it

  mount(root, os) {
    let busy = false, last = -1;
    root.innerHTML =
      `<div class="gh">
         <button class="gh-ghost"><svg viewBox="0 0 100 100">${CREATURES[GHOST]}</svg></button>
         <p class="gh-say">Ask me anything, then tap me.</p>
       </div>`;
    const ghost = root.querySelector('.gh-ghost');
    const say = root.querySelector('.gh-say');
    say.textContent = os.store.get('said', say.textContent);

    ghost.addEventListener('click', () => {
      if (busy) return;
      busy = true;
      ghost.classList.add('think');
      say.classList.remove('answer');
      say.textContent = THINKING[Math.floor(Math.random() * THINKING.length)];
      setTimeout(() => {
        let n;
        do { n = Math.floor(Math.random() * ANSWERS.length); } while (n === last);
        last = n;
        say.textContent = ANSWERS[n];
        say.classList.add('answer');
        os.store.set('said', ANSWERS[n]);
        ghost.classList.remove('think');
        busy = false;
      }, 1100);
    });
    return {};
  },
};
