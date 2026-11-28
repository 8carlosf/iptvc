<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Item, Programme } from './lib/core';
  import Icon from './Icon.svelte';

  /** `picked`: a programme's start, shown in full above the list. */
  let { channel, guide, loading, logo, onwatch, onclose, picked = $bindable() }: {
    channel: Item; guide: Programme[]; loading: boolean; logo: string; picked?: number;
    onwatch: (from?: number) => void; onclose: () => void;
  } = $props();

  let now = $state(Date.now() / 1000);
  let list: HTMLOListElement;
  onMount(() => {
    const id = setInterval(() => (now = Date.now() / 1000), 30_000);
    return () => clearInterval(id);
  });

  const time = (s: number) => new Date(s * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const day = (s: number) => {
    const d = new Date(s * 1000), t = new Date();
    const diff = Math.round((new Date(d.toDateString()).getTime() - new Date(t.toDateString()).getTime()) / 864e5);
    return diff === 0 ? 'Today' : diff === -1 ? 'Yesterday' : diff === 1 ? 'Tomorrow'
      : d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });
  };

  const pick = $derived(guide.find((p) => p.start === picked));
  // Bring the picked programme (else the one on air) into view once the guide arrives.
  $effect(() => {
    if (guide.length) void picked, tick().then(() => list?.querySelector('.picked, .now')?.scrollIntoView({ block: 'center' }));
  });
</script>

<section>
  <header>
    <div class="logo">{#if logo}<img src={logo} alt="" />{/if}</div>
    <div class="title">
      <h2>{channel.name}</h2>
      {#if channel.archive}<p><Icon name="history" size={14} /> Catch-up · {channel.archive} days</p>{/if}
    </div>
    <button class="icon-btn close" onclick={onclose} aria-label="Close guide"><Icon name="close" /></button>
  </header>
  {#if pick}
    {@const live = pick.start <= now && now < pick.end}
    <article class="card">
      <p class="when">{day(pick.start)} · {time(pick.start)} – {time(pick.end)}{#if live}<span class="pill">LIVE</span>{/if}</p>
      <h3>{pick.title}</h3>
      {#if live}<span class="progress"><span style:width="{((now - pick.start) / (pick.end - pick.start)) * 100}%"></span></span>{/if}
      {#if pick.desc}<p class="full">{pick.desc}</p>{/if}
      <div class="acts">
        {#if pick.archive}
          <button class="btn live" onclick={() => onwatch(pick.start)}><Icon name="play" size={16} /> Watch now</button>
        {:else}
          <button class="btn live" onclick={() => onwatch()}><span class="dot"></span> Watch live</button>
          <!-- A programme on air is never flagged as archived yet: the channel's catch-up decides. -->
          {#if live && channel.archive}<button class="btn" onclick={() => onwatch(pick.start)}><Icon name="history" size={16} /> From the start</button>{/if}
        {/if}
      </div>
      {#if pick.start > now}<p class="hint">Starts at {time(pick.start)}.</p>
      {:else if !pick.archive && !live}<p class="hint">Not available to catch up.</p>{/if}
    </article>
  {:else}
    <button class="btn live solo" onclick={() => onwatch()}><span class="dot"></span> Watch live</button>
  {/if}

  {#if loading}
    <div class="state"><span class="spinner"></span></div>
  {:else if !guide.length}
    <p class="state">No programme guide for this channel.</p>
  {/if}

  <ol bind:this={list}>
    {#each guide as p, i (p.start)}
      {@const live = p.start <= now && now < p.end}
      {#if i === 0 || day(p.start) !== day(guide[i - 1].start)}<li class="day">{day(p.start)}</li>{/if}
      <li class:now={live} class:past={p.end <= now} class:picked={p.start === picked}>
        <button disabled={!p.archive && !live} title={p.desc || p.title} onclick={() => onwatch(live ? undefined : p.start)}>
          <time>{time(p.start)}</time>
          <span class="body">
            <span class="name">{p.title}</span>
            {#if live}
              {#if p.desc}<span class="desc">{p.desc}</span>{/if}
              <span class="progress"><span style:width="{((now - p.start) / (p.end - p.start)) * 100}%"></span></span>
            {/if}
          </span>
          {#if live}<span class="pill">LIVE</span>
          {:else if p.archive}<span class="replay"><Icon name="play" size={14} /></span>{/if}
        </button>
      </li>
    {/each}
  </ol>
</section>

<style>
  section { display: flex; flex-direction: column; min-height: 0; height: 100%; }
  header { display: flex; align-items: center; gap: 0.85rem; padding: 1.25rem 1.25rem 0.75rem; }
  .logo { flex: none; width: 3.5rem; aspect-ratio: 1; display: flex; align-items: center; border-radius: 12px; overflow: hidden; background: var(--surface-2); }
  .logo img { width: 100%; height: auto; flex: none; }
  .title { flex: 1; min-width: 0; }
  h2 { font-size: 1.1rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .title p { display: flex; align-items: center; gap: 0.3rem; color: var(--muted); font-size: 0.85rem; margin-top: 0.15rem; }
  .close { display: none; }
  .live { height: 2.5rem; background: var(--text); color: var(--bg); }
  .solo { margin: 0 1.25rem 0.75rem; }
  .card { display: grid; gap: 0.5rem; margin: 0 1.25rem 0.75rem; padding: 1rem; border-radius: var(--radius); background: var(--surface-2); max-height: 55%; overflow: auto; }
  .when { display: flex; align-items: center; gap: 0.6rem; color: var(--muted); font-size: 0.85rem; font-variant-numeric: tabular-nums; }
  .card h3 { font-size: 1.05rem; font-weight: 600; }
  .full { color: var(--muted); font-size: 0.9rem; line-height: 1.45; white-space: pre-line; }
  .acts { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.25rem; }
  .acts .btn { flex: 1; height: 2.5rem; }
  .hint { color: var(--faint); font-size: 0.85rem; }
  .picked button { box-shadow: inset 0 0 0 1px rgb(124 156 255 / 0.5); }
  .live:hover { background: #fff !important; }
  .dot { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: var(--live); box-shadow: 0 0 0 3px rgb(240 72 72 / 0.25); }
  .state { display: grid; place-items: center; padding: 2rem 1.25rem; color: var(--muted); text-align: center; }

  ol { flex: 1; overflow: auto; padding: 0 0.75rem 1.25rem; }
  .day { position: sticky; top: 0; z-index: 1; padding: 0.9rem 0.5rem 0.4rem; background: var(--surface); color: var(--faint);
    font-size: 0.75rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
  li button { display: flex; align-items: flex-start; gap: 0.85rem; width: 100%; padding: 0.6rem 0.5rem; border-radius: 8px; text-align: left;
    transition: background 0.15s var(--ease); }
  li button:hover:not(:disabled) { background: var(--surface-2); }
  li button:disabled { cursor: default; }
  time { flex: none; width: 2.9rem; color: var(--muted); font-variant-numeric: tabular-nums; font-size: 0.85rem; padding-top: 0.05rem; }
  .body { flex: 1; min-width: 0; display: grid; gap: 0.35rem; }
  .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .past .name, .past time { color: var(--muted); }
  li:not(.past):not(.now) button:disabled .name { color: var(--muted); }
  .desc { color: var(--muted); font-size: 0.85rem; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .now button { background: var(--surface-2); }
  .now .name { font-weight: 600; }
  .progress { height: 3px; border-radius: 3px; background: var(--surface-3); overflow: hidden; }
  .progress span { display: block; height: 100%; background: var(--live); }
  .pill { flex: none; font-size: 0.68rem; font-weight: 700; letter-spacing: 0.05em; color: var(--live); padding-top: 0.15rem; }
  .replay { flex: none; color: var(--faint); opacity: 0; transition: opacity 0.15s var(--ease); padding-top: 0.1rem; }
  li button:hover .replay { opacity: 1; color: var(--text); }

  @media (max-width: 900px) { .close { display: inline-grid; } }
</style>
