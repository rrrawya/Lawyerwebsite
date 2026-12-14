function toggleMenu() {
  document.getElementById('menu').classList.toggle('translate-x-full');
  document.getElementById('overlay').classList.toggle('hidden');
}
window.toggleMenu = toggleMenu;

(function () {
  const $ = (id) => document.getElementById(id);
  const modal = $('authModal');
  const stepEmail = $('authStepEmail');
  const stepCode = $('authStepCode');
  const errBox = $('authError');
  const emailInput = $('authEmail');
  const codeInput = $('authCode');
  const shownEmail = $('authShownEmail');
  let currentEmail = '';

  const showError = (code) => { errBox.textContent = code ? errText(code) : ''; };
  const setStep = (name) => {
    stepEmail.classList.toggle('step-hidden', name !== 'email');
    stepCode.classList.toggle('step-hidden', name !== 'code');
    showError('');
  };
  const openModal = () => { modal.classList.add('open'); setStep('email'); emailInput.focus(); };
  const closeModal = () => modal.classList.remove('open');
  const busy = (btn, on) => { btn.disabled = on; btn.style.opacity = on ? '.6' : ''; };

  async function sendCode(btn) {
    const email = emailInput.value.trim();
    busy(btn, true);
    const r = await api('/api/auth/request-otp', { method: 'POST', json: { email } });
    busy(btn, false);
    if (!r.ok) return showError(r.data.error);
    currentEmail = email.toLowerCase();
    shownEmail.textContent = currentEmail;
    setStep('code');
    codeInput.value = '';
    codeInput.focus();
  }

  $('loginBtn').addEventListener('click', openModal);
  $('authClose').addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  $('authEmailForm').addEventListener('submit', (e) => { e.preventDefault(); sendCode($('authSendBtn')); });
  $('authResend').addEventListener('click', () => sendCode($('authResend')));
  $('authChangeEmail').addEventListener('click', () => { setStep('email'); emailInput.focus(); });

  $('authCodeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('authVerifyBtn');
    busy(btn, true);
    const r = await api('/api/auth/verify-otp', { method: 'POST', json: { email: currentEmail, code: codeInput.value } });
    busy(btn, false);
    if (!r.ok) return showError(r.data.error);
    window.location.href = 'booking.html';
  });

  $('logoutBtn').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' });
    window.location.reload();
  });

  // header state: logged in -> show "book" + "logout", hide "login"
  (async function initHeader() {
  const r = await api('/api/auth/me');
  const loggedIn = r.ok;

  // تسجيل الدخول يظهر قبل الدخول فقط
  $('loginBtn').style.display = loggedIn ? 'none' : '';

  // إخفاء زر حجز الاستشارة من الهيدر
  $('bookBtn').style.display = 'none';

  // حالة الطلب تظهر بعد تسجيل الدخول فقط
  $('requestStatusBtn').style.display = loggedIn ? 'inline-flex' : 'none';

  // تسجيل الخروج يظهر بعد تسجيل الدخول فقط
  $('logoutBtn').style.display = loggedIn ? 'inline-flex' : 'none';

  if (!loggedIn && new URLSearchParams(location.search).get('login') === '1') {
    openModal();
  }
})();
})();
