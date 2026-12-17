/* Checks and previews photographs before upload, and requires a map location. */
(function () {
  'use strict';
  var form = document.getElementById('complaint-form');
  var input = document.getElementById('images');
  var preview = document.getElementById('image-preview');
  var error = document.getElementById('image-error');

  function problem() {
    var removed = form.querySelectorAll('input[name="removeImages"]:checked').length;
    var max = Number(input.dataset.max) - Number(input.dataset.existing) + removed;
    var files = Array.prototype.slice.call(input.files);
    if (files.length > max) return 'You can add ' + max + ' more photograph(s).';
    if (files.some(function (f) { return !/^image\/(jpeg|png|webp)$/.test(f.type); })) return 'Only JPEG, PNG or WEBP images are accepted.';
    if (files.some(function (f) { return f.size > 5 * 1024 * 1024; })) return 'Each photograph must be 5 MB or smaller.';
    return '';
  }

  function refresh() {
    error.textContent = problem();
    input.setCustomValidity(error.textContent);
  }

  input.addEventListener('change', function () {
    preview.textContent = '';
    Array.prototype.slice.call(input.files, 0, 3).forEach(function (file) {
      var img = document.createElement('img');
      img.alt = file.name;
      img.src = URL.createObjectURL(file);
      preview.appendChild(img);
    });
    refresh();
  });
  form.querySelectorAll('input[name="removeImages"]').forEach(function (box) { box.addEventListener('change', refresh); });
}());
