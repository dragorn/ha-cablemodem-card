/* Cable modem health card for Home Assistant, for the cable_modem_monitor integration. */
(() => {
const VERSION = '0.2.0';
const TYPE = 'cable-modem-health-card';
const DOMAIN = 'cable_modem_monitor';
const DAY = 86400;
const REFRESH = 300;

const DEFAULTS = {
  history_days: 10,
  power_watch: 12, power_problem: 15,
  snr_watch: 33, snr_problem: 30,
  upstream_watch_min: 35, upstream_watch_max: 50,
  upstream_problem_min: 30, upstream_problem_max: 55,
  errors_watch: 100, errors_problem: 1000,
};
/* Parts of the expanded view, in display order. */
const PARTS = {
  downstream: 'Downstream power', snr: 'SNR', upstream: 'Upstream power',
  errors: 'Uncorrected errors', status: 'Status, uptime and latency', table: 'Table of all channels',
};
const COLOURS = ['power', 'snr', 'error', 'good', 'watch', 'problem'];
const SCHEMES = {
  default: ['#378add', '#2fcc71', '#ff4658', '#2fcc71', '#ffc008', '#ff4658'],
  theme: ['var(--primary-color)', 'var(--success-color)', 'var(--error-color)', 'var(--success-color)', 'var(--warning-color)', 'var(--error-color)'],
  /* Okabe-Ito */
  colorblind: ['#56b4e9', '#cc79a7', '#d55e00', '#56b4e9', '#f0e442', '#d55e00'],
};
const ICONS = ['icon_healthy', 'icon_watch', 'icon_unhealthy'];
const LABELS = {
  show: 'Elements to show', color_scheme: 'Color scheme', colors: 'Custom colors', icons: 'Icons',
  icon_healthy: 'Healthy', icon_watch: 'Needs watching', icon_unhealthy: 'Unhealthy',
  color_power: 'Power', color_snr: 'SNR', color_error: 'Uncorrected errors',
  color_good: 'Healthy', color_watch: 'Needs watching', color_problem: 'Unhealthy',
  device_id: 'Cable modem', name: 'Name', expanded: 'Start expanded', limits: 'Limits',
  history_days: 'Days of error history',
  power_watch: 'Downstream power: watch beyond ±', power_problem: 'Downstream power: problem beyond ±',
  snr_watch: 'SNR: watch below', snr_problem: 'SNR: problem below',
  upstream_watch_min: 'Upstream power: watch below', upstream_watch_max: 'Upstream power: watch above',
  upstream_problem_min: 'Upstream power: problem below', upstream_problem_max: 'Upstream power: problem above',
  errors_watch: 'Uncorrected errors in 24 h: watch from', errors_problem: 'Uncorrected errors in 24 h: problem from',
};
const HELP = {
  show: 'Shown when the card is expanded. The verdict always uses all the data. If this was never set, everything is shown.',
};
const UNITS = {
  history_days: 'days', power_watch: 'dBmV', power_problem: 'dBmV', snr_watch: 'dB', snr_problem: 'dB',
  upstream_watch_min: 'dBmV', upstream_watch_max: 'dBmV', upstream_problem_min: 'dBmV', upstream_problem_max: 'dBmV',
};
const HZ = {Hz: 1, kHz: 1e3, MHz: 1e6, GHz: 1e9};

/* Integration states that aren't a healthy modem: [level, text].  "ICMP Blocked" only means ping is filtered. */
const STATUS = {
  'Unresponsive': [2, 'Modem is not responding'],
  'Unreachable': [2, 'Modem is unreachable'],
  'No Signal': [2, 'Modem has no signal'],
  'Not Locked': [2, 'Modem is not locked to the network'],
  'Partial Lock': [1, 'Some channels are not locked'],
  'Degraded': [1, 'Modem web page is not responding'],
  'Auth Failed': [1, 'Modem login failed, so its data is out of date'],
  'Parser Error': [1, 'The integration could not read the modem page'],
};

const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const num = v => (v === null || v === undefined || v === '' ? NaN : Number(v));
const ok = Number.isFinite;
/* A color from the picker ([r, g, b]) or from YAML ('#rrggbb'), as CSS. */
function cssColour(v) {
  if (Array.isArray(v) && v.length === 3 && v.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) return 'rgb(' + v.join() + ')';
  return typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? v : null;
}
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

const STYLE = `
:host{--cm-ink:var(--primary-text-color);--cm-ink2:var(--secondary-text-color);--cm-grid:var(--divider-color);--cm-bg:var(--ha-card-background,var(--card-background-color))}
ha-card{padding:16px;color:var(--cm-ink);font-size:14px;line-height:1.4}
h2,h3{margin:0;font:inherit}
.head{display:flex;gap:14px;align-items:center;width:100%;padding:0;border:0;border-radius:6px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.head:focus-visible,summary:focus-visible{outline:2px solid var(--cm-power);outline-offset:6px}
.head:disabled{cursor:default}
.icon{flex:none;width:36px;height:36px}
span.icon{display:flex;align-items:center;justify-content:center;border-radius:50%;--mdc-icon-size:22px}
.chev{flex:none;width:24px;height:24px;margin-left:auto;transition:transform .15s}
.head[aria-expanded=true] .chev{transform:rotate(180deg)}
.vt span{display:block}.name,.why{color:var(--cm-ink2)}.why{margin-top:2px}
.verdict{font-size:18px;font-weight:500;line-height:1.3}
.body{margin-top:18px}.body[hidden]{display:none}
h3{display:flex;justify-content:space-between;gap:8px;margin:14px 0 2px;font-weight:500}
h3 span{color:var(--cm-ink2);text-align:right}h3 b{font-weight:500}
.dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:8px}
.plot{position:relative}.plot svg{display:block;width:100%;height:auto;overflow:visible}
text{fill:var(--cm-ink2);font-size:11px}text.v{fill:var(--cm-ink)}text.t{fill:var(--cm-ink);font-size:13px;font-weight:500}
.hit{fill:transparent;outline:none}.hit[data-e]{cursor:pointer}
.hit:hover,.hit:focus-visible{fill:var(--cm-ink);fill-opacity:.08}
.tip{position:absolute;z-index:2;pointer-events:none;background:var(--cm-bg);border:1px solid var(--cm-grid);border-radius:8px;padding:6px 9px;font-size:12px;white-space:pre-line;width:max-content;max-width:230px;box-shadow:0 2px 8px rgba(0,0,0,.3)}
.foot{display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:14px;padding-top:12px;border-top:1px solid var(--cm-grid);color:var(--cm-ink2)}
.foot b{color:var(--cm-ink);font-weight:600}
.note{color:var(--cm-ink2);margin:4px 0}
details{margin-top:10px;color:var(--cm-ink2)}summary{cursor:pointer}
.tw{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:12px;font-variant-numeric:tabular-nums}
th,td{text-align:right;padding:3px 6px;border-bottom:1px solid var(--cm-grid)}th:first-child,td:first-child{text-align:left}
@media (prefers-reduced-motion:reduce){.chev{transition:none}}
`;

const W = 420, X0 = 34, X1 = W - 6;
const LEVEL = ['var(--cm-good)', 'var(--cm-watch)', 'var(--cm-problem)', 'var(--cm-ink2)'];
const colour = (level, base) => (level ? LEVEL[level] : base);
const hline = (y, label, limit) =>
  '<line x1="' + X0 + '" x2="' + X1 + '" y1="' + y + '" y2="' + y + '" stroke="' + (limit ? 'var(--cm-ink2)' : 'var(--cm-grid)') + '"' +
  (limit ? ' stroke-width="1.5" stroke-dasharray="6 4"' : '') + '/><text x="' + (X0 - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + label + '</text>';
const hit = (x, y, w, h, tip, key, entity) =>
  '<rect class="hit" tabindex="0" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" data-k="' + esc(key) + '"' +
  (entity ? ' role="button" data-e="' + esc(entity) + '"' : ' role="img"') + ' data-t="' + esc(tip) + '" aria-label="' + esc(tip) + '"/>';
const plot = (h, label, inner, top = 0) =>
  '<div class="plot"><svg viewBox="0 ' + top + ' ' + W + ' ' + h + '" role="group" aria-label="' + esc(label) + '">' + inner + '</svg></div>';

function icon(level, custom) {
  const ink = level === 2 ? '#fff' : '#0b0b0b';
  if (custom) return '<span class="icon" style="background:' + LEVEL[level] + ';color:' + ink + '"><ha-icon icon="' + esc(custom) + '"></ha-icon></span>';
  const path = ['M10 18.5l5.5 5.5L26 13', 'M18 9v11M18 26v.1', 'M12 12l12 12M24 12L12 24', 'M11 18h14'][level];
  return '<svg class="icon" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="18" fill="' + LEVEL[level] +
    '"/><path fill="none" stroke="' + ink + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="' + path + '"/></svg>';
}

/* History rows to [time, value], without unavailable and unknown. */
const points = rows => (rows || []).map(r => [r.lu ?? r.lc, num(r.s)]).filter(p => ok(p[1]));

/* Counter increases as [time, amount]; a drop is a counter reset, so the new value is all new errors. */
function increases(pts) {
  const out = [];
  for (let i = 1; i < pts.length; i++) {
    const [t, v] = pts[i], prev = pts[i - 1][1], d = v >= prev ? v - prev : v;
    if (d > 0) out.push([t, d]);
  }
  return out;
}

class CableModemHealthCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode: 'open'});
    this._seen = new Map();
  }

  static getStubConfig() { return {show: Object.keys(PARTS)}; }

  static getConfigForm() {
    const number = name => ({name, selector: {number: {mode: 'box', step: 'any', unit_of_measurement: UNITS[name]}}});
    return {
      schema: [
        {name: 'device_id', selector: {device: {integration: DOMAIN}}},
        {name: 'name', selector: {text: {}}},
        {name: 'expanded', selector: {boolean: {}}},
        {name: 'show', selector: {select: {multiple: true, mode: 'list', options: Object.entries(PARTS).map(([value, label]) => ({value, label}))}}},
        {name: 'color_scheme', selector: {select: {mode: 'dropdown', options: [
          {value: 'default', label: 'Default'}, {value: 'theme', label: 'Home Assistant theme'},
          {value: 'colorblind', label: 'Color-blind friendly'}, {value: 'custom', label: 'Custom'},
        ]}}},
        {name: 'colors', type: 'expandable', flatten: true, title: 'Custom colors (used by the Custom scheme)', schema: [
          {name: '', type: 'grid', schema: COLOURS.map(c => ({name: 'color_' + c, selector: {color_rgb: {}}}))},
        ]},
        {name: 'icons', type: 'expandable', flatten: true, title: 'Icons', schema: ICONS.map(name => ({name, selector: {icon: {}}}))},
        {name: 'limits', type: 'expandable', flatten: true, title: 'Limits', schema: Object.keys(DEFAULTS).map(number)},
      ],
      computeLabel: s => LABELS[s.name] || s.name,
      computeHelper: s => (s.name in DEFAULTS ? 'Default: ' + DEFAULTS[s.name] : HELP[s.name]),
    };
  }

  setConfig(config) {
    const limits = {};
    for (const [k, d] of Object.entries(DEFAULTS)) {
      const v = config[k] ?? d;
      if (typeof v !== 'number' || !ok(v)) throw new Error(k + ' must be a number');
      limits[k] = v;
    }
    if (limits.history_days < 1 || limits.history_days > 90) throw new Error('history_days must be from 1 to 90');
    const show = config.show ?? Object.keys(PARTS);
    if (!Array.isArray(show) || show.some(p => !(p in PARTS))) throw new Error('show must be a list of: ' + Object.keys(PARTS).join(', '));
    const scheme = config.color_scheme || 'default';
    if (scheme !== 'custom' && !Object.hasOwn(SCHEMES, scheme)) throw new Error('color_scheme must be one of: ' + Object.keys(SCHEMES).join(', ') + ', custom');
    const colours = COLOURS.map((c, i) => {
      const v = config['color_' + c], css = cssColour(v);
      if (v && !css) throw new Error('color_' + c + " must be [red, green, blue] or '#rrggbb'");
      if (scheme === 'custom' && css) return css;
      return 'var(--cable-modem-' + c + '-color,' + (SCHEMES[scheme] || SCHEMES.default)[i] + ')';
    });
    for (const k of ICONS) {
      if (config[k] && !/^[\w-]+:[\w-]+$/.test(config[k])) throw new Error(k + ' must be an icon name such as mdi:check-circle');
    }
    COLOURS.forEach((c, i) => this.style.setProperty('--cm-' + c, colours[i]));
    this._show = new Set(show);
    this._config = config;
    this._limits = limits;
    this._open = undefined;
    this._sig = undefined;
    this._model = undefined;
    this._hist = undefined;
    this._update();
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  connectedCallback() { this._update(); }

  getCardSize() { return this._open ? 14 : 2; }
  getGridOptions() { return {columns: 12, min_columns: 6, rows: 'auto'}; }

  _update() {
    if (!this._hass || !this._config || !this.isConnected) return;
    if (this._registry !== this._hass.entities || this._sig === undefined) this._resolve();
    if (!this._model) return;
    let changed = this._fresh, counted = this._fresh;
    this._fresh = false;
    for (const [id, metric] of this._model.tracked) {
      const s = this._hass.states[id];
      if (this._seen.get(id) === s) continue;
      if (metric === 'uncorrected' && this._seen.get(id)?.state !== s?.state) counted = true;
      this._seen.set(id, s);
      changed = true;
    }
    if (counted || (changed && Date.now() / 1000 - (this._fetched || 0) > REFRESH)) this._fetch();
    if (changed) this._render();
  }

  /* Find the modem's entities by unique ID, so renamed entities still match. */
  async _resolve() {
    this._registry = this._hass.entities;
    const all = Object.values(this._hass.entities || {}).filter(e => e.platform === DOMAIN && e.device_id);
    const devices = [...new Set(all.map(e => e.device_id))];
    const device = this._config.device_id || (devices.length === 1 ? devices[0] : undefined);
    const ids = all.filter(e => e.device_id === device).map(e => e.entity_id).sort();
    const sig = device + '|' + devices.length + '|' + ids.join();
    if (sig === this._sig) return;
    this._sig = sig;
    this._model = undefined;
    if (!ids.length) {
      this._message(!devices.length ? 'No cable modem found. Set up the Cable Modem Monitor integration first.'
        : device ? 'The selected cable modem was not found. Choose it again in the card settings.'
          : 'There is more than one cable modem. Choose one in the card settings.');
      return;
    }
    let entries;
    try {
      entries = await this._hass.callWS({type: 'config/entity_registry/get_entries', entity_ids: ids});
    } catch (e) {
      if (this._sig !== sig) return;
      this._sig = undefined;
      this._registry = this._hass.entities;
      this._message('Could not read the modem entities: ' + (e?.message || e));
      return;
    }
    if (this._sig !== sig) return;
    const single = {}, channels = new Map(), tracked = new Map();
    for (const id of ids) {
      const uid = (entries[id]?.unique_id || '').split('_cable_modem_')[1];
      if (!uid) continue;
      const m = /^((ds|us)_(?:.+_)?ch_.+)_(power|snr|frequency|corrected|uncorrected)$/.exec(uid);
      if (m) {
        const c = channels.get(m[1]) || {key: m[1], dir: m[2]};
        c[m[3]] = id;
        channels.set(m[1], c);
        if (m[3] !== 'corrected') tracked.set(id, m[3]);
      } else if (['status', 'last_boot_time', 'ping_latency', 'http_latency'].includes(uid)) {
        single[uid] = id;
        tracked.set(id, uid);
      }
    }
    this._model = {device, single, channels: [...channels.values()], tracked};
    this._seen.clear();
    this._fresh = true;
    this._hist = undefined;
    this._fetched = 0;
    this._update();
  }

  async _fetch() {
    const model = this._model, now = Date.now() / 1000;
    this._fetched = now;
    if (this._busy === model) { this._again = true; return; }
    this._busy = model;
    const ask = (ids, seconds) => (ids.length ? this._hass.callWS({
      type: 'history/history_during_period', start_time: new Date((now - seconds) * 1000).toISOString(),
      entity_ids: ids, minimal_response: true, no_attributes: true,
    }) : {});
    const pick = names => model.channels.flatMap(c => names.map(n => c[n]).filter(Boolean));
    const boot = model.single.last_boot_time;
    let hist;
    try {
      const [long, day] = await Promise.all([
        ask([...pick(['uncorrected']), ...(boot ? [boot] : [])], this._limits.history_days * DAY),
        ask(pick(['power', 'snr', 'frequency']), DAY),
      ]);
      hist = {long, day};
    } catch (e) {
      hist = {error: e?.message || String(e)};
    }
    if (this._busy === model) this._busy = undefined;
    if (this._model !== model) return;
    this._hist = hist;
    this._render();
    if (this._again) { this._again = false; this._fetch(); }
  }

  _state(id) { return id ? this._hass.states[id] : undefined; }

  _snapshot() {
    const {single, channels} = this._model, hist = this._hist, now = Date.now() / 1000;
    const s = {now, ds: [], us: [], errors: [], counts: false, start: Infinity, reboots: []};
    for (const c of channels) {
      const st = this._state(c.power), power = num(st?.state), a = st?.attributes || {};
      const unc = c.uncorrected ? points(hist?.long?.[c.uncorrected]) : [];
      if (c.uncorrected) s.counts = true;
      if (unc.length) s.start = Math.min(s.start, unc[0][0]);
      const inc = increases(unc);
      s.errors.push(...inc);
      if (!ok(power) || a.lock_status === 'not_locked') continue;
      const f = this._state(c.frequency);
      const mhz = (ok(num(a.frequency)) ? num(a.frequency) : num(f?.state) * (HZ[f?.attributes.unit_of_measurement] || 1)) / 1e6;
      /* Channel numbers can move to another frequency; ranges only cover the current one. */
      const fp = points(hist?.day?.[c.frequency]);
      let since = 0;
      for (let i = 1; i < fp.length; i++) if (fp[i][1] !== fp[i - 1][1]) since = fp[i][0];
      const range = (id, v) => {
        const vs = points(hist?.day?.[id]).filter(p => p[0] >= since).map(p => p[1]).concat(v);
        return [Math.min(...vs), Math.max(...vs)];
      };
      const snr = num(this._state(c.snr)?.state);
      s[c.dir].push({
        entity: c.power, key: c.key, id: a.channel_id ?? c.key.split('_ch_')[1], type: String(a.channel_type || ''), mhz: ok(mhz) ? mhz : null,
        power, powerRange: range(c.power, power), snr: ok(snr) ? snr : null, snrRange: ok(snr) ? range(c.snr, snr) : null,
        errors: c.uncorrected && hist?.long ? inc.filter(p => p[0] >= Math.max(now - DAY, since)).reduce((t, p) => t + p[1], 0) : null,
      });
    }
    const order = (a, b) => (a.mhz ?? 1e9) - (b.mhz ?? 1e9) || String(a.id).localeCompare(String(b.id), undefined, {numeric: true});
    s.ds.sort(order);
    s.us.sort(order);
    s.errors24 = s.errors.filter(p => p[0] >= now - DAY).reduce((t, p) => t + p[1], 0);
    s.status = this._state(single.status)?.state;
    s.boot = Date.parse(this._state(single.last_boot_time)?.state) / 1000;
    const boots = (hist?.long?.[single.last_boot_time] || []).map(r => Date.parse(r.s) / 1000).concat(s.boot);
    s.reboots = [...new Set(boots.filter(t => ok(t) && t > now - this._limits.history_days * DAY && t <= now))];
    s.ping = num(this._state(single.ping_latency)?.state);
    s.http = num(this._state(single.http_latency)?.state);
    return s;
  }

  _powerLevel(v) { const l = this._limits, a = Math.abs(v); return a > l.power_problem ? 2 : a > l.power_watch ? 1 : 0; }
  /* ARRIS asks for 3 dB more SNR below -6 dBmV. */
  _snrLevel(c) { const l = this._limits; return c.snr === null ? 0 : c.snr < l.snr_problem + (c.power < -6 ? 3 : 0) ? 2 : c.snr < l.snr_watch ? 1 : 0; }
  _upLevel(v) {
    const l = this._limits;
    return v < l.upstream_problem_min || v > l.upstream_problem_max ? 2 : v < l.upstream_watch_min || v > l.upstream_watch_max ? 1 : 0;
  }

  _verdict(s) {
    const reasons = [], down = !s.status || ['unavailable', 'unknown'].includes(s.status);
    if (down) return {level: 3, title: 'No modem data', why: 'The integration is not reporting the modem status'};
    const st = STATUS[s.status];
    if (st) reasons.push([st[0], st[1]]);
    const add = (list, level, text) => {
      const bad = list.map(level).filter(Boolean);
      if (bad.length) reasons.push([Math.max(...bad), text + ' out of range on ' + plural(bad.length, 'channel')]);
    };
    add(s.ds, c => this._powerLevel(c.power), 'Downstream power');
    add(s.ds, c => this._snrLevel(c), 'SNR');
    add(s.us, c => this._upLevel(c.power), 'Upstream power');
    const l = this._limits, n = s.errors24, known = s.counts && this._hist && !this._hist.error;
    if (known && n >= l.errors_watch) {
      reasons.push([n >= l.errors_problem ? 2 : 1, this._n(n) + ' uncorrected errors in 24 h, on ' + s.ds.filter(c => c.errors).length + ' of ' + plural(s.ds.length, 'downstream channel')]);
    }
    if (!reasons.length && !s.ds.length && !s.us.length) return {level: 3, title: 'No modem data', why: 'The modem has not reported any channels'};
    reasons.sort((a, b) => b[0] - a[0]);
    const level = reasons.length ? reasons[0][0] : 0;
    const title = st && st[0] === level ? 'Modem problem' : ['Signal is healthy', 'Signal needs watching', 'Signal problem'][level];
    let why = reasons.map(r => r[1]).join('. ');
    if (!why) {
      why = 'All levels in range';
      if (known) why += n ? ', ' + this._n(n) + ' uncorrected error' + (n === 1 ? '' : 's') + ' in 24 h' : ', no uncorrected errors in 24 h';
    }
    if (this._hist?.error && s.counts) why += '. Error history is not available';
    return {level, title, why};
  }

  _n(v) { return v.toLocaleString(this._hass.locale?.language); }
  _date(t, opts) { return new Date(t * 1000).toLocaleString(this._hass.locale?.language, opts); }

  _message(text) {
    this.shadowRoot.innerHTML = '<style>' + STYLE + '</style><ha-card>' + esc(text) + '</ha-card>';
    this._body = undefined;
  }

  _storageKey() { return TYPE + ':' + this._model.device; }

  _isOpen() {
    if (!this._show.size) return false;
    if (this._open === undefined) {
      let saved = null;
      try { saved = localStorage.getItem(this._storageKey()); } catch (e) { /* storage blocked */ }
      this._open = saved === null ? !!this._config.expanded : saved === '1';
    }
    return this._open;
  }

  _toggle() {
    this._open = !this._isOpen();
    try { localStorage.setItem(this._storageKey(), this._open ? '1' : '0'); } catch (e) { /* storage blocked */ }
    this._render();
  }

  _build() {
    this.shadowRoot.innerHTML = '<style>' + STYLE + '</style><ha-card><h2><button class="head" aria-controls="body"></button></h2><div class="body" id="body"></div></ha-card>';
    this._head = this.shadowRoot.querySelector('.head');
    this._headHtml = undefined;
    this._body = this.shadowRoot.querySelector('.body');
    this._head.addEventListener('click', () => this._toggle());
    const show = e => this._tip(e.target.closest?.('.hit'));
    this._body.addEventListener('mouseover', show);
    this._body.addEventListener('focusin', show);
    this._body.addEventListener('mouseleave', () => this._tip());
    this._body.addEventListener('focusout', () => this._tip());
    const more = e => {
      const id = e.target.closest?.('.hit')?.dataset.e;
      if (!id || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      this.dispatchEvent(new CustomEvent('hass-more-info', {bubbles: true, composed: true, detail: {entityId: id}}));
    };
    this._body.addEventListener('click', more);
    this._body.addEventListener('keydown', more);
  }

  _tip(target) {
    this._tipEl?.remove();
    this._tipEl = undefined;
    if (!target) return;
    const box = target.closest('.plot'), a = target.getBoundingClientRect(), b = box.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'tip';
    el.textContent = target.dataset.t;
    box.append(el);
    el.style.left = Math.max(0, Math.min(b.width - el.offsetWidth, a.left - b.left + a.width / 2 - el.offsetWidth / 2)) + 'px';
    el.style.top = a.top - b.top - el.offsetHeight - 4 + 'px';
    this._tipEl = el;
  }

  _render() {
    if (!this._model) return;
    if (!this._body) this._build();
    const s = this._snapshot(), v = this._verdict(s), open = this._isOpen();
    const name = this._config.name || this._hass.devices?.[this._model.device]?.name_by_user || this._hass.devices?.[this._model.device]?.name || 'Cable Modem';
    this._head.disabled = !this._show.size;
    this._head.setAttribute('aria-expanded', open);
    const head = icon(v.level, this._config[ICONS[v.level]]) + '<span class="vt"><span class="name">' + esc(name) + '</span><span class="verdict">' + esc(v.title) +
      '</span><span class="why">' + esc(v.why) + '</span></span>' + (this._show.size ? '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="var(--cm-ink2)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M6 9l6 6 6-6"/></svg>' : '');
    if (head !== this._headHtml) this._head.innerHTML = this._headHtml = head;
    this._body.hidden = !open;
    if (!open) { this._body.innerHTML = ''; return; }
    /* A redraw keeps the open table and the focused or hovered mark. */
    const table = this._body.querySelector('details')?.open, tipKey = this._tipEl?.parentElement && this._body.querySelector('.hit:hover')?.dataset.k;
    const active = this.shadowRoot.activeElement, focusKey = active?.dataset?.k, onSummary = active?.tagName === 'SUMMARY';
    this._tip();
    const on = p => this._show.has(p);
    this._body.innerHTML = (on('downstream') || on('snr') ? this._downstream(s) : '') + (on('upstream') ? this._upstream(s) : '') +
      (on('errors') ? this._errorChart(s) : '') + (on('status') ? this._footer(s) : '') + (on('table') ? this._table(s, table) : '');
    const find = k => [...this._body.querySelectorAll('.hit')].find(e => e.dataset.k === k);
    if (focusKey) find(focusKey)?.focus({preventScroll: true});
    else if (onSummary) this._body.querySelector('summary')?.focus({preventScroll: true});
    else if (tipKey) this._tip(find(tipKey));
  }

  _section(colourVar, title, meta) {
    return '<h3><b><i class="dot" style="background:' + colourVar + '"></i>' + title + '</b><span>' + esc(meta) + '</span></h3>';
  }

  _where(c) { return c.mhz === null ? 'Channel ' + c.id : +c.mhz.toFixed(3) + ' MHz'; }

  _downstream(s) {
    const l = this._limits, n = s.ds.length;
    if (!n) return '<p class="note">No downstream channels reported.</p>';
    const step = (X1 - X0) / n, x = i => X0 + step * (i + 0.5), r = Math.max(2, Math.min(4, step / 2 - 1));
    const reach = Math.max(l.power_problem, ...s.ds.flatMap(c => c.powerRange.map(Math.abs)));
    const P = v => 70 - (v / reach) * 51;
    const power = this._show.has('downstream'), withSnr = this._show.has('snr') ? s.ds.filter(c => c.snr !== null) : [];
    if (!power && !withSnr.length) return '<p class="note">No SNR reported.</p>';
    const low = Math.min(l.snr_problem, ...withSnr.map(c => c.snrRange[0])), high = Math.max(44, ...withSnr.map(c => c.snrRange[1]));
    const S = v => 209 - ((v - low) / (high - low)) * 49;
    const mark = (i, range, f, v, c) => '<line x1="' + x(i) + '" x2="' + x(i) + '" y1="' + f(range[0]) + '" y2="' + f(range[1]) + '" stroke="' + c +
      '" stroke-opacity=".4" stroke-width="' + r + '" stroke-linecap="round"/><circle cx="' + x(i) + '" cy="' + f(v) + '" r="' + r + '" fill="' + c + '" stroke="var(--cm-bg)" stroke-width="1"/>';
    const lim = l.power_problem, bottom = withSnr.length ? 236 : 150;
    let g = !power ? '' : hline(P(lim), lim, true) + hline(P(0), '0') + hline(P(-lim), '−' + lim, true) +
      '<text x="' + (X0 + 2) + '" y="' + (P(-lim) - 6) + '">Power limits ±' + lim + ' dBmV</text>';
    if (withSnr.length) {
      g += (power ? '<circle cx="5" cy="146" r="5" fill="var(--cm-snr)"/><text class="t" x="18" y="150">SNR (dB)</text>' : '') + (low < 37 ? hline(S(40), '40') : '') + hline(S(l.snr_problem), l.snr_problem, true) +
        '<text x="' + (X0 + 2) + '" y="' + (S(l.snr_problem) - 6) + '">SNR minimum ' + l.snr_problem + ' dB</text>';
    }
    s.ds.forEach((c, i) => {
      if (power) g += mark(i, c.powerRange, P, c.power, colour(this._powerLevel(c.power), 'var(--cm-power)'));
      if (withSnr.length && c.snr !== null) g += mark(i, c.snrRange, S, c.snr, colour(this._snrLevel(c), 'var(--cm-snr)'));
    });
    const end = c => this._where(c) + (c.type.startsWith('ofdm') ? ' (OFDM)' : '');
    g += '<text x="' + X0 + '" y="' + (bottom - 6) + '">' + esc(end(s.ds[0])) + '</text>' +
      (n > 1 ? '<text x="' + X1 + '" y="' + (bottom - 6) + '" text-anchor="end">' + esc(end(s.ds[n - 1])) + '</text>' : '');
    const top = power ? 0 : 152;
    s.ds.forEach((c, i) => {
      const tip = this._where(c) + ', ' + (c.type.toUpperCase() + ' channel ' + c.id).trim() +
        '\nPower ' + c.power + ' dBmV (24 h: ' + c.powerRange.join(' to ') + ')' +
        (c.snr === null ? '' : '\nSNR ' + c.snr + ' dB (24 h: ' + c.snrRange.join(' to ') + ')') +
        (c.errors === null ? '' : '\nUncorrected, 24 h: ' + this._n(c.errors));
      g += hit(x(i) - step / 2, top + 8, step, bottom - 28 - top, tip, c.key, c.entity);
    });
    if (!power) {
      const q = withSnr.map(c => c.snr);
      return this._section('var(--cm-snr)', 'SNR (dB)', plural(n, 'channel') + ', ' + Math.min(...q) + ' to ' + Math.max(...q)) + plot(bottom - top, 'SNR by frequency', g, top);
    }
    const p = s.ds.map(c => c.power);
    return this._section('var(--cm-power)', 'Downstream power (dBmV)', plural(n, 'channel') + ', ' + Math.min(...p) + ' to ' + Math.max(...p)) +
      plot(bottom, withSnr.length ? 'Downstream power and SNR by frequency' : 'Downstream power by frequency', g);
  }

  _upstream(s) {
    const l = this._limits, n = s.us.length;
    if (!n) return '<p class="note">No upstream channels reported.</p>';
    const a = X0 + 44, b = X1 - 66, h = n * 24, v = s.us.map(c => c.power);
    const lo = Math.min(l.upstream_problem_min, ...v) - 2, hi = Math.max(l.upstream_problem_max, ...v) + 2;
    const x = p => a + ((p - lo) / (hi - lo)) * (b - a);
    let g = '';
    for (const w of [l.upstream_watch_min, l.upstream_watch_max]) {
      g += '<line x1="' + x(w) + '" x2="' + x(w) + '" y1="0" y2="' + h + '" stroke="var(--cm-ink2)" stroke-width="1.5" stroke-dasharray="6 4"/><text x="' + x(w) + '" y="' + (h + 13) + '" text-anchor="middle">' + w + '</text>';
    }
    s.us.forEach((c, i) => {
      const y = i * 24 + 12, where = c.mhz === null ? 'Ch ' + c.id : c.mhz.toFixed(1) + ' MHz';
      g += '<text x="0" y="' + (y + 4) + '">' + esc(where) + '</text><line x1="' + a + '" x2="' + b + '" y1="' + y + '" y2="' + y + '" stroke="var(--cm-grid)"/><circle cx="' + x(c.power) + '" cy="' + y +
        '" r="5" fill="' + colour(this._upLevel(c.power), 'var(--cm-power)') + '" stroke="var(--cm-bg)" stroke-width="2"/><text class="v" x="' + X1 + '" y="' + (y + 4) + '" text-anchor="end">' + c.power + ' dBmV</text>' +
        hit(0, y - 12, W, 24, this._where(c) + ', channel ' + c.id + '\nPower ' + c.power + ' dBmV (24 h: ' + c.powerRange.join(' to ') + ')', c.key, c.entity);
    });
    return this._section('var(--cm-power)', 'Upstream power', plural(n, 'channel') + ', aim for ' + l.upstream_watch_min + ' to ' + l.upstream_watch_max + ' dBmV') + plot(h + 18, 'Upstream power', g);
  }

  _errorChart(s) {
    if (!s.counts) return '';
    const head = meta => this._section('var(--cm-error)', 'Uncorrected errors', meta);
    if (!this._hist) return head('') + '<p class="note">Loading history…</p>';
    if (this._hist.error) return head('') + '<p class="note">History is not available: ' + esc(this._hist.error) + '</p>';
    const days = this._limits.history_days, span = days * DAY, t0 = s.now - span, n = Math.min(40, Math.round(days * 24)), size = span / n;
    const H = 70, base = H + 8, step = (X1 - X0) / n, bins = Array(n).fill(0);
    for (const [t, v] of s.errors) if (t >= t0) bins[Math.min(n - 1, Math.floor((t - t0) / size))] += v;
    const most = Math.max(...bins), unit = 10 ** Math.floor(Math.log10(Math.max(most, 1)));
    const top = Math.max(100, Math.ceil(most / unit) * unit);
    const y = v => base - (v / top) * H, x = t => X0 + ((t - t0) / span) * (X1 - X0);
    const label = top >= 10000 ? top.toLocaleString(this._hass.locale?.language, {notation: 'compact'}) : this._n(top);
    let g = '<defs><linearGradient id="err" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="8" y2="' + base + '"><stop offset="0" stop-color="var(--cm-error)"/><stop offset="1" stop-color="var(--cm-error)" stop-opacity=".45"/></linearGradient></defs>' +
      hline(y(top), label) + '<text x="' + (X0 - 6) + '" y="' + (base + 4) + '" text-anchor="end">0</text>';
    const start = Math.min(s.start, s.now);
    if (start > t0 + size) {
      const w = x(start) - X0;
      g += '<rect x="' + X0 + '" y="8" width="' + w + '" height="' + H + '" fill="var(--cm-grid)" fill-opacity=".5"/>' + (w > 70 ? '<text x="' + (X0 + w / 2) + '" y="' + (8 + H / 2 + 4) + '" text-anchor="middle">No history</text>' : '');
    }
    bins.forEach((v, i) => {
      if (!v) return;
      const h = Math.max(1.5, (v / top) * H), r = Math.min(3, h), w = step - 2;
      g += '<path fill="url(#err)" d="M' + (X0 + i * step + 1) + ' ' + base + 'v' + -(h - r) + 'q0 ' + -r + ' ' + r + ' ' + -r + 'h' + (w - 2 * r) + 'q' + r + ' 0 ' + r + ' ' + r + 'v' + (h - r) + 'z"/>';
    });
    g += '<line x1="' + X0 + '" x2="' + X1 + '" y1="' + base + '" y2="' + base + '" stroke="var(--cm-ink2)" stroke-opacity=".5"/>';
    for (const t of s.reboots) {
      const right = x(t) > X1 - 50;
      g += '<line x1="' + x(t) + '" x2="' + x(t) + '" y1="8" y2="' + base + '" stroke="var(--cm-ink2)" stroke-width="1.5"/><text x="' + (x(t) + (right ? -5 : 5)) + '" y="20"' + (right ? ' text-anchor="end"' : '') + '>Reboot</text>';
    }
    const day = {month: 'short', day: 'numeric'};
    g += '<text x="' + X0 + '" y="' + (base + 16) + '">' + esc(this._date(t0, day)) + '</text><text x="' + X1 + '" y="' + (base + 16) + '" text-anchor="end">' + esc(this._date(s.now, day)) + '</text>';
    const hours = +(size / 3600).toFixed(1);
    bins.forEach((v, i) => {
      const from = t0 + i * size;
      g += hit(X0 + i * step, 8, step, H, this._date(from, {...day, hour: 'numeric', minute: '2-digit'}) + ', ' + hours + ' h\n' + (from + size <= start ? 'No history' : this._n(v) + ' uncorrected'), 'e' + i);
    });
    return head('per ' + plural(hours, 'hour') + ', all channels') + plot(H + 30, 'Uncorrected errors over ' + plural(days, 'day'), g);
  }

  _footer(s) {
    const items = [['Integration status', s.status || 'unknown']];
    if (ok(s.boot)) {
      const h = Math.max(0, (s.now - s.boot) / 3600);
      items.push(['Up', h < 48 ? plural(Math.floor(h), 'hour') : plural(Math.floor(h / 24), 'day')]);
    }
    if (ok(s.ping)) items.push(['Ping', s.ping + ' ms']);
    if (ok(s.http)) items.push(['Modem page', s.http + ' ms']);
    return '<div class="foot">' + items.map(([k, v]) => '<span>' + k + ' <b>' + esc(v) + '</b></span>').join('') + '</div>';
  }

  _table(s, open) {
    const row = (c, up) => '<tr><td>' + (c.mhz === null ? '' : +c.mhz.toFixed(3)) + (up ? ' up' : '') + '</td><td>' + esc(c.id) + '</td><td>' + c.power + '</td><td>' + (c.snr ?? '') + '</td><td>' + (c.errors === null ? '' : this._n(c.errors)) + '</td></tr>';
    return '<details' + (open ? ' open' : '') + '><summary>All channels</summary><div class="tw"><table><tr><th>MHz</th><th>Ch</th><th>dBmV</th><th>SNR</th><th>Uncorr. 24 h</th></tr>' +
      s.ds.map(c => row(c)).join('') + s.us.map(c => row(c, true)).join('') + '</table></div></details>';
  }
}

if (!customElements.get(TYPE)) customElements.define(TYPE, CableModemHealthCard);
window.customCards = window.customCards || [];
if (!window.customCards.some(c => c.type === TYPE)) {
  window.customCards.push({type: TYPE, name: 'Cable Modem Health', description: 'Signal health, channel levels and error history for a cable modem', preview: true});
}
console.info('cable-modem-health-card ' + VERSION);
})();
