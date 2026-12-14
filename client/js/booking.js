(function () {
  const $ = (id) => document.getElementById(id);
  const MAX_FILES = 5;
  const MAX_BYTES = 5 * 1024 * 1024;
  let days = [];
  let selectedDate = null;
  let selectedTime = null;
  let slots = [];
  let selectedYear = null;
let selectedMonth = null;

const monthNames = [
  'يناير', 'فبراير', 'مارس', 'أبريل',
  'مايو', 'يونيو', 'يوليو', 'أغسطس',
  'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
];

  const lang = () => (window.I18N ? window.I18N.lang : 'ar');
  const T = (ar) => (window.I18N ? window.I18N.t(ar) : ar);

  function dayLabel(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Intl.DateTimeFormat(lang() === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', {
      weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, d)));
  }
  function timeLabel(hhmm) {
    const h = Number(hhmm.slice(0, 2));
    return lang() === 'ar' ? `${h}:00 ${h < 12 ? 'ص' : 'م'}` : `${h}:00 ${h < 12 ? 'AM' : 'PM'}`;
  }

  const chip = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium hover:border-accent transition-colors';
function renderYearMonth() {
  const yearSelect = $('yearSelect');
  const monthSelect = $('monthSelect');

  if (!yearSelect || !monthSelect) return;

  const availableMonths = [...new Set(
    days.map(d => d.slice(0, 7))
  )].sort();

  yearSelect.innerHTML = '';
  monthSelect.innerHTML = '';

  if (!availableMonths.length) return;

  const years = [...new Set(
    availableMonths.map(d => d.slice(0, 4))
  )];

  if (!years.includes(String(selectedYear))) {
    selectedYear = Number(years[0]);
  }

  years.forEach(year => {
    const option = document.createElement('option');
    option.value = year;
    option.textContent = year;
    yearSelect.appendChild(option);
  });

  yearSelect.value = String(selectedYear);

  const months = availableMonths.filter(
    d => d.startsWith(selectedYear + '-')
  );

  if (!months.some(d => Number(d.slice(5, 7)) === selectedMonth)) {
    selectedMonth = Number(months[0].slice(5, 7));
  }

  months.forEach(value => {
    const month = Number(value.slice(5, 7));
    const option = document.createElement('option');

    option.value = month;
    option.textContent = monthNames[month - 1];

    monthSelect.appendChild(option);
  });

  monthSelect.value = String(selectedMonth);
}
  function renderDays() {
  const box = $('days');
  box.textContent = '';

  const filteredDays = days.filter(d => {
    const [year, month] = d.split('-').map(Number);

    return year === selectedYear &&
           month === selectedMonth;
  });

  if (!filteredDays.length) {
    box.textContent = 'لا توجد مواعيد متاحة في هذا الشهر.';
    return;
  }

  filteredDays.forEach((d) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = chip + (d === selectedDate ? ' chip-selected' : '');
    b.textContent = dayLabel(d);
    b.addEventListener('click', () => selectDay(d));
    box.appendChild(b);
  });
}

  function renderSlots() {
    const box = $('slots');
    box.textContent = '';
    slots.forEach((s) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.disabled = !s.available;
      b.className = chip + (s.time === selectedTime ? ' chip-selected' : '') + (s.available ? '' : ' chip-disabled');
      b.textContent = timeLabel(s.time) + (s.available ? '' : ' - ' + T('محجوز'));
      b.addEventListener('click', () => selectTime(s.time));
      box.appendChild(b);
    });
  }

  function renderChosen() {
    $('chosen').textContent = selectedDate && selectedTime ? `${dayLabel(selectedDate)} - ${timeLabel(selectedTime)}` : '';
  }

  async function selectDay(d) {
    selectedDate = d;
    selectedTime = null;
    $('formCard').classList.add('step-hidden');
    renderDays();
    const r = await api('/api/requests/slots?date=' + d);
    if (r.status === 401) return (location.href = 'index.html?login=1');
    slots = r.ok ? r.data.slots : [];
    renderSlots();
    $('slotsCard').classList.remove('step-hidden');
  }

  function selectTime(t) {
    selectedTime = t;
    renderSlots();
    renderChosen();
    $('formCard').classList.remove('step-hidden');
    $('formCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function showError(codeOrText, isText) {
    $('formError').textContent = isText ? codeOrText : errText(codeOrText);
  }

  document.querySelectorAll('input[name="ctype"]').forEach((r) =>
    r.addEventListener('change', () => $('branchBox').classList.toggle('step-hidden', r.value !== 'in_person' || !r.checked))
  );

  $('reqForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    showError('');
    const type = (document.querySelector('input[name="ctype"]:checked') || {}).value;
    const files = Array.from($('files').files);

    if (!selectedDate || !selectedTime) return showError('invalid_slot');
    if ($('fullName').value.trim().split(/\s+/).filter(Boolean).length < 4) return showError('invalid_name');
    if (!type) return showError('invalid_type');
    if (type === 'in_person' && !$('branch').value) return showError('invalid_branch');
    if (!$('description').value.trim()) return showError('invalid_description');
    if (files.length > MAX_FILES) return showError('too_many_files');
    if (files.some((f) => f.size > MAX_BYTES)) return showError('file_too_large');

    const fd = new FormData();
    fd.append('full_name', $('fullName').value);
    fd.append('national_id', $('nationalId').value);
    fd.append('phone', $('phone').value);
    fd.append('consultation_type', type);
    if (type === 'in_person') fd.append('branch', $('branch').value);
    fd.append('description', $('description').value);
    fd.append('appointment_date', selectedDate);
    fd.append('appointment_time', selectedTime);
    files.forEach((f) => fd.append('attachments', f));

    const btn = $('submitBtn');
    btn.disabled = true;
    btn.style.opacity = '.6';
    const r = await api('/api/requests', { method: 'POST', form: fd });
    btn.disabled = false;
    btn.style.opacity = '';

    if (r.ok) return (location.href = 'pending.html');
    if (r.status === 401) return (location.href = 'index.html?login=1');
    showError(r.data.error);
    if (r.data.error === 'slot_taken' || r.data.error === 'invalid_slot') selectDay(selectedDate);
  });

  $('logoutBtn').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' });
    location.href = 'index.html';
  });

  document.addEventListener('langchange', () => {
    renderDays();
    renderSlots();
    renderChosen();
  });

  (async function init() {
  const me = await api('/api/auth/me');

  if (!me.ok) {
    return (location.href = 'index.html?login=1');
  }

  $('email').value = me.data.email;

  const r = await api('/api/requests/days');
  days = r.ok ? r.data.days : [];

  renderYearMonth();
  renderDays();

  $('yearSelect').addEventListener('change', function () {
    selectedYear = Number(this.value);
    selectedMonth = null;
    selectedDate = null;
    selectedTime = null;

    $('slotsCard').classList.add('step-hidden');
    $('formCard').classList.add('step-hidden');

    renderYearMonth();
    renderDays();
  });

  $('monthSelect').addEventListener('change', function () {
    selectedMonth = Number(this.value);
    selectedDate = null;
    selectedTime = null;

    $('slotsCard').classList.add('step-hidden');
    $('formCard').classList.add('step-hidden');

    renderDays();
  });

})();
})();