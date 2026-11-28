// An M3U playlist (live channels only), with an optional XMLTV guide matched by each channel's tvg-id.
import { core, type Item, type Kind } from './core';
import type { Provider } from './provider';

export class M3u implements Provider {
  readonly kinds: Kind[] = ['live'];
  private guide: Promise<unknown> = Promise.resolve();

  /** `url`, `guideUrl`: an address, or a file picked on this device. */
  constructor(readonly url: string | File, readonly guideUrl: string | File = '', private username = '', private password = '') {}

  /** The panel convention for M3U accounts: username/password as query parameters. */
  private withAccount(url: string) {
    if (!this.username && !this.password) return url;
    const u = new URL(url);
    if (this.username) u.searchParams.set('username', this.username);
    if (this.password) u.searchParams.set('password', this.password);
    return u.href;
  }

  async auth() {
    let text: string;
    if (this.url instanceof File) text = await this.url.text();
    else {
      const r = await fetch(this.withAccount(this.url));
      if (!r.ok) throw new Error(`Playlist: HTTP ${r.status}`);
      text = await r.text();
    }
    if (!core.loadM3u(text)) throw new Error('No channels found in this playlist');
    // The guide can be large; channels show at once and guides fill in when it's ready.
    const g = this.guideUrl;
    if (g) this.guide = loadGuide(g instanceof File ? g : this.withAccount(g)).catch((e) => console.warn('Guide:', e));
  }

  categories = async () => core.categories('live').map((c) => ({ category_id: c.id, category_name: c.id }));
  load = async () => 0; // auth already loaded the playlist
  epg = async (item: Item) => { await this.guide; return item.ext ? core.guide(item.ext) : []; };
  image = (url: string) => url;
  // On an https page, http:// is blocked; try the same address over https (as Chrome already does for video).
  live = (item: Item) => (location.protocol === 'https:' ? item.url.replace(/^http:/, 'https:') : item.url);
}

/** Fetches an XMLTV guide (plain or gzipped, told apart by its first bytes) into the Rust core. */
async function loadGuide(from: string | File) {
  let bytes: Uint8Array<ArrayBuffer>;
  if (from instanceof File) bytes = new Uint8Array(await from.arrayBuffer());
  else {
    const r = await fetch(from);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    bytes = new Uint8Array(await r.arrayBuffer());
  }
  if (bytes[0] === 0x1f && bytes[1] === 0x8b)
    bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  core.loadXmltv(new TextDecoder().decode(bytes));
}
