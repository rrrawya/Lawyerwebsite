(function () {
  const $ = (id) => document.getElementById(id);
  const T = (ar) => (window.I18N ? window.I18N.t(ar) : ar);
  let latest = null;

  function render() {
    if (!latest) return;
    const s = latest.status;
    let title = 'طلبك قيد المراجعة';
    let text = 'استلمنا طلبك وسنراجعه ونرسل لك الرد على بريدك الإلكتروني.';
    if (s === 'accepted') {
      title = 'تم قبول طلبك';
      text = 'أرسلنا تفاصيل الموعد إلى بريدك الإلكتروني.';
    } else if (s === 'rejected') {
      title = 'تعذّر قبول طلبك';
      text = 'نعتذر، يمكنك حجز موعد آخر مناسب لك.';
    }
    $('statusTitle').textContent = T(title);
    $('statusText').textContent = T(text);
    $('againBtn').classList.toggle('step-hidden', s !== 'rejected');

    const [y, m, d] = latest.appointment_date.split('-').map(Number);
    const ar = window.I18N ? window.I18N.lang === 'ar' : true;
    const day = new Intl.DateTimeFormat(ar ? 'ar-SA-u-ca-gregory' : 'en-GB', {
      weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, d)));
    const h = Number(latest.appointment_time.slice(0, 2));
    const time = ar ? `${h}:00 ${h < 12 ? 'ص' : 'م'}` : `${h}:00 ${h < 12 ? 'AM' : 'PM'}`;
    $('summary').textContent = `${day} - ${time}`;
  }

  document.addEventListener('langchange', render);

  (async function init() {
    const r = await api('/api/requests/mine');
    if (r.status === 401) return (location.href = 'index.html?login=1');
    latest = r.ok && r.data.requests.length ? r.data.requests[0] : null;
    if (!latest) return (location.href = 'booking.html');
    render();
  })();
})();
