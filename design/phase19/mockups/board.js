const themeSwitch = document.querySelector('.theme-switch');
themeSwitch.addEventListener('change', (event) => {
  document.documentElement.dataset.theme = event.target.value;
});

const triggers = [...document.querySelectorAll('[data-submenu]')];
function updateFlyouts(open) {
  for (const trigger of triggers) {
    const expanded = trigger === open;
    trigger.setAttribute('aria-expanded', String(expanded));
    document.getElementById(trigger.getAttribute('aria-controls')).hidden = !expanded;
  }
}
for (const trigger of triggers) {
  trigger.addEventListener('click', () => updateFlyouts(trigger.getAttribute('aria-expanded') === 'true' ? null : trigger));
  trigger.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Escape'].includes(event.key)) return;
    event.preventDefault();
    updateFlyouts(event.key === 'ArrowLeft' ? trigger : null);
  });
}

const shade = document.getElementById('shade');
const hint = document.getElementById('shade-hint');
const value = document.querySelector('output[for="shade"]');
document.getElementById('lamp-mode').addEventListener('change', (event) => {
  shade.disabled = event.target.value === 'off';
  shade.closest('.range').setAttribute('aria-disabled', String(shade.disabled));
  hint.setAttribute('aria-hidden', String(!shade.disabled));
  if (shade.disabled) shade.setAttribute('aria-describedby', hint.id);
  else shade.removeAttribute('aria-describedby');
});
shade.addEventListener('input', () => { value.value = `${shade.value}%`; });
