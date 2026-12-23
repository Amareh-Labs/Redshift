import { SoundEngine } from '@/audio/SoundEngine';

/**
 * Native HTML modal for entering a LAN Wi-Fi / Hotspot room code (or raw IPv4).
 * Ensures the Android soft keyboard reliably appears inside Capacitor WebView.
 */
export function showLanCodeOverlay(
  onSubmit: (code: string) => void,
  onCancel?: () => void
): void {
  const existing = document.getElementById('redshift-lan-modal');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'redshift-lan-modal';
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:9999',
    'display:flex',
    'align-items:center',
    'justify-content:center',
    'background:radial-gradient(circle at 50% 42%, rgba(16,44,58,0.9), rgba(6,5,9,0.96))',
    'backdrop-filter:blur(4px)',
    'touch-action:auto',
    'user-select:auto',
    '-webkit-user-select:auto'
  ].join(';');

  const card = document.createElement('div');
  card.style.cssText = [
    'width:min(490px, 90vw)',
    'padding:26px 28px 24px',
    'background:#0f1119',
    'border:2.5px solid #72efdd',
    'border-radius:14px',
    'box-shadow:0 24px 70px rgba(0,0,0,0.82), 0 0 36px rgba(114,239,221,0.22)',
    'text-align:center',
    'font-family:"Cinzel", Georgia, serif',
    'color:#f2ece1'
  ].join(';');

  const tag = document.createElement('div');
  tag.textContent = 'WI-FI / HOTSPOT LAN';
  tag.style.cssText = 'font-size:12px;letter-spacing:5px;color:#72efdd;margin-bottom:8px;font-weight:700;';

  const heading = document.createElement('div');
  heading.textContent = 'ENTER ROOM CODE';
  heading.style.cssText = 'font-family:"Shojumaru","Cinzel Decorative",Georgia,serif;font-size:26px;color:#f2ece1;margin-bottom:6px;text-shadow:0 3px 10px rgba(0,0,0,0.85);';

  const sub = document.createElement('div');
  sub.textContent = 'CONNECT BOTH PHONES TO THE SAME WI-FI OR HOTSPOT';
  sub.style.cssText = 'font-size:11px;color:#b8c7d4;letter-spacing:1.4px;margin-bottom:18px;';

  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 15;
  input.placeholder = 'e.g. R2B01';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.style.cssText = [
    'width:100%',
    'padding:13px 16px',
    'font-size:28px',
    'font-family:monospace',
    'font-weight:800',
    'text-align:center',
    'text-transform:uppercase',
    'letter-spacing:4px',
    'color:#ffd166',
    'background:#07090e',
    'border:2px solid #72efdd',
    'border-radius:10px',
    'outline:none',
    'margin-bottom:18px',
    'box-sizing:border-box',
    'user-select:text',
    '-webkit-user-select:text'
  ].join(';');

  const err = document.createElement('div');
  err.style.cssText = 'min-height:18px;font-size:12px;color:#ff5d78;margin-top:-10px;margin-bottom:12px;';

  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:12px;';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'CANCEL';
  cancelBtn.style.cssText = [
    'flex:0 0 36%',
    'padding:13px 16px',
    'font-family:"Cinzel Decorative","Cinzel",Georgia,serif',
    'font-size:16px',
    'font-weight:700',
    'color:#d2dce6',
    'background:#1b1f2c',
    'border:2px solid #59657f',
    'border-radius:10px',
    'cursor:pointer'
  ].join(';');

  const joinBtn = document.createElement('button');
  joinBtn.type = 'button';
  joinBtn.textContent = 'JOIN ROOM';
  joinBtn.style.cssText = [
    'flex:1',
    'padding:13px 18px',
    'font-family:"Cinzel Decorative","Cinzel",Georgia,serif',
    'font-size:18px',
    'font-weight:700',
    'letter-spacing:2px',
    'color:#081014',
    'background:linear-gradient(135deg,#72efdd,#3cc9b4)',
    'border:2px solid #ffd166',
    'border-radius:10px',
    'cursor:pointer',
    'box-shadow:0 8px 24px rgba(114,239,221,0.3)'
  ].join(';');

  const submit = (): void => {
    const val = input.value.trim().toUpperCase();
    if (!val) {
      err.textContent = 'PLEASE ENTER A ROOM CODE OR IP';
      input.focus();
      return;
    }
    SoundEngine.unlock();
    SoundEngine.playUiClick();
    overlay.remove();
    onSubmit(val);
  };

  cancelBtn.addEventListener('click', () => {
    SoundEngine.unlock();
    SoundEngine.playUiClick();
    overlay.remove();
    onCancel?.();
  });

  joinBtn.addEventListener('click', submit);
  input.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') submit();
    if (ev.key === 'Escape') {
      overlay.remove();
      onCancel?.();
    }
  });
  overlay.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
  });

  row.append(cancelBtn, joinBtn);
  card.append(tag, heading, sub, input, err, row);
  overlay.append(card);
  document.body.append(overlay);

  window.setTimeout(() => {
    input.focus();
  }, 120);
}
