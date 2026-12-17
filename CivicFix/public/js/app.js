/* Behaviour shared by every page: toasts, confirmation dialog, loading indicator, notification count. */
(function () {
  'use strict';

  document.querySelectorAll('.toast').forEach(function (el) { new bootstrap.Toast(el).show(); });

  var overlay = document.getElementById('loading');
  var modalEl = document.getElementById('confirmModal');
  var modal = modalEl ? new bootstrap.Modal(modalEl) : null;
  var pending = null;

  document.addEventListener('submit', function (event) {
    var form = event.target;
    var message = form.getAttribute('data-confirm');
    if (message && form.dataset.confirmed !== '1') {
      event.preventDefault();
      pending = { form: form, submitter: event.submitter };
      document.getElementById('confirmMessage').textContent = message;
      modal.show();
      return;
    }
    if (event.defaultPrevented) return;
    if (form.method.toLowerCase() === 'post') overlay.hidden = false;
  });

  var ok = document.getElementById('confirmOk');
  if (ok) {
    ok.addEventListener('click', function () {
      if (!pending) return;
      pending.form.dataset.confirmed = '1';
      modal.hide();
      pending.form.requestSubmit(pending.submitter);
    });
  }

  // Restore the page if the browser brings it back from its cache.
  window.addEventListener('pageshow', function () {
    if (overlay) overlay.hidden = true;
    document.querySelectorAll('form[data-confirmed]').forEach(function (f) { delete f.dataset.confirmed; });
  });

  if (document.body.dataset.poll) {
    var known = Number(document.body.dataset.unread);
    var badge = document.getElementById('notif-count');
    setInterval(function () {
      if (document.hidden) return;
      fetch('/notifications/unread-count', { headers: { Accept: 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (data) {
          if (!data) return;
          badge.textContent = data.unread > 99 ? '99+' : data.unread;
          badge.hidden = data.unread === 0;
          if (data.unread > known) window.civicToast('You have a new notification.', 'primary');
          known = data.unread;
        })
        .catch(function () {});
    }, 45000);
  }

  window.civicToast = function (message, type) {
    var el = document.createElement('div');
    el.className = 'toast text-bg-' + (type || 'primary') + ' border-0';
    el.setAttribute('role', 'alert');
    var body = document.createElement('div');
    body.className = 'toast-body';
    body.textContent = message;
    el.appendChild(body);
    document.querySelector('.toast-container').appendChild(el);
    new bootstrap.Toast(el, { delay: 5000 }).show();
  };
}());
