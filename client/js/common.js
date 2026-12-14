// Small helpers shared by all pages
async function api(path, { method = 'GET', json, form } = {}) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (json) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(json);
  }
  if (form) opts.body = form;
  try {
    const res = await fetch(path, opts);
    let data = {};
    try { data = await res.json(); } catch (e) { /* empty body */ }
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    return { ok: false, status: 0, data: { error: 'network' } };
  }
}

// error codes coming from the server -> Arabic text (translated by i18n.js when English is selected)
const ERR_AR = {
  invalid_email: 'البريد الإلكتروني غير صحيح',
  wait_before_resend: 'انتظر دقيقة قبل طلب رمز جديد',
  too_many_requests: 'محاولات كثيرة، حاول لاحقاً',
  wrong_code: 'الرمز غير صحيح',
  code_expired: 'انتهت صلاحية الرمز، اطلب رمزاً جديداً',
  too_many_attempts: 'تجاوزت عدد المحاولات، اطلب رمزاً جديداً',
  invalid_code: 'أدخل الرمز المكوّن من 6 أرقام',
  invalid_name: 'اكتب الاسم الرباعي كاملاً',
  invalid_national_id: 'رقم الهوية يجب أن يكون 10 أرقام ويبدأ بـ 1 أو 2',
  invalid_phone: 'رقم الجوال غير صحيح (مثال: 05xxxxxxxx)',
  invalid_type: 'اختر نوع الاستشارة',
  invalid_branch: 'اختر الفرع',
  invalid_description: 'اكتب وصفاً للطلب',
  invalid_slot: 'الموعد المختار غير متاح',
  slot_taken: 'عذراً، تم حجز هذا الموعد للتو، اختر موعداً آخر',
  too_many_pending: 'لديك طلبات قيد المراجعة بالفعل، انتظر الرد عليها',
  file_too_large: 'حجم الملف يتجاوز 5 ميجابايت',
  file_type: 'نوع الملف غير مسموح',
  too_many_files: 'الحد الأقصى 5 ملفات',
  default: 'حدث خطأ، حاول مرة أخرى',
};
function errText(code) {
  const ar = ERR_AR[code] || ERR_AR.default;
  return window.I18N ? window.I18N.t(ar) : ar;
}
