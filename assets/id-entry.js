/* The myClover ID button in the home page header: "เข้าสู่ระบบ", or the person's name once signed in.
   assets/account.js owns the dialog and the session; this only paints the button. It never opens by itself. */
const paint = user => document.querySelectorAll('.id-entry').forEach(button => {
  const name = String(user?.displayName || '').trim();
  button.textContent = user ? (name.length > 12 ? `${name.slice(0, 11)}…` : name || 'บัญชีของฉัน') : 'เข้าสู่ระบบ';
  if (user) button.setAttribute('aria-label', `บัญชีของ ${name || 'ฉัน'}`); else button.removeAttribute('aria-label');
});
addEventListener('mc:account-ready', event => paint(event.detail.user));
addEventListener('mc:account-changed', event => paint(event.detail.user));
if (window.MC_ACCOUNT) paint(window.MC_ACCOUNT.user);
