/*

The least of Leaflet that the map (system/map.js) uses, to run its code in jsc: layers that
make svg paths with their classes in one svg, a map that moves at once (no animation) and
tells moveend and zoomend. Nothing is drawn; positions are worked out as Web Mercator.

*/

var L = (() => {
  const SVG = 'http://www.w3.org/2000/svg';
  const point = (x, y) => ({ x, y, subtract: q => point(x - q.x, y - q.y), add: q => point(x + q.x, y + q.y), divideBy: k => point(x / k, y / k) });
  const latlng = ll => ({ lat: ll.lat ?? ll[0], lng: ll.lng ?? ll[1] });

  class Evented {
    on (type, fn) { ((this.handlers ||= {})[type] ||= []).push(fn); return this; }
    fire (type, event = {}) { for (const fn of this.handlers?.[type] || []) fn(event); return this; }
  }
  class Layer extends Evented {
    // A click on a layer goes on to the map after it, with the same event (as in Leaflet)
    // (whom it goes to is known before: also when the layer is taken away meanwhile)
    fire (type, event = {}) {
      const map = this.map;
      super.fire(type, event);
      if (type === 'click' && map) map.fire('click', event);
      return this;
    }
    addTo (map) { if (this.map === map) return this; this.map = map; map.layers.add(this); this.added?.(); return this; }
    remove () { this.removed?.(); this.map?.layers.delete(this); this.map = null; return this; }
    bindTooltip () { return this; }
  }
  // A path: an svg path with the classes of its style, in the map's svg
  class Path extends Layer {
    constructor (options = {}) { super(); this.options = options; }
    added () {
      this.el = document.createElementNS(SVG, 'path');
      if (this.options.className) this.el.setAttribute('class', this.options.className);
      this.el.setAttribute('d', 'M0 0L1 1');
      this.map.svg.append(this.el);
    }
    removed () { this.el?.remove(); }
    getElement () { return this.el; }
  }
  class CircleMarker extends Path { constructor (at, options = {}) { super(options); this.at = latlng(at); } }
  class GeoJSON extends Layer {
    constructor (data, options = {}) {
      super();
      const features = data.type === 'FeatureCollection' ? data.features : [data];
      this.children = features.map(f => {
        const path = new Path({ ...(typeof options.style === 'function' ? options.style(f) : options.style || {}) });
        path.feature = f;
        options.onEachFeature?.(f, path);
        return path;
      });
    }
    added () { for (const c of this.children) c.addTo(this.map); }
    removed () { for (const c of this.children) c.remove(); }
    eachLayer (fn) { this.children.forEach(fn); }
  }
  class LayerGroup extends Layer {
    constructor (list = []) { super(); this.list = list; }
    added () { for (const l of this.list) l.addTo(this.map); }
    removed () { for (const l of this.list) l.remove(); }
    eachLayer (fn) { this.list.forEach(fn); }
  }
  class Marker extends Layer { constructor (at, options = {}) { super(); this.at = latlng(at); this.options = options; } }
  class TileLayer extends Layer {}
  class Tooltip extends Layer {
    setLatLng () { return this; }
    setContent (content) { this.content = content; return this; }
    openOn (map) { return this.addTo(map); }
  }
  class DivIcon { constructor (options) { this.options = options; } }
  class Canvas { constructor (options) { this.options = options; } }

  class LeafletMap extends Evented {
    constructor (el) {
      super();
      this.el = el;
      this.layers = new Set();
      this.svg = document.createElementNS(SVG, 'svg');
      el.append(this.svg);
      this.zoom = 4;
      this.center = { lat: 62, lng: 16 };
      this.min = 0;
      this.zoomControl = { setPosition () {} };
    }
    createPane () { return document.createElement('div'); }
    setView (center, zoom) { this.center = latlng(center); this.zoom = zoom; this.fire('zoomend').fire('moveend'); return this; }
    fitBounds ([[s, w], [n, e]]) { return this.setView([(s + n) / 2, (w + e) / 2], Math.max(this.min, Math.min(17, Math.log2(360 / Math.max(e - w, 1e-6)) + 1))); }
    // Flying takes a while: the map is where it was until then (a click goes on in the meantime)
    flyToBounds (b, options) { setTimeout(() => this.fitBounds(b, options), 0); return this; }
    getZoom () { return this.zoom; }
    getCenter () { return this.center; }
    getMinZoom () { return this.min; }
    getMaxZoom () { return 19; }
    setMinZoom (z) { this.min = z; return this; }
    invalidateSize () { return this; }
    getContainer () { return this.el; }
    getSize () { return point(800, 600); }
    project (at, zoom = this.zoom) {
      const { lat, lng } = latlng(at), size = 256 * 2 ** zoom;
      return point((lng + 180) / 360 * size, (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2 * size);
    }
    unproject (p, zoom = this.zoom) {
      const size = 256 * 2 ** zoom;
      return { lat: (Math.atan(Math.exp((1 - 2 * p.y / size) * Math.PI)) - Math.PI / 4) * 360 / Math.PI, lng: p.x / size * 360 - 180 };
    }
    latLngToContainerPoint (at) { return this.project(at).subtract(this.project(this.center)).add(point(400, 300)); }
    containerPointToLatLng (p) { return this.unproject(this.project(this.center).add(p).subtract(point(400, 300))); }
    pointerEventToContainerPoint () { return point(400, 300); }
    panBy () { return this; }
    _move () {} _moveEnd () {} _moveStart () {} _stop () {}
  }

  return { LeafletMap, GeoJSON, LayerGroup, CircleMarker, Marker, DivIcon, Canvas, TileLayer, Tooltip };
})();
