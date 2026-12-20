import { SoundEngine } from '@/audio/SoundEngine';

/**
 * Native HTML overlay modal for entering the player's warrior name.
 * Uses a real <input> element so the Android soft keyboard pops up reliably
 * on Capacitor WebView (unlike canvas-drawn text inputs).
 */
export function showNamePromptOverlay(
  currentName: string,
  onConfirm: (name: string) => void
): void {
  const existing = document.getElementById('redshift-name-modal');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'redshift-name-modal';
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:9999',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'background:radial-gradient(circle at 50% 42%, rgba(74,14,28,0.88), rgba(6,5,9,0.96))',
    'backdrop-filter:blur(4px)',
    'touch-action:auto',
    'user-select:auto',
    '-webkit-user-select:auto'
  ].join(';');

  const card = document.createElement('div');
  card.style.cssText = [
    'width:min(480px, 90vw)',
    'padding:28px 30px 26px',
    'background:#120b14',
    'border:2.5px solid #ffd166',
    'border-radius:14px',
    'box-shadow:0 24px 70px rgba(0,0,0,0.8), 0 0 36px rgba(217,33,64,0.28)',
    'text-align:center',
    'font-family:"Cinzel", Georgia, serif',
    'color:#f2ece1'
  ].join(';');

  const tag = document.createElement('div');
  tag.textContent = 'REDSHIFT';
  tag.style.cssText = 'font-size:13px;letter-spacing:6px;color:#ff4d6d;margin-bottom:8px;font-weight:700;';

  const heading = document.createElement('div');
  heading.textContent = 'WHAT IS YOUR NAME?';
  heading.style.cssText = 'font-family:"Shojumaru","Cinzel Decorative",Georgia,serif;font-size:28px;color:#f2ece1;margin-bottom:6px;text-shadow:0 3px 10px rgba(0,0,0,0.85);';

  const sub = document.createElement('div');
  sub.textContent = 'THIS NAME WILL APPEAR ABOVE YOUR WARRIOR IN DUELS';
  sub.style.cssText = 'font-size:12px;color:#cbbecf;letter-spacing:1.5px;margin-bottom:18px;';

  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 14;
  input.placeholder = 'Enter warrior name...';
  input.value = currentName;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.style.cssText = [
    'width:100%',
    'padding:13px 16px',
    'font-size:22px',
    'font-family:"Cinzel", Georgia, serif',
    'font-weight:700',
    'text-align:center',
    'text-transform:uppercase',
    'letter-spacing:2px',
    'color:#ffd166',
    'background:#08060b',
    'border:2px solid #8a6d3b',
    'border-radius:10px',
    'outline:none',
    'margin-bottom:20px',
    'box-sizing:border-box',
    'user-select:text',
    '-webkit-user-select:text'
  ].join(';');

  const err = document.createElement('div');
  err.style.cssText = 'min-height:18px;font-size:12px;color:#ff5d78;margin-top:-12px;margin-bottom:12px;';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'CONFIRM WARRIOR';
  btn.style.cssText = [
    'width:100%',
    'padding:14px 20px',
    'font-family:"Cinzel Decorative","Cinzel",Georgia,serif',
    'font-size:19px',
    'font-weight:700',
    'letter-spacing:2px',
    'color:#f2ece1',
    'background:linear-gradient(135deg,#5e1226,#9e1a36)',
    'border:2px solid #ffd166',
    'border-radius:10px',
    'cursor:pointer',
    'box-shadow:0 8px 24px rgba(201,31,55,0.35)'
  ].join(';');

  const submit = (): void => {
    const val = input.value.replace(/\s+/g, ' ').trim();
    if (!val) {
      err.textContent = 'PLEASE ENTER A NAME';
      input.focus();
      return;
    }
    SoundEngine.unlock();
    SoundEngine.playSwordFlourish();
    overlay.remove();
    onConfirm(val.slice(0, 14));
  };

  btn.addEventListener('click', submit);
  input.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') {
      submit();
    }
  });
  overlay.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
  });

  card.append(tag, heading, sub, input, err, btn);
  overlay.append(card);
  document.body.append(overlay);

  window.setTimeout(() => {
    input.focus();
    input.select();
  }, 120);
}
