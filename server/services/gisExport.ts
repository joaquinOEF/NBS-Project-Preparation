// ============================================================================
// THE REDE'S TERRITORIES AS GIS FILES — territorios_SIG/ in the publication ZIP
// ============================================================================
// Robson (Rede SCbN, 4 Dec 2026), for a BNDES public call: "the shapefiles of
// the Rede's territories". Decided on the refine page
// rede-territorios-shapefiles-2026-12-04: shapefile + one KML, SIRGAS 2000
// lat/long (EPSG:4674), one numbered folder per layer, the official risk
// layers for the whole city.
//
// ⚠️ No organisation has DRAWN its project area: every site on the platform is a
// point. The "territory" is the 1 km circle around the pin, the same circle the
// 1 km table measures. The LEIA-ME says so; a call that wants the drawn area
// needs it from the organisations.
//
// Written by hand (no GDAL on the server): the shapefile and GeoTIFF writers
// below cover exactly what these layers need — points, polygons with holes,
// text/number fields in UTF-8, one float band.
// ============================================================================

import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import * as turf from '@turf/turf';
import { PNG } from 'pngjs';

type Ring = number[][];
type Geom = { type: 'Point'; coordinates: number[] } | { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };
export type Field = { name: string; type: 'C' | 'N'; size: number; decimals?: number };
export type GisFeature = { geometry: Geom; props: Record<string, string | number | null | undefined> };

const PRJ_4674 = 'GEOGCS["SIRGAS 2000",DATUM["Sistema_de_Referencia_Geocentrico_para_las_AmericaS_2000",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["Degree",0.0174532925199433]]';

// ── shapefile ──────────────────────────────────────────────────────────────
const signedArea = (r: Ring) => { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return a / 2; };
const closed = (r: Ring) => (r.length && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1]) ? [...r, r[0]] : r);
/** Shapefile rings: outer clockwise, holes counter-clockwise (the reverse of GeoJSON). */
function shpRings(g: Geom): Ring[] {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  const out: Ring[] = [];
  for (const p of polys) p.forEach((ring, i) => {
    const r = closed(ring);
    const cw = signedArea(r) < 0;
    out.push(i === 0 ? (cw ? r : [...r].reverse()) : (cw ? [...r].reverse() : r));
  });
  return out;
}

/** Cut to `bytes` of UTF-8 without splitting a character. */
function fitUtf8(s: string, bytes: number): Buffer {
  let b = Buffer.from(s.trim(), 'utf8');
  if (b.length <= bytes) return b;
  let cut = bytes - 3;
  while (cut > 0 && (b[cut] & 0xc0) === 0x80) cut--;
  return Buffer.concat([b.subarray(0, cut), Buffer.from('…', 'utf8')]);
}

function dbf(fields: Field[], rows: GisFeature['props'][]): Buffer {
  const recLen = 1 + fields.reduce((n, f) => n + f.size, 0);
  const headLen = 32 + 32 * fields.length + 1;
  const buf = Buffer.alloc(headLen + recLen * rows.length + 1, 0x20);
  buf.fill(0, 0, headLen);
  const d = new Date();
  buf.writeUInt8(0x03, 0);
  buf.writeUInt8(d.getUTCFullYear() - 1900, 1); buf.writeUInt8(d.getUTCMonth() + 1, 2); buf.writeUInt8(d.getUTCDate(), 3);
  buf.writeUInt32LE(rows.length, 4); buf.writeUInt16LE(headLen, 8); buf.writeUInt16LE(recLen, 10);
  fields.forEach((f, i) => {
    const o = 32 + 32 * i;
    buf.write(f.name.slice(0, 10), o, 'ascii');
    buf.write(f.type, o + 11, 'ascii');
    buf.writeUInt8(f.size, o + 16); buf.writeUInt8(f.decimals ?? 0, o + 17);
  });
  buf.writeUInt8(0x0d, headLen - 1);
  rows.forEach((r, ri) => {
    let o = headLen + ri * recLen;
    buf.write(' ', o++, 'ascii');
    for (const f of fields) {
      const v = r[f.name];
      if (f.type === 'N') {
        const s = v == null || v === '' || !Number.isFinite(Number(v)) ? '' : Number(v).toFixed(f.decimals ?? 0);
        buf.write(s.padStart(f.size).slice(-f.size), o, 'ascii');
      } else {
        fitUtf8(v == null ? '' : String(v), f.size).copy(buf, o);
      }
      o += f.size;
    }
  });
  buf.writeUInt8(0x1a, buf.length - 1);
  return buf;
}

/** The five files of one shapefile layer, keyed by extension. */
export function shapefile(kind: 'point' | 'polygon', fields: Field[], feats: GisFeature[]): Record<string, Buffer | string> {
  const type = kind === 'point' ? 1 : 5;
  const contents: Buffer[] = [];
  const bbox = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (x: number, y: number) => { bbox[0] = Math.min(bbox[0], x); bbox[1] = Math.min(bbox[1], y); bbox[2] = Math.max(bbox[2], x); bbox[3] = Math.max(bbox[3], y); };
  for (const f of feats) {
    if (kind === 'point') {
      const [x, y] = (f.geometry as any).coordinates;
      const b = Buffer.alloc(20); b.writeInt32LE(1, 0); b.writeDoubleLE(x, 4); b.writeDoubleLE(y, 12);
      grow(x, y); contents.push(b);
    } else {
      const rings = shpRings(f.geometry);
      const pts = rings.flat();
      const rb = [Infinity, Infinity, -Infinity, -Infinity];
      for (const [x, y] of pts) { rb[0] = Math.min(rb[0], x); rb[1] = Math.min(rb[1], y); rb[2] = Math.max(rb[2], x); rb[3] = Math.max(rb[3], y); grow(x, y); }
      const b = Buffer.alloc(44 + 4 * rings.length + 16 * pts.length);
      b.writeInt32LE(5, 0); rb.forEach((v, i) => b.writeDoubleLE(v, 4 + 8 * i));
      b.writeInt32LE(rings.length, 36); b.writeInt32LE(pts.length, 40);
      let start = 0;
      rings.forEach((r, i) => { b.writeInt32LE(start, 44 + 4 * i); start += r.length; });
      let o = 44 + 4 * rings.length;
      for (const [x, y] of pts) { b.writeDoubleLE(x, o); b.writeDoubleLE(y, o + 8); o += 16; }
      contents.push(b);
    }
  }
  const header = (lengthBytes: number) => {
    const h = Buffer.alloc(100);
    h.writeInt32BE(9994, 0); h.writeInt32BE(lengthBytes / 2, 24); h.writeInt32LE(1000, 28); h.writeInt32LE(type, 32);
    (feats.length ? bbox : [0, 0, 0, 0]).forEach((v, i) => h.writeDoubleLE(v, 36 + 8 * i));
    return h;
  };
  const shpLen = 100 + contents.reduce((n, c) => n + 8 + c.length, 0);
  const shp = Buffer.alloc(shpLen), shx = Buffer.alloc(100 + 8 * contents.length);
  header(shpLen).copy(shp, 0); header(shx.length).copy(shx, 0);
  let o = 100;
  contents.forEach((c, i) => {
    shx.writeInt32BE(o / 2, 100 + 8 * i); shx.writeInt32BE(c.length / 2, 104 + 8 * i);
    shp.writeInt32BE(i + 1, o); shp.writeInt32BE(c.length / 2, o + 4); c.copy(shp, o + 8);
    o += 8 + c.length;
  });
  return { shp, shx, dbf: dbf(fields, feats.map(f => f.props)), prj: PRJ_4674, cpg: 'UTF-8' };
}

// ── GeoTIFF (one float32 band, SIRGAS 2000 lat/long) ───────────────────────
export function geoTiff4674(values: Float32Array, width: number, height: number, west: number, north: number, dx: number, dy: number, nodata: number): Buffer {
  type Tag = [number, number, number, number[] | Buffer]; // tag, type, count, values (or bytes)
  const geoKeys = [1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4674];
  const nd = Buffer.from(`${nodata}\0`, 'ascii');
  const data = Buffer.from(values.buffer, values.byteOffset, values.byteLength);
  const tags: Tag[] = [
    [256, 4, 1, [width]], [257, 4, 1, [height]], [258, 3, 1, [32]], [259, 3, 1, [1]], [262, 3, 1, [1]],
    [273, 4, 1, [0]], [277, 3, 1, [1]], [278, 4, 1, [height]], [279, 4, 1, [data.length]], [284, 3, 1, [1]], [339, 3, 1, [3]],
    [33550, 12, 3, [dx, dy, 0]], [33922, 12, 6, [0, 0, 0, west, north, 0]], [34735, 3, geoKeys.length, geoKeys], [42113, 2, nd.length, nd],
  ];
  const size = (t: number) => (t === 3 ? 2 : t === 12 ? 8 : t === 2 ? 1 : 4);
  const ifdLen = 2 + 12 * tags.length + 4;
  let extra = 8 + ifdLen;
  const extras: Array<{ off: number; bytes: Buffer }> = [];
  const enc = (t: Tag) => {
    const [, type, count, vals] = t;
    if (Buffer.isBuffer(vals)) return vals;
    const b = Buffer.alloc(size(type) * count);
    (vals as number[]).forEach((v, i) => (type === 3 ? b.writeUInt16LE(v, 2 * i) : type === 12 ? b.writeDoubleLE(v, 8 * i) : b.writeUInt32LE(v, 4 * i)));
    return b;
  };
  const encoded = tags.map(enc);
  const offsets = encoded.map(b => { if (b.length <= 4) return -1; const off = extra; extras.push({ off, bytes: b }); extra += b.length + (b.length % 2); return off; });
  const dataOff = extra;
  encoded[tags.findIndex(t => t[0] === 273)].writeUInt32LE(dataOff, 0);
  const out = Buffer.alloc(dataOff + data.length);
  out.write('II', 0, 'ascii'); out.writeUInt16LE(42, 2); out.writeUInt32LE(8, 4);
  out.writeUInt16LE(tags.length, 8);
  tags.forEach((t, i) => {
    const o = 10 + 12 * i;
    out.writeUInt16LE(t[0], o); out.writeUInt16LE(t[1], o + 2); out.writeUInt32LE(t[2], o + 4);
    if (offsets[i] < 0) encoded[i].copy(out, o + 8); else out.writeUInt32LE(offsets[i], o + 8);
  });
  out.writeUInt32LE(0, 10 + 12 * tags.length);
  for (const e of extras) e.bytes.copy(out, e.off);
  data.copy(out, dataOff);
  return out;
}

// ── KML ────────────────────────────────────────────────────────────────────
const x = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const kc = (r: Ring) => r.map(([a, b]) => `${a.toFixed(6)},${b.toFixed(6)},0`).join(' ');
function kmlGeom(g: Geom): string {
  if (g.type === 'Point') return `<Point><coordinates>${g.coordinates[0].toFixed(6)},${g.coordinates[1].toFixed(6)},0</coordinates></Point>`;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  const p = polys.map(rings => `<Polygon><outerBoundaryIs><LinearRing><coordinates>${kc(closed(rings[0]))}</coordinates></LinearRing></outerBoundaryIs>${rings.slice(1).map(h => `<innerBoundaryIs><LinearRing><coordinates>${kc(closed(h))}</coordinates></LinearRing></innerBoundaryIs>`).join('')}</Polygon>`);
  return p.length === 1 ? p[0] : `<MultiGeometry>${p.join('')}</MultiGeometry>`;
}
export function kml(title: string, folders: Array<{ name: string; style: string; items: Array<{ name: string; desc: string; geometry: Geom }> }>): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${x(title)}</name>
<Style id="loc"><IconStyle><color>ff2f8a0f</color><Icon><href>http://maps.google.com/mapfiles/kml/paddle/grn-circle.png</href></Icon></IconStyle></Style>
<Style id="circ"><LineStyle><color>ff6e760f</color><width>2</width></LineStyle><PolyStyle><color>2a6e760f</color></PolyStyle></Style>
<Style id="bai"><LineStyle><color>ff555555</color><width>1.5</width></LineStyle><PolyStyle><color>14555555</color></PolyStyle></Style>
${folders.map(f => `<Folder><name>${x(f.name)}</name>${f.items.map(i => `<Placemark><name>${x(i.name)}</name><description>${x(i.desc)}</description><styleUrl>#${f.style}</styleUrl>${kmlGeom(i.geometry)}</Placemark>`).join('')}</Folder>`).join('\n')}
</Document></kml>`;
}

// ── the layers ─────────────────────────────────────────────────────────────
function publicDir(): string | null {
  for (const d of [path.join(process.cwd(), 'client', 'public'), path.join(process.cwd(), 'dist', 'public')]) if (existsSync(path.join(d, 'sample-data'))) return d;
  return null;
}
const readJson = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
const OFFICIAL = () => path.join(process.cwd(), 'knowledge', 'official-risk', 'porto-alegre');

let cityCache: { bairros: Array<{ name: string; f: any }>; limit: any } | null = null;
function city() {
  if (cityCache) return cityCache;
  const pub = publicDir();
  if (!pub) return null;
  const bz = readJson(path.join(pub, 'sample-data', 'porto-alegre-neighborhood-zones.json')).geoJson.features;
  const bd = readJson(path.join(pub, 'sample-data', 'porto-alegre-boundary.json')).boundaryGeoJson;
  cityCache = { bairros: bz.map((f: any) => ({ name: f.properties.neighbourhoodName, f })), limit: bd.type === 'Feature' ? bd : turf.feature(bd) };
  return cityCache;
}

/** The official neighbourhood a point falls in, or '' outside the city. */
export const bairroAt = (lat: number, lng: number): string => city()?.bairros.find((b: any) => turf.booleanPointInPolygon([lng, lat], b.f))?.name ?? '';

let riskCache: Record<string, Buffer | string> | null = null;
/** Whole-city official layers — the same at every click, so built once. */
function riskFiles(): Record<string, Buffer | string> {
  if (riskCache) return riskCache;
  const files: Record<string, Buffer | string> = {};
  const put = (base: string, layer: Record<string, Buffer | string>) => { for (const [ext, b] of Object.entries(layer)) files[`${base}.${ext}`] = b; };
  const SGB = 'SGB/CPRM, carta de suscetibilidade, Porto Alegre, 2015, 1:70.000';
  for (const [slug, base] of [['inundacao', '4_riscos/inundacao_SGB/suscetibilidade_inundacao_SGB'], ['movimento-de-massa', '4_riscos/deslizamento_SGB/suscetibilidade_deslizamento_SGB']] as const) {
    const f = path.join(OFFICIAL(), `sgb-suscetibilidade-${slug}.json`);
    if (!existsSync(f)) continue;
    const gj = readJson(f);
    put(base, shapefile('polygon', [{ name: 'classe', type: 'C', size: 20 }, { name: 'processo', type: 'C', size: 60 }, { name: 'nivel', type: 'N', size: 2 }, { name: 'fonte', type: 'C', size: 80 }],
      gj.features.map((ft: any) => ({ geometry: ft.geometry, props: { classe: ft.properties.classe, processo: ft.properties.processo, nivel: ft.properties.nivel, fonte: SGB } }))));
  }
  const sf = path.join(OFFICIAL(), 'sgb-setorizacao.json');
  if (existsSync(sf)) {
    const day = (ms: unknown) => (Number.isFinite(Number(ms)) ? new Date(Number(ms)).toISOString().slice(0, 10) : '');
    put('4_riscos/setores_de_risco_SGB/setores_de_risco_SGB', shapefile('polygon', [
      { name: 'setor', type: 'C', size: 40 }, { name: 'local', type: 'C', size: 160 }, { name: 'tipologia', type: 'C', size: 40 }, { name: 'grau_risco', type: 'C', size: 20 },
      { name: 'domicilios', type: 'N', size: 6 }, { name: 'pessoas', type: 'N', size: 7 }, { name: 'data', type: 'C', size: 10 }, { name: 'sug_interv', type: 'C', size: 254 }, { name: 'fonte', type: 'C', size: 60 },
    ], readJson(sf).features.filter((ft: any) => /Polygon/.test(ft?.geometry?.type)).map((ft: any) => { const p = ft.properties; return { geometry: ft.geometry, props: {
      setor: p.num_setor, local: p.local, tipologia: p.tipolo_g1, grau_risco: p.grau_risco, domicilios: p.num_domi, pessoas: p.num_pess, data: day(p.data_setor),
      sug_interv: String(p.sug_interv ?? '').replace(/\s+/g, ' '), fonte: 'SGB/CPRM, setorização de risco geológico' } }; })));
  }
  const cf = path.join(process.cwd(), 'knowledge', 'porto-alegre', 'city', 'layers', 'cotas-inundacao.geojson.gz');
  const c = city();
  if (existsSync(cf) && c) {
    const top = JSON.parse(gunzipSync(readFileSync(cf)).toString('utf8')).features.find((ft: any) => Number(ft.properties?.contourmax) === 535);
    // Land only: the 5.35 m contour also covers the Guaíba itself.
    const land = top ? turf.intersect(turf.featureCollection([top, c.limit])) : null;
    if (land) put('4_riscos/cheia_maio_2024/area_abaixo_cota_5_35m', shapefile('polygon', [{ name: 'cota_m', type: 'N', size: 5, decimals: 2 }, { name: 'descricao', type: 'C', size: 160 }, { name: 'fonte', type: 'C', size: 80 }],
      [{ geometry: land.geometry as Geom, props: { cota_m: 5.35, descricao: 'Terreno do município abaixo de 5,35 m, o nível que o Guaíba atingiu em maio de 2024 (inclui áreas atrás de diques)', fonte: 'SMAMUS, Prefeitura de Porto Alegre, cotas de inundação do Guaíba' } }]));
  }
  const heat = heatTiff();
  if (heat) files['4_riscos/ondas_de_calor_PLAC/ameaca_ondas_de_calor_2050_PLAC.tif'] = heat;
  riskCache = files;
  return files;
}

/** PLAC/ARVC heat ameaça 2050: the `.value.png` (EPSG:3857, RGB = index, value = index / 254) resampled to a lat/long grid. */
function heatTiff(): Buffer | null {
  const pub = publicDir();
  if (!pub) return null;
  const dir = path.join(pub, 'arvc-official');
  const id = 'arvc_off_threat_heat_2050';
  if (!existsSync(path.join(dir, `${id}.value.png`))) return null;
  const meta = readJson(path.join(dir, 'manifest.json')).layers[id];
  const [[south, west], [north, east]] = meta.bounds as [[number, number], [number, number]];
  const png = PNG.sync.read(readFileSync(path.join(dir, `${id}.value.png`)));
  const { width: W, height: H, data } = png;
  const merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const yN = merc(north), yS = merc(south);
  const dx = (east - west) / W, dy = (north - south) / H;
  const NODATA = -9999;
  const out = new Float32Array(W * H);
  for (let i = 0; i < H; i++) {
    const lat = north - (i + 0.5) * dy;
    const sr = Math.min(H - 1, Math.max(0, Math.floor(((yN - merc(lat)) / (yN - yS)) * H)));
    for (let j = 0; j < W; j++) {
      const k = (sr * W + j) * 4;
      const code = data[k] + data[k + 1] * 256 + data[k + 2] * 65536;
      out[i * W + j] = code === 0xffffff ? NODATA : code / 254;
    }
  }
  return geoTiff4674(out, W, H, west, north, dx, dy, NODATA);
}

export interface TerritoryPin { n: number | undefined; org: string; bairro: string; place: string; lat: number | null; lng: number | null }

/** Everything under territorios_SIG/, keyed by path inside that folder. */
export function territoryGisFiles(pins: TerritoryPin[], stamp: string): Record<string, Buffer | string> {
  const files: Record<string, Buffer | string> = {};
  const put = (base: string, layer: Record<string, Buffer | string>) => { for (const [ext, b] of Object.entries(layer)) files[`shapefile/${base}.${ext}`] = b; };
  const placed = pins.filter(p => p.lat != null && p.lng != null).sort((a, b) => (a.n ?? 99) - (b.n ?? 99));
  const c = city();
  const bairroAt = (lng: number, lat: number) => c?.bairros.find(b => turf.booleanPointInPolygon([lng, lat], b.f))?.name ?? '';
  const points = placed.map(p => ({ p, pt: turf.point([p.lng!, p.lat!]), circle: turf.circle([p.lng!, p.lat!], 1, { units: 'kilometers', steps: 96 }) }));

  put('1_locais_dos_projetos/locais_dos_projetos', shapefile('point',
    [{ name: 'numero', type: 'N', size: 3 }, { name: 'org', type: 'C', size: 120 }, { name: 'local', type: 'C', size: 160 }, { name: 'bairro', type: 'C', size: 60 }, { name: 'bairro_map', type: 'C', size: 60 }, { name: 'lat', type: 'N', size: 12, decimals: 6 }, { name: 'lon', type: 'N', size: 12, decimals: 6 }],
    points.map(({ p, pt }) => ({ geometry: pt.geometry as Geom, props: { numero: p.n, org: p.org, local: p.place, bairro: p.bairro, bairro_map: bairroAt(p.lng!, p.lat!), lat: p.lat, lon: p.lng } }))));
  put('2_territorios_1km/territorios_1km', shapefile('polygon',
    [{ name: 'numero', type: 'N', size: 3 }, { name: 'org', type: 'C', size: 120 }, { name: 'raio_m', type: 'N', size: 6 }, { name: 'area_m2', type: 'N', size: 10 }, { name: 'centro', type: 'C', size: 60 }],
    points.map(({ p, circle }) => ({ geometry: circle.geometry as Geom, props: { numero: p.n, org: p.org, raio_m: 1000, area_m2: Math.round(turf.area(circle)), centro: 'local do projeto na plataforma' } }))));

  const inBairro = new Map<string, string[]>();
  for (const { p } of points) { const b = bairroAt(p.lng!, p.lat!); if (b) inBairro.set(b, [...(inBairro.get(b) ?? []), p.org]); }
  const bfeats = (c?.bairros ?? []).filter(b => inBairro.has(b.name));
  put('3_bairros/bairros_com_organizacoes', shapefile('polygon',
    [{ name: 'bairro', type: 'C', size: 60 }, { name: 'orgs', type: 'C', size: 254 }, { name: 'n_orgs', type: 'N', size: 3 }, { name: 'area_m2', type: 'N', size: 12 }],
    bfeats.map(b => ({ geometry: b.f.geometry, props: { bairro: b.name, orgs: inBairro.get(b.name)!.join('; '), n_orgs: inBairro.get(b.name)!.length, area_m2: Math.round(turf.area(b.f)) } }))));
  if (c) put('3_bairros/limite_municipal', shapefile('polygon', [{ name: 'nome', type: 'C', size: 40 }], [{ geometry: c.limit.geometry, props: { nome: 'Porto Alegre' } }]));
  for (const [k, v] of Object.entries(riskFiles())) files[`shapefile/${k}`] = v;

  files['rede_scbn_territorios.kml'] = kml(`Rede SCbN POA — territórios (${stamp})`, [
    { name: '1 · Locais dos projetos', style: 'loc', items: points.map(({ p, pt }) => ({ name: `${p.n ?? ''} · ${p.org}`, desc: p.place, geometry: pt.geometry as Geom })) },
    { name: '2 · Territórios de 1 km', style: 'circ', items: points.map(({ p, circle }) => ({ name: p.org, desc: 'A até 1 km do local do projeto', geometry: circle.geometry as Geom })) },
    { name: '3 · Bairros com organizações', style: 'bai', items: bfeats.map(b => ({ name: b.name, desc: `Organizações: ${inBairro.get(b.name)!.join('; ')}`, geometry: b.f.geometry })) },
  ]);

  const missing = pins.filter(p => p.lat == null).map(p => p.org);
  files['LEIA-ME_SIG.txt'] = `TERRITÓRIOS DA REDE — ARQUIVOS PARA SIG · gerado pela plataforma em ${stamp}

Sistema de coordenadas: SIRGAS 2000, latitude/longitude (EPSG:4674), o padrão do IBGE.
Formato: shapefile (QGIS, ArcGIS etc.; acentos em UTF-8, arquivo .cpg) e, para quem não usa SIG,
rede_scbn_territorios.kml (Google Earth ou Google My Maps) com as camadas 1 a 3.

IMPORTANTE: nenhuma organização desenhou a área do projeto na plataforma. O que existe é um PONTO
por organização: o local do projeto. O "território" é o círculo de 1 km em volta desse ponto, o
mesmo de dados_por_organizacao_1km.csv. Se uma chamada pedir a área de intervenção desenhada, ela
precisa vir das organizações.${missing.length ? `\nSem local marcado (fora das camadas 1 a 3): ${missing.join(', ')}.` : ''}

shapefile/
  1_locais_dos_projetos/locais_dos_projetos (pontos) — onde cada organização disse que o projeto
     acontece. Campos: numero (como nos mapas), org, local, bairro (o da plataforma), bairro_map
     (o bairro do IBGE onde o ponto cai), lat, lon.
  2_territorios_1km/territorios_1km (polígonos) — o círculo de 1 km em volta de cada local.
  3_bairros/bairros_com_organizacoes — os bairros (IBGE) onde fica algum local; campo orgs.
     3_bairros/limite_municipal — o limite de Porto Alegre.
  4_riscos/ (cidade inteira, dados oficiais, a fonte vai em cada registro)
     inundacao_SGB — suscetibilidade a inundação (arroios e Guaíba): baixa, média, alta. SGB/CPRM, 2015, 1:70.000.
     deslizamento_SGB — suscetibilidade a movimentos de massa: média e alta (fora delas, baixa). Mesma carta.
     setores_de_risco_SGB — setores de risco vistoriados em campo pelo SGB (2022): tipo, grau, domicílios,
        pessoas, intervenções sugeridas (cortadas em 254 caracteres). Fora de um setor não quer dizer seguro.
     cheia_maio_2024/area_abaixo_cota_5_35m — terreno abaixo de 5,35 m, o nível do Guaíba em maio de 2024
        (SMAMUS). Inclui áreas atrás de diques.
     ondas_de_calor_PLAC/ameaca_ondas_de_calor_2050_PLAC.tif — raster: ameaça de ondas de calor em 2050
        (2041–2060, SSP3-7.0), índice de 0 a 1, PLAC/ARVC (SMAMUS). Sem dado = -9999.

Fontes: IBGE (bairros); Serviço Geológico do Brasil (SGB/CPRM); Prefeitura de Porto Alegre / SMAMUS
(cotas de inundação; PLAC/ARVC). Locais dos projetos: a plataforma, no momento do download.
`;
  return files;
}
