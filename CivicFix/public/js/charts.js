/* Draws Chart.js charts from the JSON that the server embedded in the page. */
(function () {
  'use strict';
  var source = document.getElementById('chart-data');
  if (!source || typeof Chart === 'undefined') return;
  var specs = JSON.parse(source.textContent);
  var STATUS_COLORS = { 'Submitted': '#94a3b8', 'Under Review': '#6366f1', 'Assigned': '#2563EB', 'In Progress': '#F59E0B', 'Resolved': '#16A34A', 'Rejected': '#DC2626' };
  var SERIES = { 'Submitted': '#2563EB', 'Resolved': '#16A34A', 'Pending': '#F59E0B', 'Overdue': '#DC2626' };

  document.querySelectorAll('canvas[data-chart]').forEach(function (canvas) {
    var spec = specs[canvas.dataset.chart];
    if (!spec) return;
    var doughnut = spec.type === 'doughnut';
    var line = spec.type === 'line';
    var datasets = (spec.datasets || [{ label: spec.label, data: spec.data }]).map(function (set) {
      var color = SERIES[set.label] || '#2563EB';
      return {
        label: set.label,
        data: set.data,
        backgroundColor: doughnut ? spec.labels.map(function (l) { return STATUS_COLORS[l]; }) : color,
        borderColor: doughnut ? '#fff' : color,
        borderWidth: doughnut ? 2 : (line ? 3 : 0),
        borderRadius: spec.type === 'bar' || spec.type === 'hbar' ? 5 : 0,
        maxBarThickness: 40,
        tension: 0.3
      };
    });
    var options = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: doughnut || datasets.length > 1, position: 'bottom' } }
    };
    if (!doughnut) {
      var value = { beginAtZero: true, ticks: { precision: 0 } };
      options.indexAxis = spec.type === 'hbar' ? 'y' : 'x';
      options.scales = spec.type === 'hbar' ? { x: value } : { y: value };
    }
    new Chart(canvas, {
      type: doughnut ? 'doughnut' : (line ? 'line' : 'bar'),
      data: { labels: spec.labels, datasets: datasets },
      options: options
    });
  });
}());
