(() => {
    const root = document.querySelector('[data-operation]');
    if (!root) return;
    const get = id => document.getElementById(id);
    const status = message => get('operation-status').textContent = message;
    const token = root.querySelector('input[name="__RequestVerificationToken"]')?.value;
    const endpoint = '/Operaciones/';
    const label = reconnect => reconnect ? 'Reconexión' : 'Corte';
    const coords = point => [point.lat ?? point.Lat, point.lng ?? point.Lng];
    const node = (tag, text, classes) => {
        const element = document.createElement(tag);
        element.textContent = text;
        if (classes) element.className = classes;
        return element;
    };
    async function request(path, body) {
        const form = body instanceof FormData;
        const headers = body ? { RequestVerificationToken: token, ...(!form && { 'Content-Type': 'application/json' }) } : {};
        const response = await fetch(endpoint + path, {
            method: body ? 'POST' : 'GET', headers,
            body: body ? (form ? body : JSON.stringify(body)) : undefined, cache: 'no-store'
        });
        if (response.status === 204) return null;
        const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
        if (!response.ok || !data) {
            throw new Error(data?.message || (response.redirected || response.status === 401
                ? 'Inicia sesión de nuevo.' : 'No se pudo completar la operación. Comprueba la conexión y la configuración de operaciones.'));
        }
        return data;
    }
    function mapView() {
        if (!window.L) throw new Error('No se pudo cargar el mapa.');
        const map = L.map('operation-map').setView([-16.38, -60.96], 13);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(map);
        const element = document.getElementById('operation-map');
        let userMoved = false;
        map.on('dragstart zoomstart click', () => { userMoved = true; });
        fetch('/api/capas', { cache: 'no-store' }).then(response => {
            if (!response.ok) throw new Error('No se pudo consultar la extensión del mapa.');
            return response.json();
        }).then(items => {
            const cadastralBounds = items.find(item => item.key === 'manzanas')?.boundingBox;
            const streetBounds = items.find(item => item.key === 'vias')?.boundingBox;
            const box = cadastralBounds ?? streetBounds;
            if (box && !userMoved) {
                map.invalidateSize({ pan: false });
                map.fitBounds([[box[1], box[0]], [box[3], box[2]]], { padding: [24, 24], maxZoom: 16 });
            }
        }).catch(() => { /* El mapa base permanece disponible. */ });
        if ('ResizeObserver' in window) {
            const observer = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }));
            observer.observe(element);
            map.on('unload', () => observer.disconnect());
        }
        return map;
    }
    function assignments() {
        const map = mapView();
        const route = L.featureGroup().addTo(map);
        const kind = get('operation-kind');
        const staff = get('operation-worker');
        const calculate = get('calculate-assignment');
        const save = get('save-assignment');
        const form = get('assignment-form');
        const count = get('operation-count');
        const saveLabel = save.querySelector('span');
        const selectStart = get('select-start');
        const confirmStart = get('confirm-start');
        const coordinates = get('start-coordinates');
        let start, marker, draft, editing = false, busy = false, revision = 0, staffRequest = 0;
        const mode = get('destination-mode');
        const manual = () => mode.value === 'manual';
        const pins = L.featureGroup().addTo(map);
        const chosen = new Map();
        let loading = false, generation = 0, available = 0, loaded = false, hasWorkers = false;
        const caption = p => 'Código ' + (p.code ?? '#' + p.id);
        function updateSelection() {
            const summary = get('destination-summary');
            summary.textContent = !start ? 'Confirma el origen para ver los destinos.'
                : loading ? 'Cargando conexiones…'
                : !loaded ? 'Pulsa Actualizar puntos para consultar las conexiones disponibles.'
                : chosen.size + ' de 50 seleccionados · ' + available + ' disponibles';
            const chips = get('chosen-destinations');
            chips.replaceChildren();
            for (const item of chosen.values()) {
                const remove = node('button', caption(item.point) + ' ×', 'btn btn-sm btn-outline-primary');
                remove.type = 'button';
                remove.setAttribute('aria-label', 'Quitar ' + caption(item.point));
                remove.onclick = () => toggle(item);
                chips.append(remove);
            }
        }
        function toggle(item) {
            if (busy || !manual() || !start || loading) return;
            const { point, pin } = item;
            const add = !chosen.has(point.id);
            if (add && chosen.size >= 50) return status('Máximo 50 destinos por ruta.');
            if (add) chosen.set(point.id, item);
            else chosen.delete(point.id);
            pin.setStyle({ fillColor: add ? '#1759bc' : '#ba5005' });
            pin.setRadius(add ? 10 : 7);
            invalidate();
            updateSelection();
            status(chosen.size ? 'Pulsa Calcular ruta o toca otro punto para cambiar la selección.'
                : 'Toca una conexión naranja para agregarla.');
        }
        function resetDestinations() {
            generation++;
            pins.clearLayers();
            chosen.clear();
            available = 0;
            loaded = loading = false;
            invalidate();
            updateSelection();
        }
        async function loadDestinations() {
            resetDestinations();
            if (!manual() || !start) return;
            pins.addTo(map);
            const version = generation;
            loading = true;
            syncButtons();
            updateSelection();
            try {
                const points = await request('Destinos?reconnect=' + (kind.value === 'reconnect'));
                if (version !== generation) return;
                available = points.length;
                for (const point of points) {
                    const pin = L.circleMarker(coords(point), { radius: 7, color: '#fff', weight: 2,
                        fillColor: '#ba5005', fillOpacity: 1, bubblingMouseEvents: false })
                        .bindTooltip(caption(point)).addTo(pins);
                    pin.on('click', () => toggle({ point, pin }));
                }
                loaded = true;
                if (available) {
                    map.fitBounds(pins.getBounds().extend(marker.getLatLng()), { padding: [40, 68], maxZoom: 17 });
                    status('Toca los puntos naranjas para agregarlos. Toca los azules para quitarlos.');
                } else status(kind.value === 'reconnect'
                    ? 'No hay conexiones cortadas libres para reconexión.'
                    : 'No hay destinos libres. En Registros geográficos marca conexiones para corte y actualiza los puntos.');
            } catch (error) {
                if (version === generation) status(error.message);
            } finally {
                if (version === generation) {
                    loading = false;
                    updateSelection();
                    syncButtons();
                }
            }
        }
        function displayMode() {
            get('count-field').hidden = manual();
            get('destination-tools').hidden = !manual();
            count.disabled = manual();
        }
        displayMode();
        mode.addEventListener('change', () => {
            displayMode();
            loadDestinations();
            changed();
        });
        get('reload-destinations').addEventListener('click', loadDestinations);
        get('clear-destinations').addEventListener('click', () => {
            if (busy || editing) return;
            for (const { pin } of chosen.values()) {
                pin.setStyle({ fillColor: '#ba5005' });
                pin.setRadius(7);
            }
            chosen.clear();
            changed();
            updateSelection();
        });
        function syncButtons() {
            selectStart.disabled = busy || editing;
            selectStart.setAttribute('aria-pressed', String(editing));
            selectStart.textContent = start ? 'Cambiar punto de partida' : 'Seleccionar punto de partida';
            confirmStart.disabled = busy || !editing || !marker;
            kind.disabled = mode.disabled = busy;
            staff.disabled = busy || !hasWorkers;
            count.disabled = busy || manual();
            get('reload-destinations').disabled = busy || loading || !start;
            get('clear-destinations').disabled = busy || editing || !chosen.size;
            calculate.disabled = busy || !staff.value || !start || (manual() && !chosen.size);
            save.disabled = busy || !draft;
        }
        function invalidate() {
            revision++;
            draft = null;
            saveLabel.textContent = 'Guardar asignación';
            syncButtons();
            route.clearLayers();
            get('operation-stops').replaceChildren();
        }
        async function workers() {
            const version = ++staffRequest;
            const currentKind = kind.value;
            staff.replaceChildren(new Option('Cargando trabajadores…', ''));
            hasWorkers = false;
            invalidate();
            try {
                const list = await request('Trabajadores?reconnect=' + (currentKind === 'reconnect'));
                if (version !== staffRequest) return;
                staff.replaceChildren(new Option(list.length ? 'Selecciona un trabajador' : 'Sin trabajadores disponibles', ''), ...list.map(u => new Option(u.nombre, u.id)));
                hasWorkers = list.length > 0;
                status(list.length ? 'Selecciona un trabajador.' : 'No hay trabajadores activos con el rol de ' + (currentKind === 'reconnect' ? 'Reconector.' : 'Cortador.'));
            } catch (error) {
                if (version !== staffRequest) return;
                staff.replaceChildren(new Option('Error al cargar trabajadores', ''));
                status(error.message);
            } finally { syncButtons(); }
        }
        kind.addEventListener('change', async () => {
            resetDestinations();
            const version = generation;
            await workers();
            if (version === generation && start && manual() && !staff.disabled) loadDestinations();
        });
        function changed() {
            invalidate();
            if (!staff.value) return status('Selecciona un trabajador.');
            if (start && manual() && !chosen.size) {
                if (loaded && !available) return status('No hay conexiones libres para esta operación.');
                return status('Selecciona conexiones disponibles en el mapa.');
            }
            if (start) return status('Pulsa Calcular ruta antes de guardar.');
            if (!editing) return status('Pulsa Seleccionar punto de partida.');
            status(marker ? 'Confirma la posición del marcador verde.' : 'Toca una calle en el mapa.');
        }
        staff.addEventListener('change', changed);
        count.addEventListener('input', changed);
        function showCoordinates() {
            const { lat, lng } = marker.getLatLng();
            coordinates.textContent = (editing ? 'Por confirmar' : 'Inicio confirmado') +
                ' · ' + lat.toFixed(6) + ', ' + lng.toFixed(6);
        }
        selectStart.addEventListener('click', () => {
            if (busy || editing) return;
            editing = true;
            start = null;
            if (loading) resetDestinations();
            pins.remove();
            invalidate();
            updateSelection();
            get('operation-map').classList.add('selecting-start');
            if (marker) {
                marker.dragging.enable();
                showCoordinates();
            }
            status('Toca una calle en el mapa y confirma el punto de partida.');
        });
        map.on('click', e => {
            if (busy) return;
            if (start) {
                if (manual() && available) status('Toca un punto de conexión, no una calle. Para cambiar el origen pulsa Cambiar punto de partida.');
                return;
            }
            if (!editing) return status('Pulsa Seleccionar punto de partida para elegir una calle.');
            if (marker) marker.setLatLng(e.latlng);
            else {
                const icon = L.divIcon({ className: 'route-start-pin', iconSize: [26, 26], iconAnchor: [13, 26] });
                marker = L.marker(e.latlng, { icon, draggable: true, title: 'Punto de partida' })
                    .addTo(map).bindTooltip('Inicio', { permanent: true, direction: 'top', offset: [0, -28] });
                marker.on('move', showCoordinates);
            }
            showCoordinates();
            syncButtons();
            status('Arrastra el marcador verde o toca otra calle. Después, confirma el punto de partida.');
        });
        confirmStart.addEventListener('click', () => {
            if (!editing || !marker || busy) return;
            const { lat, lng } = marker.getLatLng();
            start = { lat, lng };
            editing = false;
            marker.dragging.disable();
            get('operation-map').classList.remove('selecting-start');
            showCoordinates();
            syncButtons();
            if (manual()) {
                if (!loaded) return loadDestinations();
                pins.addTo(map);
                updateSelection();
                return status('Inicio confirmado. Revisa tus destinos o actualiza los puntos.');
            }
            status(staff.value ? 'Inicio confirmado. Pulsa Calcular ruta.' : 'Inicio confirmado. Selecciona un trabajador.');
        });
        async function plan(persist) {
            if (busy) return;
            if (!start) return status('Selecciona y confirma el punto de partida antes de calcular.');
            if (!staff.value) return status('Selecciona un trabajador.');
            if (manual() && !chosen.size) return status('Elige al menos una conexión disponible en el mapa.');
            if (!form.reportValidity()) return;
            if (persist && !draft) return;
            if (!persist) invalidate();
            const version = revision;
            const input = { workerId: Number(staff.value), reconnect: kind.value === 'reconnect',
                count: manual() ? chosen.size : Number(count.value), start, preview: persist ? draft : null,
                destinationIds: manual() ? [...chosen.keys()] : null };
            busy = true;
            syncButtons();
            status(persist ? 'Guardando…' : 'Calculando sobre la red de vías…');
            try {
                const data = await request('Ruta', input);
                if (persist) {
                    resetDestinations();
                    return status('Asignación guardada #' + data.id + (manual() ? '. Actualiza los puntos para otra ruta.' : ''));
                }
                if (version !== revision) return;
                const total = data.stops.length;
                if (!total || !data.preview) return status('No se obtuvo una ruta válida. Vuelve a calcularla.');
                if (manual() && (total !== chosen.size || data.stops.some(s => !chosen.has(s.id))))
                    return status('La selección cambió. Actualiza los destinos antes de guardar.');
                const tasks = total === 1 ? '1 tarea' : total + ' tareas';
                const partial = total < input.count;
                if (partial) count.value = total;
                L.polyline(data.path.map(coords), { weight: 5, interactive: false }).addTo(route);
                data.stops.forEach((stop, i) => {
                    L.circleMarker(coords(stop.point), { interactive: false, fillOpacity: 1, fillColor: '#1759bc',
                        color: '#fff', radius: 11 }).bindTooltip(String(i + 1),
                        { permanent: true, direction: 'center', className: 'route-number' }).addTo(route);
                    get('operation-stops').append(node('li', [stop.code, stop.nombre].filter(Boolean).join(' · ') || '#' + stop.id));
                });
                map.fitBounds(route.getBounds().extend(marker.getLatLng()), { padding: [40, 68], maxZoom: 17 });
                draft = data.preview;
                saveLabel.textContent = 'Guardar ' + tasks;
                const summary = tasks + ' · ' + (data.meters / 1000).toFixed(2) + ' km sobre la red';
                status(partial
                    ? 'De las ' + input.count + ' solicitadas, solo se pueden asignar ' + total + '. Revisa la ruta antes de guardar. ' + summary
                    : summary + ' · Ya puedes guardar la asignación.');
            } catch (error) { if (version === revision) status(error.message); }
            finally { busy = false; syncButtons(); }
        }
        form.addEventListener('submit', event => { event.preventDefault(); plan(false); });
        save.addEventListener('click', () => plan(true));
        workers();
    }
    function monitor() {
        const map = mapView();
        const paths = L.featureGroup().addTo(map);
        const playback = L.layerGroup().addTo(map);
        let tracks = [], playing, busy = false, fit = true;
        const worker = get('monitor-worker');
        const play = get('monitor-play');
        const playLabel = play.querySelector('span');
        play.disabled = true;
        function stop() {
            clearInterval(playing);
            playing = undefined;
            playback.clearLayers();
            playLabel.textContent = 'Reproducir recorrido';
        }
        const boliviaTime = new Intl.DateTimeFormat('es-BO', { timeZone: 'America/La_Paz', timeStyle: 'medium' });
        async function refresh() {
            if (busy || playing) return;
            busy = true;
            try {
                const params = new URLSearchParams({ day: get('monitor-day').value });
                if (worker.value) params.set('worker', worker.value);
                if (get('monitor-kind').value) params.set('reconnect', get('monitor-kind').value);
                const data = await request('Recorridos?' + params);
                paths.clearLayers();
                tracks = [];
                const cards = get('operation-stops');
                const expanded = new Set([...cards.querySelectorAll('details[open]')].map(c => c.dataset.assignment));
                cards.replaceChildren();
                const now = Date.parse(data.serverUtc);
                const names = new Map([...worker.options].slice(1).map(option => [option.value, option.text]));
                for (const a of data.assignments) {
                    if (!names.has(String(a.workerId))) {
                        const name = a.name || '#' + a.workerId;
                        names.set(String(a.workerId), name);
                        worker.add(new Option(name, a.workerId));
                    }
                    const samples = data.positions.filter(p => p.assignmentId === a.id).reverse();
                    const actual = samples.map(p => [p.latitude, p.longitude]);
                    const planned = JSON.parse(a.routeJson).map(coords);
                    if (planned.length) L.polyline(planned, { color: '#2563eb', dashArray: '5 8' }).addTo(paths);
                    const done = a.tasks.filter(t => t.completedUtc).length;
                    const complete = done === a.tasks.length;
                    const name = a.name || 'Trabajador';
                    const stamp = samples.at(-1)?.recordedUtc;
                    const last = stamp && new Date(stamp.endsWith('Z') ? stamp : stamp + 'Z');
                    const recent = last && now - last <= 60000;
                    const state = complete ? 'Finalizado' : !last ? 'Sin ubicación' : recent ? 'GPS activo' : 'Sin señal reciente';
                    const locationLabel = state + (last ? ' · Último GPS ' + boliviaTime.format(last) : '');
                    if (actual.length) {
                        tracks.push(actual);
                        L.polyline(actual, { color: '#0f766e', weight: 4 }).addTo(paths);
                        L.circleMarker(actual.at(-1), { radius: 10, color: '#fff', weight: 3, fillOpacity: 1,
                            fillColor: complete ? '#64748b' : recent ? '#087744' : '#b45309' })
                            .bindTooltip(node('span', name + ' · ' + locationLabel),
                                { permanent: !complete, direction: 'top', offset: [0, -10] }).addTo(paths);
                    }
                    const card = node('details', '', 'record-item mb-2');
                    card.dataset.assignment = String(a.id);
                    card.open = expanded.has(String(a.id));
                    const summary = node('summary', label(a.reconnect) + ' #' + a.id + ' · ' + name);
                    const progress = node('progress', '');
                    progress.max = a.tasks.length || 1;
                    progress.value = done;
                    progress.setAttribute('aria-label', 'Avance de la asignación ' + a.id);
                    summary.append(node('span', done + '/' + a.tasks.length + ' atendidas · ' + locationLabel,
                        'd-block small mt-1'), progress);
                    card.append(summary);
                    if (actual.length) {
                        const locate = node('button', 'Ver última ubicación', 'btn btn-sm btn-outline-primary');
                        locate.onclick = () => map.setView(actual.at(-1), 17);
                        card.append(locate);
                    }
                    const list = node('ol', '', 'mt-2');
                    a.tasks.forEach(t => {
                        L.circleMarker([t.latitude, t.longitude], { radius: 6, color: '#fff', fillOpacity: 1,
                            fillColor: t.completedUtc ? '#64748b' : '#1759bc' })
                            .bindTooltip('Parada ' + t.sequence + ' · #' + a.id).addTo(paths);
                        const row = node('li', t.completedUtc ? (t.observed ? 'Observado' : 'Realizado') : 'Pendiente');
                        if (t.completedUtc) {
                            const utc = new Date(t.completedUtc + (t.completedUtc.endsWith('Z') ? '' : 'Z'));
                            row.append(' · ' + utc.toLocaleString('es-BO', { timeZone: 'America/La_Paz' }));
                            if (t.meter) row.append(' · Medidor ' + t.meter + ' / ' + t.reading);
                            if (t.observation) row.append(' · ' + t.observation);
                            if (t.reportLat != null) {
                                const gps = [t.reportLat, t.reportLng];
                                const locate = node('button', 'Ubicar reporte', 'btn btn-sm btn-link');
                                locate.onclick = () => map.setView(gps, 17);
                                row.append(' ', locate);
                                L.circleMarker(gps, { radius: 4, color: '#b45309' }).addTo(paths);
                            }
                        }
                        t.evidence.forEach((id, index) => {
                            const link = node('a', 'Foto ' + (index + 1), 'ms-2');
                            link.href = endpoint + 'Evidencia/' + id;
                            row.append(link);
                        });
                        list.append(row);
                    });
                    card.append(list);
                    cards.append(card);
                }
                if (fit && paths.getBounds().isValid()) {
                    map.fitBounds(paths.getBounds(), { padding: [20, 20], maxZoom: 17 });
                    fit = false;
                }
                play.disabled = !tracks.length;
                status(data.assignments.length ? 'Actualizado ' + new Date().toLocaleTimeString() + ' · azul planificado, verde registrado' : 'Sin recorridos para esos filtros.');
            } catch (error) { status(error.message); }
            finally { busy = false; }
        }
        get('monitor-filter').addEventListener('submit', event => { event.preventDefault(); stop(); fit = true; refresh(); });
        play.addEventListener('click', () => {
            if (playing) return stop();
            playLabel.textContent = 'Detener reproducción';
            const markers = tracks.map(track => L.circleMarker(track[0], { radius: 8, color: '#c2410c' }).addTo(playback));
            let index = 0;
            playing = setInterval(() => {
                index++;
                tracks.forEach((track, i) => markers[i].setLatLng(track[Math.min(index, track.length - 1)]));
                if (tracks.every(track => index >= track.length)) stop();
            }, 550);
        });
        refresh();
        const timer = setInterval(() => { if (!document.hidden) refresh(); }, 8000);
        window.addEventListener('pagehide', () => { clearInterval(timer); stop(); });
    }
    function field() {
        const form = get('field-report');
        const holder = get('field-assignments');
        const native = navigator.userAgent.includes('VisorDatosSIGMobile');
        let task, position, tracking, trackTimer, nativePending, saving = false;
        let photos = [];
        function showPhotos() {
            get('photo-status').textContent = photos.length ? photos.length + '/3 fotos listas: ' + photos.map(photo => photo.name).join(', ') : 'Sin fotos seleccionadas.';
            get('clear-photos').hidden = !photos.length;
        }
        get('clear-photos').onclick = () => { photos = []; showPhotos(); };
        form.elements.Photos.onchange = () => {
            if (form.elements.Photos.files.length + photos.length > 3) status('Puedes adjuntar hasta tres fotos.');
            else photos.push(...form.elements.Photos.files);
            form.elements.Photos.value = '';
            showPhotos();
        };
        const mode = get('travel-mode');
        const navigate = get('field-navigate');
        function nativeRequest(action) {
            if (nativePending) return Promise.reject(new Error('Espera a que termine la solicitud anterior.'));
            return new Promise((resolve, reject) => {
                const timeout = setTimeout(() => { nativePending = null; reject(new Error('La solicitud al teléfono expiró.')); }, 90000);
                nativePending = result => {
                    clearTimeout(timeout);
                    nativePending = null;
                    if (result.error) reject(new Error(result.error));
                    else resolve(result);
                };
                location.href = 'visordatos-field://' + action;
            });
        }
        if (native) {
            navigate.removeAttribute('target');
            window.visorNativeResult = result => nativePending?.(result);
            get('native-photo').hidden = false;
            form.elements.Photos.closest('label').hidden = true;
            get('native-photo').onclick = async () => {
                if (photos.length >= 3) return status('Puedes adjuntar hasta tres fotos.');
                const selected = task;
                try {
                    const result = await nativeRequest('photo');
                    if (task !== selected) return;
                    const bytes = Uint8Array.from(atob(result.photo), c => c.charCodeAt(0));
                    photos.push(new File([bytes], result.name, { type: result.type }));
                    showPhotos();
                } catch (error) { status(error.message); }
            };
        }
        function locate() {
            if (native) return nativeRequest('gps');
            if (!window.isSecureContext || !navigator.geolocation)
                return Promise.reject(new Error('Abre el sitio por HTTPS para usar el GPS del navegador.'));
            return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
                p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
                e => reject(new Error('GPS no disponible. Revisa el permiso y la ubicación del dispositivo. ' + e.message)),
                { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }));
        }
        function updateLocation() {
            if (!task || !position) { navigate.hidden = true; return; }
            const rad = Math.PI / 180;
            const a = Math.sin((task.latitude - position.lat) * rad / 2) ** 2
                + Math.cos(task.latitude * rad) * Math.cos(position.lat * rad) * Math.sin((task.longitude - position.lng) * rad / 2) ** 2;
            const distance = Math.round(12742000 * Math.asin(Math.sqrt(Math.min(1, a))));
            get('field-location').textContent = 'Destino ' + task.latitude.toFixed(6) + ', ' + task.longitude.toFixed(6)
                + ' · Actual ' + position.lat.toFixed(6) + ', ' + position.lng.toFixed(6)
                + ' · ' + distance + ' m en línea recta · precisión ' + Math.round(position.accuracy) + ' m';
            const params = new URLSearchParams({ api: '1', destination: task.latitude + ',' + task.longitude, travelmode: mode.value, dir_action: 'navigate' });
            navigate.href = 'https://www.google.com/maps/dir/?' + params;
            navigate.hidden = false;
        }
        function select(t) {
            if (saving) return;
            task = t;
            position = null;
            photos = [];
            form.reset();
            showPhotos();
            get('meter-details').hidden = false;
            form.hidden = false;
            get('field-destination').textContent = 'Orden ' + t.sequence + ' · ' + (t.codFijoValor ?? t.id);
            get('field-location').textContent = 'Destino ' + t.latitude.toFixed(6) + ', ' + t.longitude.toFixed(6);
            updateLocation();
            form.scrollIntoView({ block: 'nearest' });
        }
        function stopTracking(message) {
            clearTimeout(trackTimer);
            if (native && tracking && message)
                nativeRequest('stop').catch(error => status(error.message));
            tracking = null;
            if (message) status(message);
        }
        async function startTracking(id) {
            if (!native && tracking === id) return;
            if (!native) {
                stopTracking();
                tracking = id;
                status('Solicitando GPS para el recorrido #' + id + '…');
                track(id);
                return;
            }
            try {
                await nativeRequest('track/' + id + '#' + encodeURIComponent(token));
                tracking = id;
                status('Recorrido iniciado. Android comparte la ubicación en segundo plano durante la navegación.');
            } catch (error) { status(error.message); }
        }
        async function track(id) {
            if (tracking !== id) return;
            try {
                if (document.hidden) status('Seguimiento pausado. Mantén Mis tareas visible para enviar GPS.');
                else if (!saving && !nativePending) {
                    const gps = await locate();
                    if (tracking !== id) return;
                    if (gps.accuracy <= 100) {
                        await request('Posicion/' + id, gps);
                        if (tracking === id) status('Recorrido #' + id + ' activo · ubicación enviada ' + new Date().toLocaleTimeString());
                    } else status('Recorrido activo · esperando mejor precisión del GPS.');
                }
            } catch (error) { if (tracking === id) status(error.message); }
            if (tracking === id) trackTimer = setTimeout(() => track(id), 12000);
        }
        async function load() {
            try {
                const data = await request('Tareas');
                holder.replaceChildren();
                if (!data.length) holder.append(node('p', 'Todavía no tienes asignaciones.'));
                if (tracking && !data.some(a => a.id === tracking && a.tasks.some(t => !t.completedUtc))) stopTracking();
                data.forEach(a => {
                    const group = node('section', '', 'field-assignment');
                    const total = a.tasks.length;
                    const completed = a.tasks.filter(t => t.completedUtc).length;
                    const pending = total - completed;
                    const header = node('div', '', 'field-assignment-header');
                    const title = node('h2', label(a.reconnect) + ' #' + a.id, 'h5 mb-1');
                    const summary = node('p', completed + ' de ' + total + ' tareas registradas · ' + pending + ' pendientes', 'field-assignment-summary');
                    const progress = document.createElement('progress');
                    progress.className = 'field-assignment-progress';
                    progress.max = Math.max(total, 1);
                    progress.value = completed;
                    progress.setAttribute('aria-label', 'Avance de ' + label(a.reconnect) + ' #' + a.id);
                    header.append(title, summary, progress);
                    group.append(header);
                    if (pending) {
                        const actions = node('div', '', 'field-assignment-actions');
                        const start = node('button', 'Iniciar recorrido', 'btn btn-outline-primary btn-sm');
                        const end = node('button', 'Detener recorrido', 'btn btn-outline-secondary btn-sm');
                        start.type = end.type = 'button';
                        start.onclick = () => startTracking(a.id);
                        end.onclick = () => { if (tracking === a.id) stopTracking('Recorrido detenido.'); };
                        actions.append(start, end);
                        group.append(actions);
                    }
                    const list = node('ol', '', 'field-task-list');
                    a.tasks.forEach(t => {
                        const row = node('li', '', 'field-task-card');
                        const details = node('div', '', 'field-task-details');
                        const line = node('div', '', 'field-task-topline');
                        const sequence = node('span', 'Parada ' + t.sequence, 'field-task-sequence');
                        const state = node('span', t.completedUtc ? (t.observed ? 'Observado' : 'Realizado') : 'Pendiente',
                            'field-task-state ' + (t.completedUtc ? (t.observed ? 'is-observed' : 'is-done') : 'is-pending'));
                        line.append(sequence, state);
                        const name = node('strong', t.nombre || 'Conexión de agua', 'field-task-name');
                        const code = node('span', 'Código fijo: ' + (t.codFijoValor ?? t.id), 'field-task-code');
                        details.append(line, name, code);
                        row.append(details);
                        if (!t.completedUtc) {
                            const button = node('button', 'Abrir tarea', 'btn btn-primary field-task-action');
                            button.type = 'button';
                            button.onclick = () => select(t);
                            row.append(button);
                        }
                        list.append(row);
                    });
                    group.append(list);
                    holder.append(group);
                });
            } catch (error) { status(error.message); }
        }
        get('get-gps').onclick = async () => {
            const selected = task;
            try { const gps = await locate(); if (task === selected) { position = gps; updateLocation(); } }
            catch (error) { status(error.message); }
        };
        mode.onchange = updateLocation;
        form.elements.Observed.onchange = () => get('meter-details').hidden = form.elements.Observed.value === 'true';
        form.onsubmit = async e => {
            e.preventDefault();
            if (saving || !task) return;
            const observed = form.elements.Observed.value === 'true';
            const description = observed ? 'registrar la observación' : 'confirmar el trabajo realizado';
            if (!window.confirm('¿Deseas ' + description + ' de la parada ' + task.sequence + '? Se guardará con la ubicación GPS actual.')) return;
            saving = true;
            const selected = task;
            const submit = form.querySelector('button[type="submit"], button:not([type])');
            submit.disabled = true;
            status('Obteniendo ubicación actual…');
            try {
                const data = new FormData(form);
                position = await locate();
                updateLocation();
                data.set('Lat', position.lat);
                data.set('Lng', position.lng);
                data.set('Accuracy', position.accuracy);
                data.delete('Photos');
                photos.forEach(photo => data.append('Photos', photo));
                await request('Resultado/' + selected.id, data);
                status('Resultado guardado.');
                form.hidden = true;
                task = null;
                await load();
            } catch (error) { status(error.message); }
            finally { saving = false; submit.disabled = false; }
        };
        load();
        window.addEventListener('pagehide', () => stopTracking());
    }
    async function initialize() {
        root.setAttribute('aria-busy', 'true');
        status('Comprobando disponibilidad de operaciones…');
        const controls = root.querySelectorAll('input:not([type="hidden"]), select, button, textarea');
        const disabled = [...controls].map(control => control.disabled);
        controls.forEach(control => control.disabled = true);
        try {
            const data = await request('Preparacion');
            if (!data.ready) {
                get('operation-status').classList.add('operation-alert');
                status('El mapa está disponible para consulta. Para habilitar las operaciones, el administrador debe aplicar la extensión SQL de la fase 2.');
                get('operation-worker')?.replaceChildren(new Option('Pendiente de configuración SQL', ''));
                if (root.dataset.operation !== 'field' && window.L) mapView();
                return;
            }
            controls.forEach((control, index) => control.disabled = disabled[index]);
            status('');
            if (root.dataset.operation === 'assign') assignments();
            if (root.dataset.operation === 'monitor') monitor();
            if (root.dataset.operation === 'field') field();
        } catch (error) {
            get('operation-status').classList.add('operation-alert');
            status(error.message);
        } finally { root.removeAttribute('aria-busy'); }
    }
    initialize();
})();
