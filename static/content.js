(function () {
    'use strict';

    var DETAIL_ZOOM = 10;
    var FREE_FLOW_SPEED = 1.34; // metres per second
    var COLOURS = ['#ff6347', '#f57a44', '#ea8d41', '#de9e3e', '#d1af3a', '#c1bd36',
                   '#b0cc31', '#9cd82a', '#82e622', '#5ff217', '#00ff00'];

    var attribution =
        'Simulations &copy; <a href="https://brtkwr.com/">Bharat Kunwar</a>, ' +
        'Map data &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

    var map = L.map('map', { zoomControl: false, minZoom: 5 });
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: attribution
    }).addTo(map);
    map.setView([54.5, -3], 6);

    // Score out of 10: free-flow time to cover D90% over the simulated T90% (minutes).
    function score(p) {
        var freeFlowMinutes = p['D90%'] / FREE_FLOW_SPEED / 60;
        var s = Math.round(freeFlowMinutes / p['T90%'] * 10);
        return Math.max(0, Math.min(10, s));
    }

    function esc(text) {
        return String(text).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function num(n) {
        return Math.round(n).toLocaleString('en-GB');
    }

    function stat(value, label) {
        return '<div class="stat"><b>' + value + '</b><span>' + label + '</span></div>';
    }

    function popupHtml(feature) {
        var p = feature.properties;
        var isCity = feature.geometry.type !== 'Point';
        var s = score(p);
        var html = '<div class="popup">' +
            '<h2>' + esc(p.name) + '</h2>' +
            '<p class="kind">' + (isCity ? 'City overview' : 'Exit detail') + '</p>' +
            '<div class="stats">' +
            stat('<i class="badge" style="background:' + COLOURS[s] + '"></i>' + s + '/10', 'evacuation score') +
            stat(num(p.pop), 'assumed evacuees');
        if (isCity) html += stat(num(p.no_of_destins), 'identifiable exits');
        html += '</div>';

        if (isCity && p.video) {
            html += '<video controls preload="metadata" src="' + esc(encodeURI(p.video)) + '">' +
                'Your browser does not support the video tag.</video>';
        }

        html += '<table><thead><tr><th>Evacuees</th><th>Distance to nearest exit</th><th>Time to evacuate</th></tr></thead><tbody>';
        ['10', '50', '90'].forEach(function (pc) {
            html += '<tr><td>' + pc + '%</td><td>' + num(p['D' + pc + '%']) + ' m</td><td>' +
                num(p['T' + pc + '%']) + ' min</td></tr>';
        });
        return html + '</tbody></table></div>';
    }

    function style(feature) {
        return { weight: 0, fillColor: COLOURS[score(feature.properties)], fillOpacity: 0.55 };
    }

    // City polygons: clicking one zooms in to show its exits, then opens its summary.
    var cityPopup = L.popup({ maxWidth: 360, autoPanPadding: [20, 20] });

    function openCity(e) {
        var feature = e.layer.feature;
        if (map.getZoom() < DETAIL_ZOOM) {
            map.setView(e.latlng, DETAIL_ZOOM, { animate: false });
        }
        cityPopup.setLatLng(e.latlng).setContent(popupHtml(feature)).openOn(map);
    }

    var exits = L.layerGroup();

    function loadJson(url) {
        return fetch(url).then(function (r) {
            if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
            return r.json();
        });
    }

    loadJson('overview.json').then(function (data) {
        var cities = L.geoJSON(data, { style: style }).on('click', openCity).addTo(map);
        map.fitBounds(cities.getBounds(), { padding: [20, 20] });
    }).catch(function (err) { console.error(err); });

    loadJson('detail.json').then(function (data) {
        L.geoJSON(data, {
            pointToLayer: function (feature, latlng) {
                return L.circleMarker(latlng, {
                    radius: 9,
                    color: '#fff',
                    weight: 2,
                    fillColor: COLOURS[score(feature.properties)],
                    fillOpacity: 0.75
                });
            },
            onEachFeature: function (feature, layer) {
                layer.bindPopup(popupHtml(feature), { maxWidth: 360 });
            }
        }).addTo(exits);
        toggleExits();
    }).catch(function (err) { console.error(err); });

    // Exit markers only make sense once zoomed in to a city.
    function toggleExits() {
        if (map.getZoom() >= DETAIL_ZOOM) map.addLayer(exits);
        else map.removeLayer(exits);
    }
    map.on('zoomend', toggleExits);

    // Brand card with links and the About button.
    var brand = L.control({ position: 'topleft' });
    brand.onAdd = function () {
        var div = L.DomUtil.create('div', 'card brand');
        div.innerHTML =
            '<h1>MassEvac</h1>' +
            '<p>Simulated walking evacuation of UK cities. Zoom in and click a city to begin.</p>' +
            '<div class="links">' +
            '<button type="button" class="button" data-open="about">About</button>' +
            '<a href="https://brtkwr.com/" target="_blank" rel="noopener">Blog</a>' +
            '<a href="https://scholar.google.co.uk/citations?user=1j1MYeoAAAAJ" target="_blank" rel="noopener">Scholar</a>' +
            '</div>';
        L.DomEvent.disableClickPropagation(div);
        return div;
    };
    brand.addTo(map);

    var legend = L.control({ position: 'bottomleft' });
    legend.onAdd = function () {
        var div = L.DomUtil.create('div', 'card legend');
        div.innerHTML = '<strong>Evacuation score</strong><div class="scale"></div>' +
            '<p class="scale-labels"><span>0, slow</span><span>10, free flowing</span></p>';
        return div;
    };
    legend.addTo(map);

    // Dialogs: About and the image viewer.
    var about = document.getElementById('about');
    var viewer = document.getElementById('viewer');
    var gallery = [];
    var shown = 0;

    function showImage(i) {
        shown = (i + gallery.length) % gallery.length;
        var link = gallery[shown];
        viewer.querySelector('img').src = link.getAttribute('href');
        viewer.querySelector('img').alt = link.dataset.caption;
        viewer.querySelector('figcaption').textContent = link.dataset.caption;
        viewer.querySelector('.viewer-nav').hidden = gallery.length < 2;
    }

    document.addEventListener('click', function (e) {
        var opener = e.target.closest('[data-open]');
        if (opener) {
            document.getElementById(opener.dataset.open).showModal();
            return;
        }
        var link = e.target.closest('a[data-gallery]');
        if (link) {
            e.preventDefault();
            gallery = Array.prototype.slice.call(
                document.querySelectorAll('a[data-gallery="' + link.dataset.gallery + '"]'));
            showImage(gallery.indexOf(link));
            viewer.showModal();
            return;
        }
        var step = e.target.closest('[data-step]');
        if (step) {
            showImage(shown + Number(step.dataset.step));
            return;
        }
        if (e.target.closest('[data-close]')) {
            e.target.closest('dialog').close();
            return;
        }
        // A click on the backdrop lands on the dialog element itself.
        if (e.target === about || e.target === viewer) e.target.close();
    });

    viewer.addEventListener('keydown', function (e) {
        if (gallery.length < 2) return;
        if (e.key === 'ArrowLeft') showImage(shown - 1);
        if (e.key === 'ArrowRight') showImage(shown + 1);
    });
})();
