<script lang="ts" module>
  import type { Item, Programme } from './lib/core';

  /** `programmes` is missing until fetched. */
  export type Row = { item: Item; programmes?: Programme[] };
</script>

<script lang="ts">
  // The programme guide across channels: a time grid (one day, scrolled sideways) and, with a search, the matches.
  import { onMount, tick } from 'svelte';
  import Icon from './Icon.svelte';

  /** `onwatch`: live, or a catch-up from `from`; `onchannel`: a channel's own guide, on the programme starting `at`; `onneed`: fetch rows `from`–`to`. */
  let { rows, loading, empty, q, logo, onwatch, onchannel, onneed }: {
    rows: Row[]; loading: boolean; empty: string; q: string; logo: (it: Item) => string;
    onwatch: (it: Item, from?: number) => void; onchannel: (it: Item, at?: number) => void; onneed: (from: number, to: number) => void;
  } = $props();

  const PX = 3 / 60; // px per second: 3 a minute
  const STEP = 2 * 3600;

  let now = $state(Date.now() / 1000);
  onMount(() => {
    const id = setInterval(() => (now = Date.now() / 1000), 30_000);
    return () => clearInterval(id);
  });

  /** Local midnight `d` days from today (by the calendar, so DST days are 23 or 25 h). Follows `now` past midnight. */
  const midnight = (d: number) => { const t = new Date(now * 1000); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() + d); return t.getTime() / 1000; };
  let day = $state(0);
  const start = $derived(midnight(day));
  const end = $derived(midnight(day + 1));
  const width = $derived((end - start) * PX);

  const clock = (t: number) => new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dayName = (d: number) => d === 0 ? 'Today' : d === -1 ? 'Yesterday' : d === 1 ? 'Tomorrow'
    : new Date(midnight(d) * 1000).toLocaleDateString([], { weekday: 'short', day: 'numeric' });
  const dayOf = (t: number) => Math.round((new Date(t * 1000).setHours(0, 0, 0, 0) / 1000 - midnight(0)) / 86400);

  /** The days the guide covers (a week either way at most), today always. */
  const days = $derived.by(() => {
    const seen = new Set([0]);
    for (const r of rows) for (const p of r.programmes ?? []) {
      const d = dayOf(p.start);
      if (d >= -7 && d <= 7) seen.add(d);
    }
    return [...seen].sort((a, b) => a - b);
  });

  const ticks = $derived.by(() => {
    const out: { x: number; label: string; hour: boolean }[] = [];
    for (let t = start; t < end; t += 1800) out.push({ x: (t - start) * PX, label: clock(t), hour: new Date(t * 1000).getMinutes() === 0 });
    return out;
  });

  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const needle = $derived(fold(q.trim()));
  const hit = (p: Programme) => !!needle && fold(p.title).includes(needle);
  /** The title around the match, for <mark> (none when folding moved the letters: the whole block is lit anyway). */
  function parts(title: string) {
    const at = needle ? title.toLowerCase().indexOf(q.trim().toLowerCase()) : -1;
    return at < 0 ? [title, '', ''] : [title.slice(0, at), title.slice(at, at + q.trim().length), title.slice(at + q.trim().length)];
  }

  // Only the rows in view and a screenful either side are drawn (and fetched): a selection can hold thousands.
  let top = $state(0);
  let view = $state(0);
  const rowPx = 4.25 * parseFloat(getComputedStyle(document.documentElement).fontSize); // .row's height
  const page = $derived(Math.ceil(view / rowPx) || 10);
  const first = $derived(Math.max(0, Math.floor(top / rowPx) - page));
  const last = $derived(Math.min(rows.length, Math.ceil((top + view) / rowPx) + page));
  $effect(() => { void rows; onneed(first, last); }); // a new list can fill the same range: ask again
  const loaded = $derived(rows.filter((r) => r.programmes).length);
  const shown = $derived(rows.slice(first, last).map((r) => ({ r, ps: r.programmes?.filter((p) => p.end > start && p.start < end) })));
  const live = (p: Programme) => p.start <= now && now < p.end;
  const playable = (p: Programme) => live(p) || (p.archive && p.end <= now);
  const play = (it: Item, p: Programme) => (live(p) ? onwatch(it) : onwatch(it, p.start));

  let mode = $state<'grid' | 'list'>('grid');
  const matches = $derived.by(() => {
    const all = needle ? rows.flatMap((r) => (r.programmes ?? []).filter(hit).map((p) => ({ item: r.item, p }))) : [];
    const onNow = all.filter((m) => live(m.p)).sort((a, b) => a.p.start - b.p.start);
    const next = all.filter((m) => m.p.start > now).sort((a, b) => a.p.start - b.p.start);
    const before = all.filter((m) => m.p.end <= now).sort((a, b) => b.p.start - a.p.start);
    return { total: all.length, groups: [['On now', onNow], ['Coming up', next], ['Earlier', before]] as const };
  });

  let grid = $state<HTMLDivElement>();
  // Opens on now (an hour of what's just been) today, on the evening on other days.
  $effect(() => {
    const el = grid; // the grid appears once rows arrive
    if (!el) return;
    const t = day === 0 ? Date.now() / 1000 - 3600 : start + 18 * 3600;
    const at = (t - start) * PX;
    void tick().then(() => el.scrollTo({ left: at }));
  });
  const scrollBy = (s: number) => grid?.scrollBy({ left: s * PX, behavior: 'smooth' });
  function toNow() {
    if (day !== 0) day = 0; // the effect above scrolls there
    else grid?.scrollTo({ left: (now - 3600 - start) * PX, behavior: 'smooth' });
  }
</script>

<section class="schedule">
  <div class="tools">
    {#if q}
      <div class="seg" role="tablist" aria-label="Show matches">
        <button role="tab" aria-selected={mode === 'grid'} class:on={mode === 'grid'} onclick={() => (mode = 'grid')}>In the grid</button>
        <button role="tab" aria-selected={mode === 'list'} class:on={mode === 'list'} onclick={() => (mode = 'list')}>As a list</button>
      </div>
      <p class="count"><b>{matches.total} {matches.total === 1 ? 'programme' : 'programmes'}</b> match “{q.trim()}”{#if loaded < rows.length} in the {loaded} of {rows.length} channels loaded so far (scroll the grid for more){/if}</p>
    {/if}
    {#if !q || mode === 'grid'}
      <div class="days">
        {#each days as d (d)}<button class:on={d === day} aria-pressed={d === day} onclick={() => (day = d)}>{dayName(d)}</button>{/each}
      </div>
      <div class="steps">
        <button class="btn" onclick={() => scrollBy(-STEP)} aria-label="Two hours earlier"><Icon name="back" size={16} />2 h</button>
        <button class="btn" onclick={toNow}><span class="dot"></span>Now</button>
        <button class="btn" onclick={() => scrollBy(STEP)} aria-label="Two hours later">2 h<span class="flip"><Icon name="back" size={16} /></span></button>
      </div>
    {/if}
  </div>

  {#if loading && !rows.length}
    <div class="state"><span class="spinner"></span><p>Loading the guide…</p></div>
  {:else if !rows.length}
    <div class="state"><p>{empty}</p></div>
  {:else if q && mode === 'list'}
    <div class="results">
      {#each matches.groups as [label, list] (label)}
        {#if list.length}
          <h3>{label}</h3>
          <ul>
            {#each list.slice(0, 200) as m (`${m.item.id}:${m.p.start}`)}
              {@const [a, b, c] = parts(m.p.title)}
              <li>
                <button class="res" class:off={!playable(m.p)} title={m.p.desc || m.p.title} onclick={() => onchannel(m.item, m.p.start)} ondblclick={() => playable(m.p) && play(m.item, m.p)}>
                  <span class="when"><b>{clock(m.p.start)}</b><small>{dayName(dayOf(m.p.start))}</small></span>
                  <span class="logo">{#if logo(m.item)}<img src={logo(m.item)} alt="" loading="lazy" />{/if}</span>
                  <span class="body"><span class="name">{a}<mark>{b}</mark>{c}</span><span class="sub">{m.item.name}{#if m.p.desc} · {m.p.desc}{/if}</span></span>
                  {#if live(m.p)}<span class="act live">LIVE</span>
                  {:else if playable(m.p)}<span class="act"><Icon name="play" size={13} />From the start</span>
                  {:else if m.p.start > now}<span class="act soon">{clock(m.p.start)} – {clock(m.p.end)}</span>{/if}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      {/each}
    </div>
  {:else}
    <div class="wrap">
      <button class="edge left" onclick={() => scrollBy(-STEP)} aria-label="Earlier"><Icon name="back" size={18} /></button>
      <button class="edge right" onclick={() => scrollBy(STEP)} aria-label="Later"><span class="flip"><Icon name="back" size={18} /></span></button>
      <!-- Scrolls both ways: trackpads and Shift + wheel sideways, the arrow keys once focused, or the buttons. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="grid" bind:this={grid} bind:clientHeight={view} onscroll={() => (top = grid!.scrollTop)} tabindex="0" role="region" aria-label="Programme guide">
        <div class="inner" style:width="calc(var(--ch) + {width}px)" style:padding-bottom="{(rows.length - last) * rowPx}px">
          <div class="ruler">
            <div class="corner">{dayName(day)}</div>
            <div class="ticks" style:width="{width}px">
              {#each ticks as t (t.x)}<span class="tick" class:hour={t.hour} style:left="{t.x}px">{t.label}</span>{/each}
              {#if now >= start && now < end}<span class="nowtag" style:left="{(now - start) * PX}px">{clock(now)}</span>{/if}
            </div>
          </div>
          <div style:height="{first * rowPx}px"></div>
          {#each shown as { r, ps } (r.item.id)}
            <div class="row">
              <button class="ch" onclick={() => onchannel(r.item)} title={r.item.name}>
                <span class="logo">{#if logo(r.item)}<img src={logo(r.item)} alt="" loading="lazy" />{/if}</span>
                <span class="chname">{r.item.name}</span>
              </button>
              <div class="lane" style:width="{width}px">
                {#if !ps}<span class="note">Loading…</span>{:else if !r.programmes?.length}<span class="note">No guide information</span>{/if}
                {#each ps ?? [] as p (p.start)}
                  {@const from = Math.max(p.start, start)}
                  {@const [a, b, c] = parts(p.title)}
                  <button class="prog" class:past={p.end <= now} class:live={live(p)} class:hit={hit(p)} class:dim={!!needle && !hit(p)}
                    style:left="{(from - start) * PX + 1}px" style:width="{Math.max(2, (Math.min(p.end, end) - from) * PX - 2)}px"
                    class:off={!playable(p)} title={`${clock(p.start)}–${clock(p.end)} ${p.title}${p.desc ? `\n${p.desc}` : ''}`}
                    onclick={() => onchannel(r.item, p.start)} ondblclick={() => playable(p) && play(r.item, p)}>
                    <span class="pt">{a}{#if b}<mark>{b}</mark>{/if}{c}</span>
                    <span class="time">{#if p.archive && p.end <= now}<Icon name="play" size={10} />{/if}{clock(p.start)} – {clock(p.end)}</span>
                    {#if live(p)}<span class="progress"><span style:width="{((now - p.start) / (p.end - p.start)) * 100}%"></span></span>{/if}
                  </button>
                {/each}
              </div>
            </div>
          {/each}
          {#if now >= start && now < end}<div class="now" style:left="calc(var(--ch) + {(now - start) * PX}px)"></div>{/if}
        </div>
      </div>
    </div>
  {/if}
</section>

<style>
  .schedule { --ch: 13rem; height: 100%; min-height: 0; display: flex; flex-direction: column; }
  .tools { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1rem; padding: 0.75rem 1rem; border-bottom: 1px solid var(--border); }
  .seg, .days { display: flex; gap: 2px; }
  .seg { padding: 3px; border-radius: 10px; background: var(--surface); }
  .seg button { height: 1.9rem; padding: 0 0.8rem; border-radius: 8px; color: var(--muted); font-weight: 500; }
  .seg .on { background: var(--surface-3); color: var(--text); }
  .count { color: var(--muted); }
  .count b { color: var(--text); font-weight: 600; }
  .days { overflow-x: auto; }
  .days button { flex: none; height: 2rem; padding: 0 0.75rem; border-radius: 999px; color: var(--muted); font-size: 0.85rem; font-weight: 500; }
  .days button:hover { color: var(--text); }
  .days .on { background: var(--accent-soft); color: var(--text); }
  .steps { display: flex; gap: 0.25rem; margin-left: auto; }
  .steps .btn { height: 2rem; padding: 0 0.6rem; gap: 0.3rem; font-size: 0.85rem; }
  .dot { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: var(--live); }
  .flip { display: inline-grid; transform: scaleX(-1); }
  .state { display: grid; place-items: center; gap: 0.75rem; padding: 4rem 1rem; color: var(--muted); text-align: center; }

  .wrap { position: relative; flex: 1; min-height: 0; }
  .grid { position: absolute; inset: 0; overflow: auto; overscroll-behavior-x: contain; }
  .grid:focus-visible { outline-offset: -2px; }
  .inner { position: relative; min-height: 100%; }
  .ruler { position: sticky; top: 0; z-index: 4; display: flex; height: 2.25rem; background: var(--bg); border-bottom: 1px solid var(--border); }
  .corner { position: sticky; left: 0; z-index: 1; flex: none; width: var(--ch); display: flex; align-items: center; padding: 0 1rem; background: var(--bg);
    border-right: 1px solid var(--border); color: var(--faint); font-size: 0.75rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
  .ticks { position: relative; flex: none; }
  .tick { position: absolute; top: 0; height: 100%; display: flex; align-items: center; padding-left: 0.45rem; border-left: 1px solid var(--border);
    color: var(--faint); font-size: 0.75rem; font-variant-numeric: tabular-nums; }
  .tick.hour { color: var(--muted); font-weight: 500; }
  .nowtag { position: absolute; top: 0.45rem; translate: -50% 0; padding: 0.1rem 0.4rem; border-radius: 5px; background: var(--live); color: #fff;
    font-size: 0.7rem; font-weight: 700; font-variant-numeric: tabular-nums; }
  .now { position: absolute; top: 0; bottom: 0; z-index: 2; width: 2px; margin-left: -1px; background: var(--live); pointer-events: none; }

  .row { display: flex; height: 4.25rem; border-bottom: 1px solid var(--border); }
  .ch { position: sticky; left: 0; z-index: 3; flex: none; width: var(--ch); display: flex; align-items: center; gap: 0.65rem; padding: 0 0.75rem 0 1rem;
    background: var(--bg); border-right: 1px solid var(--border); text-align: left; transition: background 0.15s var(--ease); }
  .ch:hover { background: var(--surface); }
  .logo { flex: none; width: 2.25rem; aspect-ratio: 1; display: flex; align-items: center; border-radius: 8px; overflow: hidden; background: var(--surface-2); }
  .logo img { width: 100%; height: auto; flex: none; }
  .chname { min-width: 0; font-weight: 500; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.25; }
  .lane { position: relative; flex: none; }
  .note { position: sticky; left: calc(var(--ch) + 1rem); display: inline-flex; align-items: center; height: 100%; color: var(--faint); font-size: 0.85rem; }
  .prog { position: absolute; top: 0.3rem; bottom: 0.3rem; display: flex; flex-direction: column; justify-content: center; gap: 0.1rem; padding: 0 0.6rem;
    border-radius: 8px; border: 1px solid transparent; background: var(--surface); text-align: left; overflow: hidden; transition: background 0.15s var(--ease); }
  .prog:hover { background: var(--surface-3); }
  .prog.off { cursor: default; }
  .pt { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .time { display: flex; align-items: center; gap: 0.3rem; color: var(--muted); font-size: 0.75rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .prog.past { background: transparent; border-color: var(--border); }
  .prog.past .pt { color: var(--muted); font-weight: 400; }
  .prog.past:hover { background: var(--surface); }
  .prog.live { background: var(--surface-2); }
  .prog.live .pt { font-weight: 600; }
  .prog.dim { opacity: 0.3; }
  .prog.hit { background: var(--accent-soft); border-color: rgb(124 156 255 / 0.5); }
  .prog.hit .pt { color: var(--text); font-weight: 600; }
  .progress { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: var(--surface-3); }
  .progress span { display: block; height: 100%; background: var(--live); }
  mark { background: rgb(124 156 255 / 0.35); color: var(--text); border-radius: 3px; padding: 0 1px; }
  .edge { position: absolute; top: 50%; z-index: 6; translate: 0 -50%; display: grid; place-items: center; width: 2.5rem; height: 2.5rem; border-radius: 50%;
    background: var(--surface-3); color: var(--text); box-shadow: 0 6px 18px rgb(0 0 0 / 0.5); opacity: 0.85; transition: opacity 0.15s var(--ease); }
  .edge:hover { opacity: 1; }
  .edge.left { left: calc(var(--ch) + 0.6rem); }
  .edge.right { right: 0.9rem; }

  .results { flex: 1; min-height: 0; overflow: auto; padding: 0.5rem 1rem 1.5rem; }
  .results h3 { padding: 1rem 0.5rem 0.4rem; color: var(--faint); font-size: 0.75rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
  .res { display: flex; align-items: center; gap: 0.9rem; width: 100%; padding: 0.55rem 0.5rem; border-radius: var(--radius); text-align: left; }
  .res:hover { background: var(--surface); }
  .res.off { cursor: default; }
  .when { flex: none; width: 4.5rem; display: grid; font-variant-numeric: tabular-nums; }
  .when b { font-weight: 500; }
  .when small { color: var(--faint); font-size: 0.75rem; }
  .body { flex: 1; min-width: 0; display: grid; gap: 0.1rem; }
  .name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sub { color: var(--muted); font-size: 0.85rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .act { flex: none; display: inline-flex; align-items: center; gap: 0.35rem; font-size: 0.85rem; font-weight: 500; color: var(--muted); }
  .act.live { color: var(--live); font-size: 0.7rem; font-weight: 700; letter-spacing: 0.05em; }
  .act.soon { color: var(--faint); font-variant-numeric: tabular-nums; }

  @media (max-width: 900px) {
    .schedule { --ch: 4rem; }
    .chname { display: none; }
    .ch { justify-content: center; padding: 0; }
    .tools { padding: 0.6rem 0.75rem; }
    .steps { margin-left: 0; }
    .edge { display: none; }
  }
</style>
