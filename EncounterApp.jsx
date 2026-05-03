// EncounterApp.jsx — Random Encounter Generator slot machine
// Pools are split by TERRAIN. The user picks a terrain (top right of the
// header) and three reels — Random Event, Detail A, Detail B — draw from
// that terrain's pool. The two Details are observable things; the GM
// decides which reads as helpful and which reads as troublesome.

const TERRAIN_DATA = window.ENCOUNTER_DATA.TERRAINS;
const TERRAIN_KEYS = ['road', 'forest', 'coast', 'mountains', 'river', 'desert'];

function poolsFor(terrainKey) {
  const t = TERRAIN_DATA[terrainKey] || TERRAIN_DATA.road;
  return [
    { key: 'event',    label: 'Random Event',   pool: t.events },
    { key: 'detail_a', label: 'You also see…',  pool: t.details },
    { key: 'detail_b', label: '…and you see',   pool: t.details },
  ];
}

const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "spinDuration": 2400,
  "showLedger": true,
  "ornateMode": true
}/*EDITMODE-END*/;

// ---------- Storage ----------
function useLocalStorage(key, initial) {
  const [value, setValue] = React.useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw != null ? JSON.parse(raw) : initial;
    } catch { return initial; }
  });
  React.useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }, [key, value]);
  return [value, setValue];
}

// ---------- Helpers ----------
function pickAvoiding(pool, avoid, seen) {
  if (!pool || !pool.length) return null;
  const filtered = pool.filter(v => !avoid.includes(v));
  const eligible = filtered.length > 0 ? filtered : pool;
  if (!seen || seen.size === 0) {
    return eligible[Math.floor(Math.random() * eligible.length)];
  }
  const weights = eligible.map(v => seen.has(v) ? 1 : 6);
  const total = weights.reduce((a,b) => a+b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < eligible.length; i++) {
    r -= weights[i];
    if (r <= 0) return eligible[i];
  }
  return eligible[eligible.length - 1];
}

function memoryFor(poolLen) {
  return Math.max(1, Math.min(15, Math.floor(poolLen * 0.5)));
}

// ---------- Reel ----------
function Reel({ reelKey, label, pool, value, phase, accent, spinDurationMs, locked }) {
  const ITEM_H = 44;
  const VISIBLE = 5;

  const [strip, setStrip] = React.useState(() => buildStrip(pool, value));
  const [offset, setOffset] = React.useState(0);
  const [spinning, setSpinning] = React.useState(false);
  const stripRef = React.useRef(null);

  function buildStrip(pool, finalValue) {
    const padBefore = 24 + Math.floor(Math.random() * 12);
    const items = [];
    for (let i = 0; i < padBefore; i++) items.push(pool[Math.floor(Math.random()*pool.length)]);
    items.push(finalValue ?? pool[0]);
    for (let i = 0; i < 4; i++) items.push(pool[Math.floor(Math.random()*pool.length)]);
    return items;
  }

  // Track the last value we rendered for this reel so we can decide
  // whether the settled branch needs to rebuild the strip or leave it
  // alone (avoids a phantom re-animation when phase transitions
  // spinning → settled with the same value).
  const lastValueRef = React.useRef(value);

  React.useEffect(() => {
    if (phase === 'spinning') {
      const newStrip = buildStrip(pool, value);
      const finalIndex = newStrip.length - 5;
      const targetOffset = -(finalIndex * ITEM_H) + (Math.floor(VISIBLE/2) * ITEM_H);
      const startOffset = targetOffset + 16 * ITEM_H;

      // Step 1: synchronously commit the new strip + start position with
      // NO transition. flushSync forces React to paint this state before
      // returning, so the DOM is genuinely AT startOffset when we kick
      // the animation.
      ReactDOM.flushSync(() => {
        setStrip(newStrip);
        setSpinning(false);
        setOffset(startOffset);
      });

      // Step 2: on the next animation frame, manipulate the DOM directly
      // to set the transition and target — bypassing React batching that
      // was previously folding the start commit into the target commit
      // and killing the animation entirely.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const el = stripRef.current;
          if (!el) return;
          el.style.transition = `transform ${spinDurationMs}ms cubic-bezier(0.18, 0.85, 0.25, 1)`;
          el.style.filter = 'blur(0.6px)';
          el.style.transform = `translateY(${targetOffset}px)`;
        });
      });

      // After the animation completes, sync React state to match the DOM
      // and clear the transition/blur so the next render is clean.
      const t = setTimeout(() => {
        const el = stripRef.current;
        if (el) {
          el.style.transition = 'none';
          el.style.filter = 'none';
        }
        setOffset(targetOffset);
        setSpinning(false);
        lastValueRef.current = value;
      }, spinDurationMs + 80);
      return () => clearTimeout(t);
    } else if (phase === 'settled' || phase === 'idle') {
      // Only rebuild the strip if the value genuinely changed since
      // we last rendered. Otherwise the spin-end already left the
      // strip showing the correct value — rebuilding here was causing
      // the visible "spin to same value" glitch.
      if (lastValueRef.current === value && phase === 'settled') {
        return;
      }
      const newStrip = buildStrip(pool, value);
      setStrip(newStrip);
      const finalIndex = newStrip.length - 5;
      const targetOffset = -(finalIndex * ITEM_H) + (Math.floor(VISIBLE/2) * ITEM_H);
      setSpinning(false);
      setOffset(targetOffset);
      const el = stripRef.current;
      if (el) {
        el.style.transition = 'none';
        el.style.filter = 'none';
      }
      lastValueRef.current = value;
    }
  }, [phase, value, reelKey]);

  const stripStyle = {
    transform: `translateY(${offset}px)`,
    transition: spinning
      ? `transform ${spinDurationMs}ms cubic-bezier(0.18, 0.85, 0.25, 1)`
      : 'none',
    filter: spinning ? 'blur(0.6px)' : 'none',
  };

  const winH = VISIBLE * ITEM_H;

  return (
    <div className={`reel ${accent || ''} long ${locked ? 'locked' : ''}`}>
      <div className="reel-head">
        <span className="reel-name">{label}</span>
      </div>
      <div className="reel-window" style={{ height: winH }}>
        <span className="rw-corner tl" />
        <span className="rw-corner tr" />
        <span className="rw-corner bl" />
        <span className="rw-corner br" />
        <span className="rw-shade rw-shade-top" />
        <span className="rw-shade rw-shade-bot" />
        <span className="rw-bracket rw-bracket-l" />
        <span className="rw-bracket rw-bracket-r" />

        <div className="reel-strip" style={stripStyle} ref={stripRef}>
          {strip.map((item, i) => (
            <div className="reel-item" key={i} style={{ height: ITEM_H }}>
              <span className="reel-item-text">{item}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------- Terrain selector ----------
function TerrainSelector({ value, onChange, disabled }) {
  return (
    <div className="terrain-select" role="tablist" aria-label="Terrain">
      {TERRAIN_KEYS.map(k => {
        const t = TERRAIN_DATA[k];
        const active = value === k;
        return (
          <button
            key={k}
            role="tab"
            aria-selected={active}
            className={`terrain-pill ${active ? 'active' : ''}`}
            onClick={() => onChange(k)}
            disabled={disabled}
            title={t.label}
          >
            <span className="terrain-glyph">{t.glyph}</span>
            <span className="terrain-name">{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------- Main App ----------
function App() {
  const [tweaks, setTweaks] = useLocalStorage('encounter.tweaks', TWEAK_DEFAULTS);
  const [tweaksOpen, setTweaksOpen] = React.useState(false);
  const [history, setHistory] = useLocalStorage('encounter.history', []);
  const [terrain, setTerrain] = useLocalStorage('encounter.terrain', 'road');

  const REELS = React.useMemo(() => poolsFor(terrain), [terrain]);

  const [state, setState] = React.useState(() => {
    const init = {};
    for (const r of REELS) init[r.key] = { value: null, phase: 'idle' };
    return init;
  });

  const [generated, setGenerated] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const lastLoggedRef = React.useRef(null);

  React.useEffect(() => {
    function onMsg(e) {
      const d = e.data;
      if (!d || typeof d !== 'object') return;
      if (d.type === '__activate_edit_mode') setTweaksOpen(true);
      if (d.type === '__deactivate_edit_mode') setTweaksOpen(false);
    }
    window.addEventListener('message', onMsg);
    window.parent.postMessage({ type: '__edit_mode_available' }, '*');
    return () => window.removeEventListener('message', onMsg);
  }, []);

  function setTweak(k, v) {
    setTweaks(prev => {
      const next = typeof k === 'object' ? { ...prev, ...k } : { ...prev, [k]: v };
      try { window.parent.postMessage({ type: '__edit_mode_set_keys', edits: next }, '*'); } catch {}
      return next;
    });
  }

  function getReelDuration(idx, keys) {
    const baseTotal = Math.max(800, Math.min(8000, tweaks.spinDuration || 1400));
    if (keys.length === 1) return baseTotal;
    const startFrac = 0.55;
    const positionInKeys = keys.indexOf(REELS[idx].key);
    const t = keys.length === 1 ? 1 : positionInKeys / (keys.length - 1);
    return Math.round(baseTotal * (startFrac + (1 - startFrac) * t));
  }

  const [reelDurations, setReelDurations] = React.useState(() => {
    const m = {};
    for (const r of REELS) m[r.key] = 1400;
    return m;
  });

  const [locks, setLocks] = useLocalStorage('encounter.locks', {
    event: false, detail_a: false, detail_b: false
  });
  function toggleLock(key) {
    setLocks(prev => ({ ...prev, [key]: !prev[key] }));
  }

  // Per-terrain memory of recents/seen, so swapping terrain doesn't reset
  // your variety across the others.
  const recentRef = React.useRef({});
  const seenRef = React.useRef({});
  function ensureMemory(terrainKey) {
    if (!recentRef.current[terrainKey]) {
      const m = {};
      for (const r of poolsFor(terrainKey)) m[r.key] = [];
      recentRef.current[terrainKey] = m;
    }
    if (!seenRef.current[terrainKey]) {
      const m = {};
      for (const r of poolsFor(terrainKey)) m[r.key] = new Set();
      seenRef.current[terrainKey] = m;
    }
  }
  ensureMemory(terrain);

  function spinReels(keys) {
    if (busy) return;
    setBusy(true);

    const picks = {};
    // Detail A and Detail B share the same pool — make sure they don't
    // come up identical by avoiding what the other one just locked in.
    let detailAvoid = [];
    if (state.detail_a.value && keys.includes('detail_b') && !keys.includes('detail_a')) {
      detailAvoid.push(state.detail_a.value);
    }
    if (state.detail_b.value && keys.includes('detail_a') && !keys.includes('detail_b')) {
      detailAvoid.push(state.detail_b.value);
    }

    const pickedDetails = [];
    for (const r of REELS) {
      if (keys.includes(r.key)) {
        const recentMap = recentRef.current[terrain];
        const seenMap = seenRef.current[terrain];
        const recent = recentMap[r.key] || [];
        const seen = seenMap[r.key];
        if (seen.size >= r.pool.length) seen.clear();

        // For details, avoid recents AND any details already picked this spin.
        const localAvoid = (r.key === 'detail_a' || r.key === 'detail_b')
          ? [...recent, ...detailAvoid, ...pickedDetails]
          : recent;

        const chosen = pickAvoiding(r.pool, localAvoid, seen);
        picks[r.key] = chosen;
        seen.add(chosen);
        const mem = memoryFor(r.pool.length);
        const updated = [chosen, ...recent.filter(v => v !== chosen)].slice(0, mem);
        recentMap[r.key] = updated;

        if (r.key === 'detail_a' || r.key === 'detail_b') pickedDetails.push(chosen);
      }
    }

    const orderedKeys = REELS.map(r => r.key).filter(k => keys.includes(k));
    const durations = {};
    orderedKeys.forEach((k) => {
      durations[k] = getReelDuration(REELS.findIndex(r => r.key === k), orderedKeys);
    });
    setReelDurations(prev => ({ ...prev, ...durations }));

    setState(prev => {
      const next = { ...prev };
      for (const k of orderedKeys) next[k] = { value: picks[k], phase: 'spinning' };
      return next;
    });

    let maxDuration = 0;
    orderedKeys.forEach((k) => {
      const d = durations[k];
      if (d > maxDuration) maxDuration = d;
      setTimeout(() => {
        setState(prev => ({ ...prev, [k]: { value: picks[k], phase: 'settled' } }));
      }, d);
    });

    setTimeout(() => {
      setBusy(false);
      setGenerated(true);
    }, maxDuration + 150);
  }

  function generateAll() {
    const keys = REELS.map(r => r.key).filter(k => !locks[k]);
    if (keys.length === 0) return;
    spinReels(keys);
  }
  function rerollOne(key) {
    spinReels([key]);
  }

  // When terrain changes, reset reel state (the new pool may not contain
  // the previous values).
  const prevTerrainRef = React.useRef(terrain);
  React.useEffect(() => {
    if (prevTerrainRef.current === terrain) return;
    prevTerrainRef.current = terrain;
    const fresh = {};
    for (const r of REELS) fresh[r.key] = { value: null, phase: 'idle' };
    setState(fresh);
    setGenerated(false);
    lastLoggedRef.current = null;
  }, [terrain]);

  React.useEffect(() => {
    if (busy) return;
    if (!generated) return;
    const allSettled = REELS.every(r => state[r.key].phase === 'settled' && state[r.key].value);
    if (!allSettled) return;

    const sig = `${terrain}|${REELS.map(r => state[r.key].value).join('|')}`;
    if (lastLoggedRef.current === sig) return;
    lastLoggedRef.current = sig;

    setHistory(h => {
      const entry = {
        id: Date.now(),
        terrain,
        event: state.event.value,
        detail_a: state.detail_a.value,
        detail_b: state.detail_b.value,
      };
      const last = h[0];
      if (last && last.terrain === entry.terrain && last.event === entry.event &&
          last.detail_a === entry.detail_a &&
          last.detail_b === entry.detail_b) return h;
      return [entry, ...h].slice(0, 50);
    });
  }, [state, busy, generated, terrain]);

  React.useEffect(() => {
    if (busy || !generated) return;
    const sig = `${terrain}|${REELS.map(r => state[r.key].value).join('|')}`;
    setHistory(h => {
      if (!h.length) return h;
      const cur = h[0];
      const curSig = `${cur.terrain}|${cur.event}|${cur.detail_a}|${cur.detail_b}`;
      if (curSig === sig) return h;
      const updated = {
        ...cur,
        terrain,
        event: state.event.value,
        detail_a: state.detail_a.value,
        detail_b: state.detail_b.value,
      };
      lastLoggedRef.current = sig;
      return [updated, ...h.slice(1)];
    });
  }, [busy]);

  function clearHistory() {
    if (window.confirm('Clear the encounter ledger?')) setHistory([]);
  }

  function loadEntry(entry) {
    if (entry.terrain && entry.terrain !== terrain) {
      setTerrain(entry.terrain);
      setTimeout(() => {
        setState({
          event:    { value: entry.event,    phase: 'settled' },
          detail_a: { value: entry.detail_a, phase: 'settled' },
          detail_b: { value: entry.detail_b, phase: 'settled' },
        });
        setGenerated(true);
        lastLoggedRef.current = `${entry.terrain}|${entry.event}|${entry.detail_a}|${entry.detail_b}`;
      }, 30);
      return;
    }
    setState({
      event:    { value: entry.event,    phase: 'settled' },
      detail_a: { value: entry.detail_a, phase: 'settled' },
      detail_b: { value: entry.detail_b, phase: 'settled' },
    });
    setGenerated(true);
    lastLoggedRef.current = `${terrain}|${entry.event}|${entry.detail_a}|${entry.detail_b}`;
  }

  const allHaveValues = REELS.every(r => state[r.key].value);
  const anySpinning = REELS.some(r => state[r.key].phase === 'spinning');

  const event    = state.event.value;
  const detailA  = state.detail_a.value;
  const detailB  = state.detail_b.value;

  const accents = ['gold', 'moss', 'crimson'];

  return (
    <div className="tome">
      <div className="tome-head">
        <div className="tome-title">
          <em>Something Has Happened!</em>
          <span className="title-sep">·</span>
          A Generator of Random Events
        </div>
        <TerrainSelector value={terrain} onChange={setTerrain} disabled={busy} />
      </div>

      {/* Reels */}
      <div className="reels">
        {REELS.map((r, i) => (
          <div className="reel-col" key={r.key}>
            <Reel
              reelKey={`${terrain}-${r.key}`}
              label={r.label}
              pool={r.pool}
              value={state[r.key].value}
              phase={state[r.key].phase}
              accent={accents[i]}
              spinDurationMs={reelDurations[r.key]}
              locked={locks[r.key]}
            />
            <div className="reel-actions">
              <button
                className={`reroll ${state[r.key].phase === 'spinning' ? 'spin' : ''}`}
                disabled={busy || !allHaveValues || locks[r.key]}
                onClick={() => rerollOne(r.key)}
                title={locks[r.key] ? 'Unlock to re-roll' : `Reroll ${r.label}`}
              >
                <span className="reroll-glyph">↻</span>
                <span className="reroll-text">Re-roll</span>
              </button>
              <button
                className={`lock-btn ${locks[r.key] ? 'locked' : ''}`}
                onClick={() => toggleLock(r.key)}
                disabled={busy}
                title={locks[r.key] ? 'Unlock' : 'Lock — keep this when Generating Anew'}
              >
                <span className="lock-glyph">{locks[r.key] ? '🔒' : '🔓'}</span>
                <span className="lock-text">{locks[r.key] ? 'Locked' : 'Lock'}</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Generate */}
      <div className="generate-bar">
        <span className="rule-line" />
        <button
          className="generate-btn"
          onClick={generateAll}
          disabled={busy}
        >
          <span className="gen-spark gen-spark-l" />
          <span className="gen-glyph">✦</span>
          <span className="gen-text">{generated ? 'Something Else Happens' : 'What Happens?'}</span>
          <span className="gen-glyph">✦</span>
          <span className="gen-spark gen-spark-r" />
        </button>
        <span className="rule-line" />
      </div>

      {/* Readout */}
      <div className={`readout ${allHaveValues && !anySpinning ? 'lit' : 'dim'}`}>
        {allHaveValues && !anySpinning ? (
          <div className="readout-encounter">
            <p className="readout-prose">
              You come upon <span className="rd-tag rd-evt">{event}</span>.
            </p>
            <div className="readout-fates">
              <div className="fate fate-a">
                <span className="fate-label">An Observation</span>
                <span className="fate-text">{detailA}</span>
              </div>
              <div className="fate-divider"><span>✦</span></div>
              <div className="fate fate-b">
                <span className="fate-label">And another</span>
                <span className="fate-text">{detailB}</span>
              </div>
            </div>
            <p className="readout-hint">— for the GM to weave as boon, bane, or both —</p>
          </div>
        ) : (
          <p className="readout-awaiting">
            { anySpinning ? '… the road unfolds …' : 'Pull the lever — see what waits ahead' }
          </p>
        )}
      </div>

      {/* Ledger */}
      {tweaks.showLedger && (
        <aside className="ledger">
          <div className="ledger-head">
            <h4>The Ledger</h4>
            <span className="ledger-sub">Encounters Logged</span>
          </div>
          {history.length === 0 ? (
            <div className="ledger-empty">No encounters yet recorded.</div>
          ) : (
            <ol className="ledger-list">
              {history.map((entry, i) => {
                const t = TERRAIN_DATA[entry.terrain] || TERRAIN_DATA.road;
                return (
                  <li key={entry.id} className="ledger-item" onClick={() => loadEntry(entry)} title="Recall this encounter">
                    <div className="le-row le-row-1">
                      <span className="le-idx">№{String(history.length - i).padStart(2, '0')}</span>
                      <span className="le-terrain">{t.glyph} {t.label}</span>
                    </div>
                    <div className="le-row le-row-2">
                      <span className="le-evt">{entry.event}</span>
                    </div>
                    <div className="le-row le-row-4">
                      <span className="le-detail"><span className="le-marker">·</span>{entry.detail_a}</span>
                    </div>
                    <div className="le-row le-row-5">
                      <span className="le-detail"><span className="le-marker">·</span>{entry.detail_b}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {history.length > 0 && (
            <button className="ledger-clear" onClick={clearHistory}>Clear Ledger</button>
          )}
        </aside>
      )}

      {/* Tweaks */}
      {tweaksOpen && (
        <div className="tweaks-panel">
          <div className="tw-head">
            <h4>Tweaks</h4>
            <button className="tw-close" onClick={() => {
              setTweaksOpen(false);
              window.parent.postMessage({ type: '__edit_mode_dismissed' }, '*');
            }}>×</button>
          </div>
          <div className="tw-row">
            <label>Show Ledger</label>
            <input type="checkbox"
              checked={!!tweaks.showLedger}
              onChange={(e) => setTweak('showLedger', e.target.checked)} />
          </div>
          <div className="tw-row">
            <label>Ornate Mode</label>
            <input type="checkbox"
              checked={!!tweaks.ornateMode}
              onChange={(e) => setTweak('ornateMode', e.target.checked)} />
          </div>
          <div className="tw-row tw-row-stack">
            <label>Spin Time <span className="tw-val">{(tweaks.spinDuration/1000).toFixed(1)}s</span></label>
            <input type="range"
              min="800" max="6000" step="100"
              value={tweaks.spinDuration}
              onChange={(e) => setTweak('spinDuration', parseInt(e.target.value, 10))}
              style={{ width: '100%' }} />
          </div>
        </div>
      )}
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);
