/* Leaflet + OpenStreetMap: location picker, single point view and multi-marker maps. */
(function () {
  'use strict';
  var TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  var NOMINATIM = 'https://nominatim.openstreetmap.org';
  var COLORS = { 'Submitted': '#64748b', 'Under Review': '#4f46e5', 'Assigned': '#2563EB', 'In Progress': '#F59E0B', 'Resolved': '#16A34A', 'Rejected': '#DC2626' };

  if (typeof L === 'undefined') return;

  function makeMap(el, center, zoom) {
    var map = L.map(el).setView(center, zoom);
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
    return map;
  }

  /* ---- single location ---- */
  document.querySelectorAll('[data-map="point"]').forEach(function (el) {
    var point = [Number(el.dataset.lat), Number(el.dataset.lng)];
    L.marker(point).addTo(makeMap(el, point, 16));
  });

  /* ---- many complaints ---- */
  document.querySelectorAll('[data-map="markers"]').forEach(function (el) {
    var items = JSON.parse(document.getElementById(el.dataset.source).textContent);
    var map = makeMap(el, [Number(el.dataset.defaultLat), Number(el.dataset.defaultLng)], 12);
    var bounds = [];
    items.forEach(function (item) {
      var point = [item.latitude, item.longitude];
      bounds.push(point);
      // Popup content is built with textContent so complaint titles can never inject HTML.
      var popup = document.createElement('div');
      var link = document.createElement('a');
      link.href = el.dataset.link + item._id;
      link.textContent = item.title;
      var info = document.createElement('div');
      info.textContent = item.complaintId + ' · ' + item.status + ' · ' + item.urgency + ' · ' + item.area;
      popup.appendChild(link);
      popup.appendChild(info);
      L.circleMarker(point, { radius: 9, color: '#fff', weight: 2, fillColor: COLORS[item.status], fillOpacity: 0.95 })
        .bindPopup(popup).addTo(map);
    });
    if (bounds.length) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 16 });
  });

  /* ---- location picker on the complaint form ---- */
  var picker = document.getElementById('picker-map');
  if (!picker) return;

  var latInput = document.getElementById('latitude');
  var lngInput = document.getElementById('longitude');
  var addressInput = document.getElementById('address');
  var areaInput = document.getElementById('area');
  var message = document.getElementById('map-message');
  var results = document.getElementById('search-results');
  var hasStart = picker.dataset.lat !== '' && picker.dataset.lng !== '';
  var start = hasStart
    ? [Number(picker.dataset.lat), Number(picker.dataset.lng)]
    : [Number(picker.dataset.defaultLat), Number(picker.dataset.defaultLng)];
  var map = makeMap(picker, start, hasStart ? 16 : 12);
  var marker = null;
  var autoAddress = '';
  var autoArea = '';
  var lookupTimer = null;

  function say(text) { message.textContent = text; }

  function areaOf(address) {
    return address.suburb || address.neighbourhood || address.quarter || address.village
      || address.city_district || address.town || address.city || '';
  }

  /* Fill the address fields unless the user has typed their own text. */
  function fill(displayName, address) {
    if (displayName && (!addressInput.value || addressInput.value === autoAddress)) {
      autoAddress = displayName.slice(0, 250);
      addressInput.value = autoAddress;
    }
    var area = address ? areaOf(address) : '';
    if (area && (!areaInput.value || areaInput.value === autoArea)) {
      autoArea = area.slice(0, 80);
      areaInput.value = autoArea;
    }
  }

  function reverseLookup(lat, lng) {
    clearTimeout(lookupTimer);
    lookupTimer = setTimeout(function () {
      fetch(NOMINATIM + '/reverse?format=jsonv2&lat=' + lat + '&lon=' + lng)
        .then(function (r) { return r.json(); })
        .then(function (data) { fill(data.display_name, data.address); })
        .catch(function () { say('Location set. The address lookup is unavailable, so please type the address.'); });
    }, 1100); // stay within Nominatim's limit of one request per second
  }

  function setPoint(lat, lng, options) {
    options = options || {};
    latInput.value = lat.toFixed(6);
    lngInput.value = lng.toFixed(6);
    if (!marker) {
      marker = L.marker([lat, lng], { draggable: true }).addTo(map);
      marker.on('dragend', function () {
        var p = marker.getLatLng();
        setPoint(p.lat, p.lng);
      });
    } else {
      marker.setLatLng([lat, lng]);
    }
    if (options.zoom) map.setView([lat, lng], options.zoom);
    say('Location marked at ' + lat.toFixed(5) + ', ' + lng.toFixed(5) + '.');
    if (options.lookup !== false) reverseLookup(lat, lng);
  }

  if (hasStart) setPoint(start[0], start[1], { lookup: false });
  map.on('click', function (e) { var p = e.latlng.wrap(); setPoint(p.lat, p.lng); });

  [latInput, lngInput].forEach(function (input) {
    input.addEventListener('change', function () {
      var lat = parseFloat(latInput.value);
      var lng = parseFloat(lngInput.value);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) setPoint(lat, lng, { zoom: 16 });
    });
  });

  document.getElementById('locate-btn').addEventListener('click', function () {
    if (!navigator.geolocation) { say('This browser does not support geolocation.'); return; }
    say('Detecting your location…');
    navigator.geolocation.getCurrentPosition(
      function (pos) { setPoint(pos.coords.latitude, pos.coords.longitude, { zoom: 17 }); },
      function () { say('Could not detect your location. Allow location access, or click on the map.'); },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });

  function search() {
    var q = document.getElementById('place-search').value.trim();
    if (q.length < 3) { say('Type at least 3 characters to search.'); return; }
    say('Searching…');
    results.textContent = '';
    fetch(NOMINATIM + '/search?format=jsonv2&addressdetails=1&limit=5&q=' + encodeURIComponent(q))
      .then(function (r) { return r.json(); })
      .then(function (list) {
        say(list.length ? 'Choose a result, then adjust the marker if needed.' : 'No places found.');
        list.forEach(function (place) {
          var button = document.createElement('button');
          button.type = 'button';
          button.className = 'list-group-item list-group-item-action small';
          button.textContent = place.display_name;
          button.addEventListener('click', function () {
            results.textContent = '';
            setPoint(Number(place.lat), Number(place.lon), { zoom: 17, lookup: false });
            fill(place.display_name, place.address);
          });
          results.appendChild(button);
        });
      })
      .catch(function () { say('Search is unavailable. Navigate the map and click on the spot instead.'); });
  }

  document.getElementById('place-search-btn').addEventListener('click', search);
  document.getElementById('place-search').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); search(); }
  });
}());
