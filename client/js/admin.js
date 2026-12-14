(function () {
  const $ = (id) => document.getElementById(id);
  const TABS = [
    { key: 'new', label: 'الطلبات الجديدة' },
    { key: 'review', label: 'قيد المراجعة' },
    { key: 'previous', label: 'السابقة' },
    { key: 'booked', label: 'المواعيد المحجوزة' },
  ];
  const BRANCH = { abha: 'أبها', jazan: 'جازان' };
  let tab = 'new';
  let counts = {};
  let current = null;

  const ADMIN_ERR = {
    invalid_credentials: 'البريد أو كلمة المرور غير صحيحة',
    too_many_requests: 'محاولات كثيرة، حاول لاحقاً',
    invalid_zoom_link: 'أدخل رابط Zoom صحيحاً (https://...zoom.us)',
    already_processed: 'تمت معالجة هذا الطلب مسبقاً',
  };
  const err = (code) => ADMIN_ERR[code] || ERR_AR.default;

  const dayName = (dateStr) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Intl.DateTimeFormat('ar-SA-u-ca-gregory', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(Date.UTC(y, m - 1, d)));
  };
  const timeAr = (t) => { const h = Number(t.slice(0, 2)); return `${h}:00 ${h < 12 ? 'صباحاً' : 'ظهراً'}`; };
  const typeText = (r) => (r.consultation_type === 'online' ? 'أونلاين' : `حضوري - ${BRANCH[r.branch] || ''}`);

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('step-hidden');
    setTimeout(() => t.classList.add('step-hidden'), 6000);
  }

  function cell(text, cls) {
    const td = document.createElement('td');
    td.className = 'py-3 pe-3 ' + (cls || '');
    td.textContent = text;
    return td;
  }

  function renderTabs() {
    const box = $('tabs');
    box.textContent = '';
    TABS.forEach((t) => {
      const b = document.createElement('button');
      b.className = 'rounded-lg border px-4 py-2 text-sm font-bold ' + (t.key === tab ? 'chip-selected' : 'bg-white border-gray-300 hover:border-accent');
      b.textContent = `${t.label} (${counts[t.key] ?? 0})`;
      b.addEventListener('click', () => { tab = t.key; renderTabs(); loadList(); });
      box.appendChild(b);
    });
  }

  async function loadSummary() {
    const r = await api('/api/admin/summary');
    if (r.status === 401) return showLogin();
    const s = r.data;
    counts = s.counts || {};
    const p = s.profile || {};
    $('pName').textContent = p.full_name || '';
    $('pDoc').textContent = p.doc_number || '45/14757';
   $('pMember').textContent = p.membership_no || '131935';
    $('pLicense').textContent = p.license_no || '441041';
    $('bAbha').textContent = s.branches ? s.branches.abha : 0;
    $('bJazan').textContent = s.branches ? s.branches.jazan : 0;
    renderTabs();
  }

  async function loadList() {
    const r = await api('/api/admin/requests?tab=' + tab);
    if (r.status === 401) return showLogin();
    const body = $('rows');
    body.textContent = '';
    const list = r.ok ? r.data.requests : [];
    $('empty').classList.toggle('step-hidden', list.length > 0);
    list.forEach((x) => {
      const tr = document.createElement('tr');
      tr.className = 'border-b last:border-0';
      tr.appendChild(cell(x.full_name));
      const emailTd = document.createElement('td');
      emailTd.className = 'py-3 pe-3';
      const link = document.createElement('button');
      link.className = 'text-primary underline font-bold';
      link.dir = 'ltr';
      link.textContent = x.email;
      link.addEventListener('click', () => openDetail(x.id));
      emailTd.appendChild(link);
      tr.appendChild(emailTd);
      tr.appendChild(cell(typeText(x)));
      tr.appendChild(cell(`${dayName(x.appointment_date)} - ${timeAr(x.appointment_time)}`));
      tr.appendChild(cell(String(x.created_at).slice(0, 16)));
      body.appendChild(tr);
    });
  }

  function addRow(dl, label, value, opts = {}) {
    const wrap = document.createElement('div');
    const dt = document.createElement('dt');
    dt.className = 'text-gray-500';
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.className = 'font-bold whitespace-pre-wrap break-words';
    if (opts.ltr) dd.dir = 'ltr';
    if (opts.node) dd.appendChild(opts.node); else dd.textContent = value;
    wrap.append(dt, dd);
    dl.appendChild(wrap);
  }

  async function openDetail(id) {
    const r = await api('/api/admin/requests/' + id);
    if (r.status === 401) return showLogin();
    if (!r.ok) return toast(err(r.data.error));
    current = r.data.request;
    const q = current;
    const dl = $('detailBody');
    dl.textContent = '';
    addRow(dl, 'الاسم الرباعي', q.full_name);
    addRow(dl, 'رقم الهوية', q.national_id, { ltr: true });
    addRow(dl, 'البريد الإلكتروني', q.email, { ltr: true });
    addRow(dl, 'رقم الجوال', q.phone, { ltr: true });
    addRow(dl, 'نوع الاستشارة', typeText(q));
    addRow(dl, 'الموعد', `${dayName(q.appointment_date)} - ${timeAr(q.appointment_time)}`);
    addRow(dl, 'وصف الطلب', q.description);
    if (q.zoom_link) addRow(dl, 'رابط Zoom', q.zoom_link, { ltr: true });

    const files = document.createElement('div');
    if (!r.data.attachments.length) files.textContent = 'لا توجد مرفقات';
    r.data.attachments.forEach((a) => {
      const link = document.createElement('a');
      link.href = '/api/admin/attachments/' + a.id;
      link.className = 'block text-primary underline';
      link.textContent = a.original_name;
      files.appendChild(link);
    });
    addRow(dl, 'المرفقات', '', { node: files });

    const open = q.status === 'review' || q.status === 'new';
    $('actions').classList.toggle('step-hidden', !open);
    $('zoomBox').classList.toggle('step-hidden', q.consultation_type !== 'online');
    $('zoomLink').value = '';
    $('actionError').textContent = '';
    $('detailModal').classList.add('open');
  }

  function closeDetail() {
    $('detailModal').classList.remove('open');
    loadSummary();
    loadList();
  }

  async function act(kind) {
    $('actionError').textContent = '';
    if (kind === 'reject' && !confirm('هل أنت متأكد من رفض الطلب؟')) return;
    const r = await api(`/api/admin/requests/${current.id}/${kind}`, {
      method: 'POST',
      json: kind === 'accept' ? { zoom_link: $('zoomLink').value } : {},
    });
    if (!r.ok) return ($('actionError').textContent = err(r.data.error));
    const done = kind === 'accept' ? 'تم قبول الطلب' : 'تم رفض الطلب';
    toast(r.data.mail_sent ? `${done} وأُرسل البريد للعميل.` : `${done}. لم يُرسل البريد لأن إعدادات SMTP غير مفعّلة (راجع التيرمنال).`);
    closeDetail();
  }

  function showLogin() {
    $('dashView').classList.add('step-hidden');
    $('loginView').classList.remove('step-hidden');
  }
  async function showDash() {
  console.log('Opening dashboard...');

  $('loginView').classList.add('step-hidden');
  $('dashView').classList.remove('step-hidden');

  console.log('Login hidden:', $('loginView').classList.contains('step-hidden'));
  console.log('Dashboard hidden:', $('dashView').classList.contains('step-hidden'));

  try {
    await loadSummary();
    await loadList();
    console.log('Dashboard data loaded');
  } catch (error) {
    console.error('Dashboard loading error:', error);
  }
}

  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('loginError').textContent = '';
    const r = await api('/api/admin/login', { method: 'POST', json: { email: $('aEmail').value, password: $('aPass').value } });
    if (!r.ok) return ($('loginError').textContent = err(r.data.error));
    $('aPass').value = '';
    showDash();
  });
  $('logoutBtn').addEventListener('click', async () => { await api('/api/admin/logout', { method: 'POST' }); showLogin(); });
  $('detailClose').addEventListener('click', closeDetail);
  $('acceptBtn').addEventListener('click', () => act('accept'));
  $('rejectBtn').addEventListener('click', () => act('reject'));

  (async function init() {
    const me = await api('/api/admin/me');
    if (me.ok) showDash(); else showLogin();
  })();
})();
