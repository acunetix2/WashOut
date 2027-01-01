import { Map as MapView, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import type { Position } from './types.ts';

setWorkerUrl(worker);
const NAIROBI: [number, number] = [36.82, -1.286];
/** A map with one pin. Drag the pin or press the map to move it. Loaded only where it is needed, because the map code is large. */
export default function PinMap({ at, onMove }: { at: Position | null; onMove: (p: Position) => void }) {
  const box = useRef<HTMLDivElement>(null), map = useRef<MapView>(null), pin = useRef<Marker>(null), moved = useRef(onMove), [failed, setFailed] = useState(false);
  moved.current = onMove;
  useEffect(() => {
    let m: MapView;
    const say = (p: { lat: number; lng: number }) => moved.current({ lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) });
    try {
      // Two fingers move the map on a phone, so one finger still scrolls the page.
      m = new MapView({ container: box.current!, style: 'https://tiles.openfreemap.org/styles/liberty', center: at ? [at.lng, at.lat] : NAIROBI, zoom: at ? 16 : 10, cooperativeGestures: true, dragRotate: false, pitchWithRotate: false });
    } catch { setFailed(true); return; }
    m.touchZoomRotate.disableRotation();
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    m.on('click', (e) => say(e.lngLat));
    // The style names a few small icons it does not ship. They are decoration.
    m.setMissingStyleImageResolver((id) => { if (!m.hasImage(id)) m.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) }); });
    pin.current = new Marker({ color: '#00143B', draggable: true }); pin.current.on('dragend', () => say(pin.current!.getLngLat()));
    map.current = m;
    return () => { map.current = null; m.remove(); };
  }, []);
  useEffect(() => {
    const m = map.current, p = pin.current;
    if (!m || !p || !at) return;
    const here = p.getLngLat();
    // Nothing to do when the pin itself was just dragged there.
    if (here && Math.abs(here.lat - at.lat) < 1e-6 && Math.abs(here.lng - at.lng) < 1e-6) return;
    const near = here && m.getZoom() > 13 && m.getBounds().contains([at.lng, at.lat]);
    p.setLngLat([at.lng, at.lat]).addTo(m);
    if (!near) m.jumpTo({ center: [at.lng, at.lat], zoom: 16 });
  }, [at?.lat, at?.lng]);
  return failed ? <p className="hint">This browser can't show the map. The position is still saved.</p> : <div ref={box} className="map" role="region" aria-label="Map with your pin" />;
}
