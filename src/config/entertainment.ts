// Options for the Entertainment list: what kind of thing it is, where to find it, and
// what it feels like. It's one list shown as three pages (Watch, Read, Listen); the kind
// decides the page. Entertainment is its own list (WatchItem in
// src/api/client.ts), never a task.

export const MEDIA_KINDS = [
  { id: "movie", shelf: "watch", label: "Movie", plural: "Movies", doneLabel: "Watched" },
  { id: "tv", shelf: "watch", label: "TV show", plural: "TV shows", doneLabel: "Watched" },
  { id: "video", shelf: "watch", label: "Video", plural: "Videos", doneLabel: "Watched" },
  { id: "book", shelf: "read", label: "Book", plural: "Books", doneLabel: "Read" },
  { id: "article", shelf: "read", label: "Article or paper", plural: "Articles & papers", doneLabel: "Read" },
  { id: "podcast", shelf: "listen", label: "Podcast", plural: "Podcasts", doneLabel: "Listened" },
  { id: "episode", shelf: "listen", label: "Episode", plural: "Episodes", doneLabel: "Listened" },
] as const;

export type Shelf = (typeof MEDIA_KINDS)[number]["shelf"];

export type MediaKind = (typeof MEDIA_KINDS)[number]["id"];

export const isMediaKind = (value: unknown): value is MediaKind =>
  MEDIA_KINDS.some((k) => k.id === value);

export const mediaKind = (id: MediaKind | null | undefined) => MEDIA_KINDS.find((k) => k.id === id);

// The three pages. linkKind is what a pasted link becomes there, unless the site says
// otherwise. newKind is what the Type box starts on; null asks.
export const SHELVES: Record<
  Shelf,
  { title: string; path: string; newKind: MediaKind | null; linkKind: MediaKind; add: string; search: string; empty: string }
> = {
  watch: {
    title: "Watch",
    path: "/entertainment/watch",
    newKind: null,
    linkKind: "video",
    add: "Add a movie or show, or paste a video link...",
    search: 'Search, like "light netflix"',
    empty: "Add a movie, a show or a YouTube link above.",
  },
  read: {
    title: "Read",
    path: "/entertainment/read",
    newKind: "book",
    linkKind: "article",
    add: "Add a book, or paste a link to an article...",
    search: 'Search, like "gripping kindle"',
    empty: "Add a book, or paste a link to an article or paper above.",
  },
  listen: {
    title: "Listen",
    path: "/entertainment/listen",
    newKind: "podcast",
    linkKind: "episode",
    add: "Add a podcast, or paste an episode link...",
    search: 'Search, like "funny spotify"',
    empty: "Add a podcast, or paste a link to one episode above.",
  },
};

export const kindsOn = (shelf: Shelf) => MEDIA_KINDS.filter((k) => k.shelf === shelf);

// Something with no type yet waits on Watch until someone says what it is.
export const shelfOf = (kind: MediaKind | null | undefined): Shelf => mediaKind(kind)?.shelf ?? "watch";

const SCREEN_PLATFORMS = [
  "Netflix",
  "HBO Max",
  "Apple TV+",
  "Prime Video",
  "Hulu",
  "Disney+",
  "Peacock",
  "Paramount+",
  "YouTube",
  "In theaters",
  "Rent or buy",
];

// Where each kind can be found, in the order they're offered. No platform means unknown.
export const PLATFORMS: Record<MediaKind, string[]> = {
  movie: SCREEN_PLATFORMS,
  tv: SCREEN_PLATFORMS.filter((p) => p !== "In theaters"),
  video: ["YouTube", "Online"],
  book: ["Kindle", "Audible", "Library", "Own it", "Buy it"],
  article: ["Online", "Print"],
  podcast: ["Spotify", "Apple Podcasts", "YouTube"],
  episode: ["Spotify", "Apple Podcasts", "YouTube", "Online"],
};

export const ALL_PLATFORMS = [...new Set(Object.values(PLATFORMS).flat())];

export const platformsFor = (kind: MediaKind | null | undefined) => (kind ? PLATFORMS[kind] : ALL_PLATFORMS);

export const UNKNOWN_PLATFORM = "Unknown";

// ─── Links ─────────────────────────────────────────────────────────────────

const hostOf = (link: string) => new URL(link).hostname.replace(/^(www|m|music)\./, "");

// The video's id, from any of the ways YouTube writes a link.
export const youtubeId = (link: string) => {
  const url = new URL(link);
  const host = hostOf(link);
  const id =
    host === "youtu.be"
      ? url.pathname.split("/")[1]
      : host === "youtube.com"
        ? (url.searchParams.get("v") ?? url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1])
        : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
};

const STREAMING: [string, string][] = [
  ["netflix.com", "Netflix"],
  ["hbomax.com", "HBO Max"],
  ["max.com", "HBO Max"],
  ["tv.apple.com", "Apple TV+"],
  ["primevideo.com", "Prime Video"],
  ["hulu.com", "Hulu"],
  ["disneyplus.com", "Disney+"],
  ["peacocktv.com", "Peacock"],
  ["paramountplus.com", "Paramount+"],
];
const streamingOn = (link: string) => {
  const host = hostOf(link);
  return STREAMING.find(([domain]) => host === domain || host.endsWith(`.${domain}`))?.[1] ?? null;
};

// What the site itself tells us. null means it could be a few things, so the page it was
// pasted on decides; "unsure" is a streaming service, where it's a movie or a show.
export const linkKind = (link: string): MediaKind | "unsure" | null => {
  const url = new URL(link);
  const host = hostOf(link);
  if (host === "podcasts.apple.com") return url.searchParams.has("i") ? "episode" : "podcast";
  if (host === "open.spotify.com") {
    if (/\/episode\//.test(url.pathname)) return "episode";
    if (/\/show\//.test(url.pathname)) return "podcast";
  }
  return streamingOn(link) ? "unsure" : null;
};

export const linkPlatform = (link: string): string => {
  const host = hostOf(link);
  if (host === "youtube.com" || host === "youtu.be") return "YouTube";
  if (host === "podcasts.apple.com") return "Apple Podcasts";
  if (host === "open.spotify.com") return "Spotify";
  return streamingOn(link) ?? "Online";
};

// What you're in the mood for. Kept short so it's quick to tag.
export const VIBES = [
  "Light",
  "Funny",
  "Feel-good",
  "Gripping",
  "Dark",
  "Thought-provoking",
  "True story",
  "Date night",
  "Family",
  "Background",
] as const;

export type Vibe = (typeof VIBES)[number];

export const isVibe = (value: unknown): value is Vibe => VIBES.includes(value as Vibe);

// Posters only come from the search sources (lib/mediaSearch.ts) and YouTube links.
const IMAGE_HOSTS = [
  "static.tvmaze.com",
  "image.tmdb.org",
  "covers.openlibrary.org",
  "i.ytimg.com", // YouTube stills, from a pasted link (lib/mediaLink.ts)
];

export const isPosterUrl = (value: unknown): value is string => {
  if (typeof value !== "string" || value.length > 500) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      (IMAGE_HOSTS.includes(url.hostname) || url.hostname.endsWith(".mzstatic.com")) // iTunes artwork
    );
  } catch {
    return false;
  }
};
