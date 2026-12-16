const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/VisorDatosSIG.Web/wwwroot/js/operations.js'), 'utf8');

test('monitoreo distingue la hora del GPS del refresco del panel y conserva el avance', async () => {
    const create = () => ({
        dataset: {}, children: [], options: [], value: '',
        setAttribute() {}, removeAttribute() {}, addEventListener() {}, add() {},
        querySelector: () => ({}), querySelectorAll: () => [],
        replaceChildren() { this.children = []; },
        append(...items) { this.children.push(...items); }
    });
    const elements = {};
    const get = id => elements[id] ??= create();
    const root = create();
    root.dataset.operation = 'monitor';
    const map = { on() {}, setView() { return this; } };
    const layer = () => ({ addTo() { return this; }, bindTooltip() { return this; },
        clearLayers() {}, getBounds: () => ({ isValid: () => false }) });
    const L = { map: () => map, tileLayer: layer, featureGroup: layer, layerGroup: layer,
        circleMarker: layer, polyline: layer };
    const tasks = [1, 2].map(sequence => ({ sequence, evidence: [], latitude: -16, longitude: -60 }));
    const data = { assignments: [{ id: 5, workerId: 8, name: 'Prueba', routeJson: '[]', tasks }],
        positions: [], serverUtc: '2026-12-16T18:00:00Z' };
    const fetch = async url => Response.json(url.includes('Preparacion') ? { ready: true }
        : url.includes('Recorridos') ? data : []);
    let refresh;
    vm.runInNewContext(source, {
        fetch, FormData, URLSearchParams, Option: class {}, L, window: { L, addEventListener() {} },
        document: { querySelector: () => root, getElementById: get, createElement: create },
        setInterval(fn) { refresh = () => { fn(); return new Promise(resolve => setImmediate(resolve)); }; }
    });
    await new Promise(resolve => setImmediate(resolve));
    const summary = () => get('operation-stops').children[0].children[0].children[0].textContent;
    assert.match(summary(), /Sin ubicación/);
    data.positions.push({ assignmentId: 5, recordedUtc: data.serverUtc, latitude: -16, longitude: -60 });
    tasks[0].completedUtc = data.serverUtc;
    await refresh();
    assert.match(summary(), /1\/2 atendidas · GPS activo · Último GPS/);
    data.serverUtc = '2026-12-16T18:01:01Z';
    await refresh();
    assert.match(summary(), /Sin señal reciente/);
    tasks[1].completedUtc = data.serverUtc;
    await refresh();
    assert.match(summary(), /2\/2 atendidas · Finalizado/);
});
