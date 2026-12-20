// Builds src/data/maps/<id>.json from public map data:
//   outlines: Natural Earth (public domain), through the world-atlas package
//   lakes and mountain ranges: Natural Earth (public domain)
//   city positions: GeoNames (CC BY 4.0), through the all-the-cities package
// Run with `npm run maps`. The result is committed, so building the game needs no downloads.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { feature } from "topojson-client";
import pc from "polygon-clipping";
import { COUNTRIES } from "./countries.mjs";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const cache = path.join(here, ".cache");
const out = path.join(here, "..", "src", "data", "maps");
fs.mkdirSync(cache, { recursive: true });
fs.mkdirSync(out, { recursive: true });

const NE = "https://cdn.jsdelivr.net/gh/nvkelso/natural-earth-vector@v5.1.2/geojson/";
async function ne(name) {
  const file = path.join(cache, name + ".geojson");
  if (!fs.existsSync(file)) {
    const res = await fetch(NE + name + ".geojson");
    if (!res.ok) throw new Error("download failed: " + name);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

const SIZE = 1000; // the longer side of every map, in map units
const MARGIN = 0.07;
const rad = Math.PI / 180;

function projector(c) {
  const [w, s, e, n] = c.bbox;
  if (c.proj === "albers") {
    const p1 = 29.5 * rad, p2 = 45.5 * rad, lat0 = ((s + n) / 2) * rad, lon0 = ((w + e) / 2) * rad;
    const nn = (Math.sin(p1) + Math.sin(p2)) / 2;
    const C = Math.cos(p1) ** 2 + 2 * nn * Math.sin(p1);
    const rho0 = Math.sqrt(C - 2 * nn * Math.sin(lat0)) / nn;
    return ([lon, lat]) => {
      const rho = Math.sqrt(Math.max(0, C - 2 * nn * Math.sin(lat * rad))) / nn;
      const th = nn * (lon * rad - lon0);
      return [rho * Math.sin(th), -(rho0 - rho * Math.cos(th))];
    };
  }
  const k = Math.cos(((s + n) / 2) * rad);
  return ([lon, lat]) => [lon * rad * k, -lat * rad];
}

const polysOf = (g) => (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []);
const ringBox = (ring) => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of ring) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
  return [a, b, c, d];
};
const boxesMeet = (p, q) => p[0] <= q[2] && p[2] >= q[0] && p[1] <= q[3] && p[3] >= q[1];
const area = (ring) => { let s = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]); return Math.abs(s / 2); };

function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inPoly = (x, y, poly) => inRing(x, y, poly[0]) && !poly.slice(1).some((h) => inRing(x, y, h));

function simplify(ring, tol) {
  if (ring.length < 5) return ring;
  const keep = new Uint8Array(ring.length);
  keep[0] = keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = -1, far = tol * tol;
    const [ax, ay] = ring[a], [bx, by] = ring[b];
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy || 1e-12;
    for (let i = a + 1; i < b; i++) {
      const t = Math.max(0, Math.min(1, ((ring[i][0] - ax) * dx + (ring[i][1] - ay) * dy) / len));
      const px = ax + t * dx - ring[i][0], py = ay + t * dy - ring[i][1];
      const d = px * px + py * py;
      if (d > far) { far = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return ring.filter((_, i) => keep[i]);
}

const flat = (ring) => { const o = []; for (const [x, y] of ring) o.push(Math.round(x * 2) / 2, Math.round(y * 2) / 2); return o; };
const packPolys = (polys, tol, minArea) =>
  polys
    .map((poly) => poly.map((r) => simplify(r, tol)).filter((r, i) => r.length >= 4 && area(r) >= (i ? minArea * 2 : minArea)))
    .filter((poly) => poly.length && area(poly[0]) >= minArea)
    .map((poly) => poly.map(flat));

function circle(x, y, r, n = 20) {
  const ring = [];
  for (let i = 0; i <= n; i++) ring.push([x + Math.cos((i / n) * 2 * Math.PI) * r, y + Math.sin((i / n) * 2 * Math.PI) * r]);
  return [ring];
}

// Rounds the corners of a hand-drawn outline.
function smooth(ring, times = 2) {
  let pts = ring.slice();
  for (let t = 0; t < times; t++) {
    const o = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    pts = o;
  }
  return [...pts, pts[0]];
}

function blob(x, y, r, seed) {
  const rnd = rng(seed), n = 14, ring = [];
  const wob = Array.from({ length: n }, () => 0.72 + rnd() * 0.5);
  for (let i = 0; i < n; i++) ring.push([x + Math.cos((i / n) * 2 * Math.PI) * r * wob[i], y + Math.sin((i / n) * 2 * Math.PI) * r * wob[i]]);
  return [smooth(ring, 2)];
}

function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const KIND = { C: "capital", Y: "city", T: "town", V: "village", R: "resort", P: "peak", G: "cargo" };

async function main() {
  const lakes10 = await ne("ne_10m_lakes");
  const regions = await ne("ne_10m_geography_regions_polys");
  const cities = require("all-the-cities");
  const only = process.argv.slice(2);
  const report = [];

  for (const c of COUNTRIES) {
    if (only.length && !only.includes(c.id)) continue;
    const detail = c.detail ?? "50m";
    const topoC = require(`world-atlas/countries-${detail}.json`);
    const topoL = require(`world-atlas/land-${detail}.json`);
    const proj = projector(c);
    const [w, s, e, n] = c.bbox;
    const llBox = [w, s, e, n];
    const wide = [w - 12, s - 9, e + 12, n + 9];
    const projRing = (ring) => ring.map(proj);
    const projPoly = (poly) => poly.map(projRing);

    // The country itself: only the parts inside the box (no far-away territories).
    const feat = feature(topoC, topoC.objects.countries).features.find((f) => String(f.id) === c.iso);
    if (!feat) throw new Error("no outline for " + c.id);
    const bboxRing = [[w, s], [e, s], [e, n], [w, n], [w, s]];
    // `clip`: only the part of the country inside the box (southern Norway); otherwise the whole of every part that lies in it.
    const mine = c.clip
      ? pc.intersection(polysOf(feat.geometry), [bboxRing])
      : polysOf(feat.geometry).filter((poly) => {
        const b = ringBox(poly[0]);
        const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
        return cx >= w && cx <= e && cy >= s && cy <= n;
      });
    let country = mine.map(projPoly);

    // The view: the country plus a margin, scaled so the longer side is SIZE.
    let box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const poly of country) { const b = ringBox(poly[0]); box = [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])]; }
    const mw = (box[2] - box[0]) * MARGIN, mh = (box[3] - box[1]) * MARGIN, m = Math.max(mw, mh);
    box = [box[0] - m, box[1] - m, box[2] + m, box[3] + m];
    const k = SIZE / Math.max(box[2] - box[0], box[3] - box[1]);
    const W = Math.round((box[2] - box[0]) * k), H = Math.round((box[3] - box[1]) * k);
    const toMap = ([x, y]) => [(x - box[0]) * k, (y - box[1]) * k];
    const mapPoly = (poly) => poly.map((r) => r.map(toMap));
    const P = (ll) => toMap(proj(ll));
    const view = [[[0, 0], [W, 0], [W, H], [0, H], [0, 0]]];
    const clip = (polys) => (polys.length ? pc.intersection(polys, [view]) : []);

    country = clip(country.map(mapPoly));

    // All land near the view (the neighbours), for the background and to know where the sea is.
    const landGeo = feature(topoL, topoL.objects.land);
    const landLL = [];
    for (const f of landGeo.features ?? [landGeo]) for (const poly of polysOf(f.geometry)) if (boxesMeet(ringBox(poly[0]), wide)) landLL.push(poly);
    // Big continents reach far outside the view: cut them to a wide box first, so the projection stays sane.
    const wideRect = [[[wide[0], wide[1]], [wide[2], wide[1]], [wide[2], wide[3]], [wide[0], wide[3]], [wide[0], wide[1]]]];
    const landCut = landLL.length ? pc.intersection(landLL, [wideRect]) : [];
    const dense = (ring) => { // add points on long edges, so straight cuts bend with the projection
      const o = [];
      for (let i = 0; i < ring.length - 1; i++) {
        const [ax, ay] = ring[i], [bx, by] = ring[i + 1];
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / 1));
        for (let t = 0; t < steps; t++) o.push([ax + ((bx - ax) * t) / steps, ay + ((by - ay) * t) / steps]);
      }
      o.push(ring[ring.length - 1]);
      return o;
    };
    let land = clip(landCut.map((poly) => mapPoly(projPoly(poly.map(dense)))));
    if (country.length) land = pc.union(land, country);

    // Lakes.
    const lakeLL = [];
    for (const f of lakes10.features) for (const poly of polysOf(f.geometry)) if (boxesMeet(ringBox(poly[0]), llBox)) lakeLL.push(poly);
    for (const ring of c.lakes ?? []) lakeLL.push([smooth(ring)]);
    let lakes = clip(lakeLL.map((poly) => mapPoly(projPoly(poly)))).filter((poly) => area(poly[0]) >= 18);
    if (lakes.length > 1) lakes = pc.union(lakes);
    // Fjords: a chain of circles along each one, cut to the land (the sea is water already).
    if (c.fjords?.length) {
      let fj = [];
      for (const [line, r] of c.fjords) {
        const pts = line.map(P);
        for (let i = 0; i + 1 < pts.length; i++) {
          const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
          const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (r * 0.6)));
          for (let t = 0; t <= steps; t++) {
            const one = [circle(ax + ((bx - ax) * t) / steps, ay + ((by - ay) * t) / steps, r, 14)];
            fj = fj.length ? pc.union(fj, one) : one;
          }
        }
      }
      fj = pc.intersection(fj, land);
      lakes = lakes.length ? pc.union(lakes, fj) : fj;
    }

    // Mountains: named ranges from Natural Earth plus the hand-drawn ones, cut to the land.
    const mtLL = [];
    for (const f of regions.features) {
      if (!c.ranges.includes(f.properties.NAME)) continue;
      for (const poly of polysOf(f.geometry)) if (boxesMeet(ringBox(poly[0]), llBox)) mtLL.push([poly[0]]);
    }
    for (const ring of c.mountains) mtLL.push([smooth(ring)]);
    let mountains = [];
    for (const poly of mtLL) {
      const one = clip([mapPoly(projPoly(poly.map(dense)))]);
      mountains = mountains.length ? pc.union(mountains, one) : one;
    }
    if (mountains.length) mountains = pc.intersection(mountains, land);
    if (mountains.length && lakes.length) mountains = pc.difference(mountains, lakes);

    // Volcanoes: steep like mountains, but no tunnel goes through them.
    let volcanoes = [];
    const vents = [];
    for (const [lon, lat, rkm] of c.volcanoes ?? []) {
      const [x, y] = P([lon, lat]);
      // Drawn a little larger than life, so they matter on a map of the whole island.
      const one = blob(x, y, (rkm * 1.4 * k) / 6371, Math.round(x * 13 + y));
      volcanoes = volcanoes.length ? pc.union(volcanoes, one) : one;
      vents.push(Math.round(x), Math.round(y));
    }
    if (volcanoes.length) volcanoes = pc.intersection(volcanoes, land);
    if (volcanoes.length && lakes.length) volcanoes = pc.difference(volcanoes, lakes);

    // Places.
    const stations = [];
    for (const [name, kind, flags, lon, lat, lookup] of c.places) {
      let ll = lon != null ? [lon, lat] : null, pop = 0;
      const q = fold(lookup ?? name);
      const hits = cities.filter((x) => x.country === c.cc && (fold(x.name) === q || fold(x.altName || "").split(",").includes(q)));
      hits.sort((a, b) => b.population - a.population);
      if (hits[0]) { pop = hits[0].population; if (!ll) ll = hits[0].loc.coordinates; }
      if (!ll) { report.push(`${c.id}: no position for ${name}`); continue; }
      const [x, y] = P(ll);
      if (x < 8 || y < 8 || x > W - 8 || y > H - 8) report.push(`${c.id}: ${name} is outside the view`);
      stations.push({ name, kind: KIND[kind], hub: flags === "*", x: Math.round(x * 2) / 2, y: Math.round(y * 2) / 2, pop });
    }
    // Places that are too close to tell apart are moved apart a little.
    const MIN = 36;
    for (let pass = 0; pass < 6; pass++)
      for (let i = 0; i < stations.length; i++)
        for (let j = i + 1; j < stations.length; j++) {
          const a = stations[i], b = stations[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d >= MIN) continue;
          if (d < 22 && pass === 0) report.push(`${c.id}: ${a.name} and ${b.name} are very close (${d.toFixed(0)})`);
          const push = (MIN - d) / 2 + 0.3, ux = (b.x - a.x) / (d || 1), uy = (b.y - a.y) / (d || 1);
          a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
        }
    for (const st of stations) { st.x = Math.round(st.x * 2) / 2; st.y = Math.round(st.y * 2) / 2; }
    // Flat ground around towns that sit in a range, and a bit of range around peaks that sit outside one.
    const inMt = (st) => mountains.some((poly) => inPoly(st.x, st.y, poly)) || volcanoes.some((poly) => inPoly(st.x, st.y, poly));
    for (const st of stations) {
      if (st.kind !== "peak" && mountains.length && (inMt(st) || (c.carve ?? []).includes(st.name))) mountains = pc.difference(mountains, [blob(st.x, st.y, 31, st.x * 7 + st.y)]);
    }
    stations.forEach((st, i) => {
      if (st.kind !== "peak" || inMt(st)) return;
      const b = blob(st.x, st.y, 30, i * 31 + 7);
      mountains = mountains.length ? pc.union(mountains, [b]) : [b];
    });
    if (mountains.length) mountains = pc.intersection(mountains, land);
    if (mountains.length && lakes.length) mountains = pc.difference(mountains, lakes);
    for (const st of stations) {
      if (st.kind === "peak" || !mountains.length) continue;
      const near = stations.filter((o) => o.kind === "peak" && Math.hypot(o.x - st.x, o.y - st.y) < 62);
      if (near.length) mountains = pc.difference(mountains, [blob(st.x, st.y, 25, st.x * 3 + st.y)]);
    }

    // The ground grid: 0 land, 1 water, 2 mountain.
    const CELL = 4, cols = Math.ceil(W / CELL), rows = Math.ceil(H / CELL);
    const withBox = (polys) => polys.map((poly) => ({ poly, b: ringBox(poly[0]) }));
    const landB = withBox(land), lakeB = withBox(lakes), mtB = withBox(mountains), vB = withBox(volcanoes);
    const hit = (list, x, y) => list.some(({ poly, b }) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && inPoly(x, y, poly));
    let grid = "";
    let run = -1, count = 0;
    const flush = () => { if (count) grid += run + count.toString(36) + "."; };
    for (let r = 0; r < rows; r++)
      for (let q = 0; q < cols; q++) {
        const x = (q + 0.5) * CELL, y = (r + 0.5) * CELL;
        let v = !hit(landB, x, y) || hit(lakeB, x, y) ? 1 : hit(vB, x, y) ? 3 : hit(mtB, x, y) ? 2 : 0;
        if (v === 1 && stations.some((st) => Math.abs(st.x - x) < 11 && Math.abs(st.y - y) < 11 && Math.hypot(st.x - x, st.y - y) < 11)) v = 0;
        if (v === run) count++;
        else { flush(); run = v; count = 1; }
      }
    flush();
    const ground = (x, y) => (!hit(landB, x, y) || hit(lakeB, x, y) ? 1 : hit(vB, x, y) ? 3 : hit(mtB, x, y) ? 2 : 0);
    for (const st of stations) {
      const g = ground(st.x, st.y);
      if (g >= 2 && st.kind !== "peak") report.push(`${c.id}: ${st.name} (${st.kind}) is in the mountains`);
      if (g < 2 && st.kind === "peak") report.push(`${c.id}: peak ${st.name} is not in the mountains`);
    }

    // Little peak marks to draw on the ranges.
    const peaks = [];
    const rnd = rng(c.iso * 7 + 1);
    for (let i = 0; i < 6000 && peaks.length < 260; i++) {
      const x = rnd() * W, y = rnd() * H;
      if (!hit(mtB, x, y) || hit(vB, x, y)) continue;
      if (peaks.some((p, j) => j % 2 === 0 && Math.hypot(p - x, peaks[j + 1] - y) < 15)) continue;
      if (stations.some((st) => Math.hypot(st.x - x, st.y - y) < 14)) continue;
      peaks.push(Math.round(x), Math.round(y));
    }

    const data = {
      id: c.id, w: W, h: H, km: Math.round((6371 / k) * 100) / 100, start: c.start,
      country: packPolys(country, 0.9, 6),
      land: packPolys(land, 1.1, 10),
      lakes: packPolys(lakes, 0.7, 14),
      mountains: packPolys(mountains, 2.2, 60),
      peaks,
      ...(volcanoes.length ? { volcanoes: packPolys(volcanoes, 1.2, 20), vents } : {}),
      grid: { cell: CELL, cols, rows, data: grid },
      stations,
    };
    for (const name of c.start) if (!stations.some((x) => x.name === name)) report.push(`${c.id}: start place ${name} missing`);
    const file = path.join(out, c.id + ".json");
    fs.writeFileSync(file, JSON.stringify(data));
    const pts = (a) => a.reduce((s1, poly) => s1 + poly.reduce((s2, r) => s2 + r.length / 2, 0), 0);
    console.log(`${c.id}: ${W}x${H}, ${stations.length} places, ${(fs.statSync(file).size / 1024).toFixed(0)} kB, points land ${pts(data.land)} country ${pts(data.country)} lakes ${pts(data.lakes)} mountains ${pts(data.mountains)}, 1 unit = ${(6371 / k).toFixed(2)} km`);
  }
  if (report.length) console.log("\nTo check:\n" + report.join("\n"));
}

main();
