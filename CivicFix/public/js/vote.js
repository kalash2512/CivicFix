/* Upvote / remove vote without reloading the page. */
(function () {
  'use strict';
  var token = document.querySelector('meta[name="csrf-token"]').content;

  document.querySelectorAll('.vote-btn').forEach(function (button) {
    button.addEventListener('click', function () {
      var voted = button.dataset.voted === 'true';
      button.disabled = true;
      fetch('/complaints/' + button.dataset.id + '/vote', {
        method: voted ? 'DELETE' : 'POST',
        headers: { Accept: 'application/json', 'x-csrf-token': token }
      })
        .then(function (response) {
          return response.json().then(function (data) {
            if (!response.ok) throw new Error(data.error || 'Your vote could not be saved.');
            return data;
          });
        })
        .then(function (data) {
          button.dataset.voted = String(data.voted);
          button.setAttribute('aria-pressed', String(data.voted));
          button.classList.toggle('btn-primary', data.voted);
          button.classList.toggle('btn-outline-primary', !data.voted);
          button.querySelector('.vote-label').textContent = data.voted ? 'Upvoted' : 'Upvote';
          button.querySelector('.vote-count').textContent = data.voteCount;
          window.civicToast(data.voted ? 'Upvote recorded.' : 'Upvote removed.', 'success');
        })
        .catch(function (error) { window.civicToast(error.message, 'danger'); })
        .finally(function () { button.disabled = false; });
    });
  });
}());
