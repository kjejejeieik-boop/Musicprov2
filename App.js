import { useState, useEffect, useRef, useCallback } from "react";

// ─── Jamendo Free Music API ───────────────────────────────────────────────────
const JAMENDO_CLIENT_ID = "b6747d04"; // public demo key
const JAMENDO_BASE = "https://api.jamendo.com/v3.0";

const MOODS = [
  { label: "Happy", icon: "😊", tag: "happy" },
  { label: "Sad", icon: "😢", tag: "melancholic" },
  { label: "Focus", icon: "🧠", tag: "ambient" },
  { label: "Gym", icon: "💪", tag: "energetic" },
  { label: "Chill", icon: "🌊", tag: "chillout" },
  { label: "Party", icon: "🎉", tag: "dance" },
];

const EQ_PRESETS = {
  Flat: [0, 0, 0, 0, 0],
  "Bass Boost": [6, 4, 2, 0, 0],
  Vocal: [-2, 0, 4, 4, 2],
  Treble: [0, 0, 0, 4, 6],
  Electronic: [4, 2, 0, 2, 4],
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmt = (s) => {
  if (!s && s !== 0) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
};

const gradients = [
  "from-violet-900 via-purple-900 to-slate-900",
  "from-rose-900 via-pink-900 to-slate-900",
  "from-cyan-900 via-teal-900 to-slate-900",
  "from-amber-900 via-orange-900 to-slate-900",
  "from-emerald-900 via-green-900 to-slate-900",
  "from-indigo-900 via-blue-900 to-slate-900",
];

const glowColors = [
  "shadow-violet-500/40",
  "shadow-rose-500/40",
  "shadow-cyan-500/40",
  "shadow-amber-500/40",
  "shadow-emerald-500/40",
  "shadow-indigo-500/40",
];

// ─── Main App ─────────────────────────────────────────────────────────────────
export default function App() {
  // Screens: home | player | search | library | settings | queue | lyrics | equalizer
  const [screen, setScreen] = useState("home");
  const [songs, setSongs] = useState([]);
  const [queue, setQueue] = useState([]);
  const [queueIdx, setQueueIdx] = useState(0);
  const [trending, setTrending] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [favorites, setFavorites] = useState([]);
  const [playlists, setPlaylists] = useState([{ id: 1, name: "My Playlist", songs: [] }]);
  const [history, setHistory] = useState([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState("none"); // none | one | all
  const [bgIdx, setBgIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [lyrics, setLyrics] = useState("");
  const [sleepTimer, setSleepTimer] = useState(null);
  const [sleepMinutes, setSleepMinutes] = useState(30);
  const [crossfade, setCrossfade] = useState(false);
  const [eqPreset, setEqPreset] = useState("Flat");
  const [theme, setTheme] = useState("dark");
  const [miniPlayer, setMiniPlayer] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [showAddToPlaylist, setShowAddToPlaylist] = useState(false);
  const [moodSongs, setMoodSongs] = useState([]);
  const [activeMood, setActiveMood] = useState(null);
  const [toast, setToast] = useState(null);

  const audioRef = useRef(null);
  const progressRef = useRef(null);
  const analyserRef = useRef(null);
  const animFrameRef = useRef(null);
  const canvasRef = useRef(null);
  const sleepRef = useRef(null);

  const currentSong = queue[queueIdx] || null;

  // ── Toast ────────────────────────────────────────────────────────────────────
  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  // ── Fetch songs from Jamendo ─────────────────────────────────────────────────
  const fetchSongs = useCallback(async (tags = "", limit = 20) => {
    try {
      const url = `${JAMENDO_BASE}/tracks/?client_id=${JAMENDO_CLIENT_ID}&format=json&limit=${limit}&include=musicinfo&audioformat=mp32&tags=${tags}&boost=popularity_total&order=popularity_total_desc`;
      const res = await fetch(url);
      const data = await res.json();
      return (data.results || []).map((t) => ({
        id: t.id,
        title: t.name,
        artist: t.artist_name,
        album: t.album_name,
        cover: t.album_image || `https://picsum.photos/seed/${t.id}/400/400`,
        audio: t.audio,
        duration: t.duration,
      }));
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [home, trend] = await Promise.all([fetchSongs("", 20), fetchSongs("pop", 10)]);
      setSongs(home);
      setTrending(trend);
      if (home.length) {
        setQueue(home);
        setQueueIdx(0);
      }
      setLoading(false);
    })();
  }, [fetchSongs]);

  // ── Audio setup ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentSong) return;
    audio.src = currentSong.audio;
    audio.volume = volume;
    if (isPlaying) audio.play().catch(() => {});
  }, [currentSong]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
  }, [volume]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => setProgress(audio.currentTime);
    const onDur = () => setDuration(audio.duration || 0);
    const onEnd = () => handleNext();
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onDur);
    audio.addEventListener("ended", onEnd);
    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onDur);
      audio.removeEventListener("ended", onEnd);
    };
  }, [queueIdx, shuffle, repeat, queue]);

  // ── Visualizer ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const draw = () => {
      animFrameRef.current = requestAnimationFrame(draw);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!isPlaying) return;
      const bars = 32;
      const w = canvas.width / bars;
      for (let i = 0; i < bars; i++) {
        const h = Math.random() * 40 + 5;
        const hue = 260 + i * 3;
        ctx.fillStyle = `hsla(${hue}, 80%, 65%, 0.85)`;
        ctx.beginPath();
        ctx.roundRect(i * w + 1, canvas.height - h, w - 2, h, 3);
        ctx.fill();
      }
    };
    draw();
    return () => cancelAnimationFrame(animFrameRef.current);
  }, [isPlaying]);

  // ── Play / Pause ─────────────────────────────────────────────────────────────
  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) { audio.pause(); setIsPlaying(false); }
    else { audio.play().catch(() => {}); setIsPlaying(true); setBgIdx((i) => (i + 1) % gradients.length); }
  };

  const handleNext = () => {
    setHistory((h) => currentSong ? [currentSong, ...h.slice(0, 19)] : h);
    if (repeat === "one") { audioRef.current?.play(); return; }
    if (shuffle) {
      const idx = Math.floor(Math.random() * queue.length);
      setQueueIdx(idx);
    } else {
      setQueueIdx((i) => (i + 1) % queue.length);
    }
    setIsPlaying(true);
    setTimeout(() => audioRef.current?.play().catch(() => {}), 100);
  };

  const handlePrev = () => {
    if (progress > 3) { audioRef.current.currentTime = 0; return; }
    setQueueIdx((i) => (i - 1 + queue.length) % queue.length);
    setIsPlaying(true);
    setTimeout(() => audioRef.current?.play().catch(() => {}), 100);
  };

  const playSong = (song, list) => {
    const newQueue = list || queue;
    const idx = newQueue.findIndex((s) => s.id === song.id);
    setQueue(newQueue);
    setQueueIdx(idx >= 0 ? idx : 0);
    setIsPlaying(true);
    setBgIdx((i) => (i + 1) % gradients.length);
    setTimeout(() => audioRef.current?.play().catch(() => {}), 100);
    setScreen("player");
  };

  // ── Seek ─────────────────────────────────────────────────────────────────────
  const handleSeek = (e) => {
    const rect = progressRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
    const pct = Math.max(0, Math.min(1, x / rect.width));
    const t = pct * duration;
    if (audioRef.current) audioRef.current.currentTime = t;
    setProgress(t);
  };

  // ── Favorite ─────────────────────────────────────────────────────────────────
  const toggleFav = (song) => {
    setFavorites((f) =>
      f.find((s) => s.id === song.id) ? f.filter((s) => s.id !== song.id) : [song, ...f]
    );
  };
  const isFav = (song) => song && favorites.some((s) => s.id === song.id);

  // ── Search ───────────────────────────────────────────────────────────────────
  const handleSearch = async (q) => {
    setSearchQuery(q);
    if (!q.trim()) { setSearchResults([]); return; }
    const url = `${JAMENDO_BASE}/tracks/?client_id=${JAMENDO_CLIENT_ID}&format=json&limit=20&include=musicinfo&audioformat=mp32&search=${encodeURIComponent(q)}&order=popularity_total_desc`;
    try {
      const res = await fetch(url);
      const data = await res.json();
      setSearchResults((data.results || []).map((t) => ({
        id: t.id, title: t.name, artist: t.artist_name, album: t.album_name,
        cover: t.album_image || `https://picsum.photos/seed/${t.id}/400/400`,
        audio: t.audio, duration: t.duration,
      })));
    } catch {}
  };

  // ── Mood ─────────────────────────────────────────────────────────────────────
  const loadMood = async (mood) => {
    setActiveMood(mood.label);
    setAiLoading(true);
    const tracks = await fetchSongs(mood.tag, 15);
    setMoodSongs(tracks);
    setAiLoading(false);
    showToast(`🎵 ${mood.label} playlist loaded!`);
  };

  // ── AI Lyrics ────────────────────────────────────────────────────────────────
  const fetchLyrics = async () => {
    if (!currentSong) return;
    setLyrics("Generating lyrics with AI...");
    setScreen("lyrics");
    try {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          messages: [{
            role: "user",
            content: `Write beautiful, evocative placeholder lyrics for a song called "${currentSong.title}" by ${currentSong.artist}. Make 3 verses and a chorus. Format with [Verse 1], [Chorus], etc labels.`
          }]
        })
      });
      const data = await response.json();
      setLyrics(data.content?.[0]?.text || "Lyrics not available.");
    } catch {
      setLyrics("Could not load lyrics. Please try again.");
    }
  };

  // ── Sleep Timer ──────────────────────────────────────────────────────────────
  const startSleep = () => {
    if (sleepRef.current) clearTimeout(sleepRef.current);
    sleepRef.current = setTimeout(() => {
      audioRef.current?.pause();
      setIsPlaying(false);
      setSleepTimer(null);
      showToast("😴 Sleep timer ended. Goodnight!");
    }, sleepMinutes * 60000);
    setSleepTimer(sleepMinutes);
    showToast(`⏰ Sleep timer set for ${sleepMinutes} min`);
  };

  // ── Playlist ─────────────────────────────────────────────────────────────────
  const createPlaylist = () => {
    if (!newPlaylistName.trim()) return;
    setPlaylists((p) => [...p, { id: Date.now(), name: newPlaylistName, songs: [] }]);
    setNewPlaylistName("");
    showToast("✅ Playlist created!");
  };

  const addToPlaylist = (plId, song) => {
    setPlaylists((p) =>
      p.map((pl) =>
        pl.id === plId && !pl.songs.find((s) => s.id === song.id)
          ? { ...pl, songs: [song, ...pl.songs] }
          : pl
      )
    );
    setShowAddToPlaylist(false);
    showToast("✅ Added to playlist!");
  };

  const pct = duration ? (progress / duration) * 100 : 0;

  // ─────────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <div className={`min-h-screen bg-slate-950 text-white font-sans select-none overflow-hidden relative`}
      style={{ fontFamily: "'Segoe UI', system-ui, sans-serif" }}>

      {/* Global background gradient */}
      <div className={`fixed inset-0 bg-gradient-to-br ${gradients[bgIdx]} opacity-40 transition-all duration-1000`} />
      <div className="fixed inset-0 bg-slate-950/60" />

      {/* Noise texture overlay */}
      <div className="fixed inset-0 opacity-5" style={{
        backgroundImage: "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E\")"
      }} />

      <audio ref={audioRef} />

      {/* ── Toast ── */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-white/10 backdrop-blur-xl border border-white/20 rounded-full px-5 py-2 text-sm font-medium shadow-2xl animate-bounce">
          {toast}
        </div>
      )}

      {/* ── Content ── */}
      <div className="relative z-10 flex flex-col h-screen max-w-md mx-auto">

        {/* ══ SCREENS ══════════════════════════════════════════════════════════ */}
        <div className="flex-1 overflow-y-auto pb-24">

          {/* HOME */}
          {screen === "home" && (
            <div className="p-5">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <p className="text-xs text-white/50 tracking-widest uppercase">Good vibes</p>
                  <h1 className="text-2xl font-bold bg-gradient-to-r from-violet-400 to-pink-400 bg-clip-text text-transparent">
                    What's playing? 🎵
                  </h1>
                </div>
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-pink-500 flex items-center justify-center text-lg cursor-pointer" onClick={() => setScreen("settings")}>
                  👤
                </div>
              </div>

              {/* Mood pills */}
              <div className="mb-6">
                <p className="text-xs text-white/50 uppercase tracking-widest mb-3">AI Mood Playlists</p>
                <div className="flex gap-2 overflow-x-auto pb-2">
                  {MOODS.map((m) => (
                    <button key={m.label}
                      onClick={() => loadMood(m)}
                      className={`flex-none flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium transition-all duration-300 ${activeMood === m.label
                        ? "bg-gradient-to-r from-violet-500 to-pink-500 shadow-lg shadow-violet-500/40"
                        : "bg-white/10 hover:bg-white/20"}`}>
                      <span>{m.icon}</span> {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Mood songs */}
              {moodSongs.length > 0 && (
                <div className="mb-6">
                  <p className="text-xs text-white/50 uppercase tracking-widest mb-3">{activeMood} vibes</p>
                  {aiLoading
                    ? <div className="text-center py-4 text-white/50">Loading mood tracks... 🎧</div>
                    : moodSongs.map((s) => <SongRow key={s.id} song={s} onPlay={() => playSong(s, moodSongs)} onFav={() => toggleFav(s)} faved={isFav(s)} />)
                  }
                </div>
              )}

              {/* Recently played */}
              {history.length > 0 && (
                <div className="mb-6">
                  <p className="text-xs text-white/50 uppercase tracking-widest mb-3">Recently Played</p>
                  <div className="flex gap-3 overflow-x-auto pb-2">
                    {history.slice(0, 8).map((s) => (
                      <AlbumCard key={s.id + Math.random()} song={s} onClick={() => playSong(s, history)} />
                    ))}
                  </div>
                </div>
              )}

              {/* Trending */}
              <div className="mb-6">
                <p className="text-xs text-white/50 uppercase tracking-widest mb-3">🔥 Trending</p>
                <div className="flex gap-3 overflow-x-auto pb-2">
                  {trending.map((s) => <AlbumCard key={s.id} song={s} onClick={() => playSong(s, trending)} />)}
                </div>
              </div>

              {/* All songs */}
              <div>
                <p className="text-xs text-white/50 uppercase tracking-widest mb-3">Discover</p>
                {loading
                  ? <div className="text-center py-8 text-white/50">Loading tracks... 🎵</div>
                  : songs.map((s) => (
                    <SongRow key={s.id} song={s}
                      onPlay={() => playSong(s, songs)}
                      onFav={() => toggleFav(s)}
                      faved={isFav(s)}
                      isPlaying={isPlaying && currentSong?.id === s.id}
                    />
                  ))
                }
              </div>
            </div>
          )}

          {/* PLAYER */}
          {screen === "player" && currentSong && (
            <div className="flex flex-col items-center px-6 pt-10 pb-4">
              {/* Back + Queue */}
              <div className="w-full flex justify-between items-center mb-8">
                <button onClick={() => setScreen("home")} className="text-white/60 hover:text-white text-2xl">‹</button>
                <div>
                  <p className="text-xs text-white/50 tracking-widest text-center">NOW PLAYING</p>
                </div>
                <button onClick={() => setScreen("queue")} className="text-white/60 hover:text-white text-xl">☰</button>
              </div>

              {/* Album Art */}
              <div className={`relative mb-8 rounded-3xl overflow-hidden shadow-2xl ${glowColors[bgIdx]} shadow-2xl transition-all duration-700`}
                style={{ width: 260, height: 260 }}>
                <img
                  src={currentSong.cover}
                  alt={currentSong.title}
                  className={`w-full h-full object-cover transition-all duration-500 ${isPlaying ? "scale-110" : "scale-100"}`}
                  style={{ animation: isPlaying ? "spin 20s linear infinite" : "none" }}
                />
                {/* Vinyl ring */}
                <div className="absolute inset-0 rounded-3xl border-4 border-white/10" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-16 h-16 rounded-full bg-slate-950/80 backdrop-blur flex items-center justify-center shadow-inner">
                    <div className="w-4 h-4 rounded-full bg-white/20" />
                  </div>
                </div>
              </div>

              {/* Title */}
              <div className="w-full flex items-start justify-between mb-1">
                <div className="flex-1 min-w-0 pr-3">
                  <h2 className="text-xl font-bold truncate">{currentSong.title}</h2>
                  <p className="text-white/50 text-sm truncate">{currentSong.artist}</p>
                </div>
                <div className="flex gap-3">
                  <button onClick={() => toggleFav(currentSong)} className={`text-2xl transition-all ${isFav(currentSong) ? "text-pink-400 scale-125" : "text-white/40"}`}>
                    {isFav(currentSong) ? "♥" : "♡"}
                  </button>
                  <button onClick={() => setShowAddToPlaylist(true)} className="text-white/40 hover:text-white text-lg">＋</button>
                </div>
              </div>

              {/* Waveform visualizer */}
              <canvas ref={canvasRef} width={300} height={50} className="w-full mb-2 opacity-70" />

              {/* Progress bar */}
              <div className="w-full mb-2">
                <div ref={progressRef}
                  className="w-full h-1.5 bg-white/10 rounded-full cursor-pointer relative group"
                  onClick={handleSeek}
                  onTouchStart={handleSeek}>
                  <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-pink-500 transition-all duration-100 relative"
                    style={{ width: `${pct}%` }}>
                    <div className="absolute right-0 top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-lg opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                </div>
                <div className="flex justify-between text-xs text-white/40 mt-1">
                  <span>{fmt(progress)}</span>
                  <span>{fmt(duration || currentSong.duration)}</span>
                </div>
              </div>

              {/* Controls */}
              <div className="flex items-center justify-between w-full mb-6">
                <button onClick={() => setShuffle(!shuffle)}
                  className={`text-xl transition-colors ${shuffle ? "text-violet-400" : "text-white/40"}`}>⇄</button>
                <button onClick={handlePrev} className="text-3xl text-white/80 hover:text-white transition-colors">⏮</button>
                <button onClick={togglePlay}
                  className="w-16 h-16 rounded-full bg-gradient-to-br from-violet-500 to-pink-500 flex items-center justify-center text-2xl shadow-2xl shadow-violet-500/50 active:scale-95 transition-transform">
                  {isPlaying ? "⏸" : "▶"}
                </button>
                <button onClick={handleNext} className="text-3xl text-white/80 hover:text-white transition-colors">⏭</button>
                <button onClick={() => setRepeat(r => r === "none" ? "all" : r === "all" ? "one" : "none")}
                  className={`text-xl transition-colors ${repeat !== "none" ? "text-violet-400" : "text-white/40"}`}>
                  {repeat === "one" ? "🔂" : "🔁"}
                </button>
              </div>

              {/* Volume */}
              <div className="w-full flex items-center gap-3 mb-4">
                <span className="text-white/40 text-sm">🔈</span>
                <input type="range" min={0} max={1} step={0.01} value={volume}
                  onChange={(e) => setVolume(parseFloat(e.target.value))}
                  className="flex-1 h-1 accent-violet-500 cursor-pointer" />
                <span className="text-white/40 text-sm">🔊</span>
              </div>

              {/* Extra buttons */}
              <div className="flex gap-4 w-full justify-center">
                <button onClick={fetchLyrics}
                  className="flex-1 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-white/60 transition-colors border border-white/10">
                  🎤 Lyrics
                </button>
                <button onClick={() => setScreen("equalizer")}
                  className="flex-1 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-white/60 transition-colors border border-white/10">
                  🎛 Equalizer
                </button>
                <button onClick={() => setScreen("queue")}
                  className="flex-1 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-white/60 transition-colors border border-white/10">
                  ☰ Queue
                </button>
              </div>
            </div>
          )}

          {/* SEARCH */}
          {screen === "search" && (
            <div className="p-5">
              <h2 className="text-xl font-bold mb-5">🔍 Search</h2>
              <div className="relative mb-5">
                <input
                  value={searchQuery}
                  onChange={(e) => handleSearch(e.target.value)}
                  placeholder="Songs, artists, albums..."
                  className="w-full bg-white/10 backdrop-blur border border-white/10 rounded-2xl px-5 py-3 text-sm placeholder-white/30 focus:outline-none focus:border-violet-500/50 transition-colors"
                />
                {searchQuery && (
                  <button onClick={() => { setSearchQuery(""); setSearchResults([]); }}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-white/40">✕</button>
                )}
              </div>
              {searchResults.length > 0
                ? searchResults.map((s) => (
                  <SongRow key={s.id} song={s}
                    onPlay={() => playSong(s, searchResults)}
                    onFav={() => toggleFav(s)}
                    faved={isFav(s)}
                    isPlaying={isPlaying && currentSong?.id === s.id}
                  />
                ))
                : !searchQuery && (
                  <div className="text-center py-12 text-white/30">
                    <div className="text-5xl mb-3">🎵</div>
                    <p>Search millions of free tracks</p>
                  </div>
                )
              }
            </div>
          )}

          {/* LIBRARY */}
          {screen === "library" && (
            <div className="p-5">
              <h2 className="text-xl font-bold mb-5">📚 Library</h2>

              {/* Favorites */}
              <div className="mb-6">
                <p className="text-xs text-white/50 uppercase tracking-widest mb-3">❤️ Favorites ({favorites.length})</p>
                {favorites.length === 0
                  ? <p className="text-white/30 text-sm">No favorites yet. Heart a song!</p>
                  : favorites.map((s) => (
                    <SongRow key={s.id} song={s} onPlay={() => playSong(s, favorites)} onFav={() => toggleFav(s)} faved={true} isPlaying={isPlaying && currentSong?.id === s.id} />
                  ))
                }
              </div>

              {/* Playlists */}
              <div className="mb-6">
                <p className="text-xs text-white/50 uppercase tracking-widest mb-3">📋 Playlists</p>
                <div className="flex gap-2 mb-3">
                  <input
                    value={newPlaylistName}
                    onChange={(e) => setNewPlaylistName(e.target.value)}
                    placeholder="New playlist name..."
                    className="flex-1 bg-white/10 border border-white/10 rounded-xl px-3 py-2 text-sm placeholder-white/30 focus:outline-none focus:border-violet-500/50"
                  />
                  <button onClick={createPlaylist}
                    className="px-4 py-2 bg-gradient-to-r from-violet-500 to-pink-500 rounded-xl text-sm font-medium">
                    Create
                  </button>
                </div>
                {playlists.map((pl) => (
                  <div key={pl.id} className="mb-4">
                    <div className="flex items-center justify-between mb-2">
                      <p className="font-medium text-sm">{pl.name} <span className="text-white/40">({pl.songs.length})</span></p>
                      <button onClick={() => setPlaylists((p) => p.filter((x) => x.id !== pl.id))}
                        className="text-white/30 hover:text-red-400 text-xs">Delete</button>
                    </div>
                    {pl.songs.map((s) => (
                      <SongRow key={s.id} song={s} onPlay={() => playSong(s, pl.songs)} onFav={() => toggleFav(s)} faved={isFav(s)} />
                    ))}
                  </div>
                ))}
              </div>

              {/* History */}
              <div>
                <p className="text-xs text-white/50 uppercase tracking-widest mb-3">🕐 Recently Played</p>
                {history.length === 0
                  ? <p className="text-white/30 text-sm">Play some songs first!</p>
                  : history.map((s, i) => (
                    <SongRow key={s.id + i} song={s} onPlay={() => playSong(s, history)} onFav={() => toggleFav(s)} faved={isFav(s)} />
                  ))
                }
              </div>
            </div>
          )}

          {/* SETTINGS */}
          {screen === "settings" && (
            <div className="p-5">
              <button onClick={() => setScreen("home")} className="text-white/60 mb-4 text-2xl">‹</button>
              <h2 className="text-xl font-bold mb-6">⚙️ Settings</h2>

              <SettingRow label="🌙 Dark Theme" value={theme === "dark"} onToggle={() => setTheme(t => t === "dark" ? "light" : "dark")} />
              <SettingRow label="🔀 Shuffle" value={shuffle} onToggle={() => setShuffle(!shuffle)} />
              <SettingRow label="↩️ Crossfade" value={crossfade} onToggle={() => setCrossfade(!crossfade)} />

              <div className="mt-6 mb-3">
                <p className="text-xs text-white/50 uppercase tracking-widest mb-3">⏰ Sleep Timer</p>
                <div className="flex gap-2 items-center">
                  <input type="range" min={5} max={120} step={5} value={sleepMinutes}
                    onChange={(e) => setSleepMinutes(parseInt(e.target.value))}
                    className="flex-1 accent-violet-500" />
                  <span className="text-sm text-white/60 w-16">{sleepMinutes} min</span>
                  <button onClick={startSleep}
                    className="px-3 py-1.5 bg-violet-600 rounded-xl text-xs font-medium">
                    {sleepTimer ? "Reset" : "Start"}
                  </button>
                </div>
              </div>

              <div className="mt-6">
                <p className="text-xs text-white/50 uppercase tracking-widest mb-3">🎛 Equalizer Preset</p>
                <div className="flex gap-2 flex-wrap">
                  {Object.keys(EQ_PRESETS).map((p) => (
                    <button key={p} onClick={() => setEqPreset(p)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${eqPreset === p ? "bg-violet-500" : "bg-white/10 hover:bg-white/20"}`}>
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* QUEUE */}
          {screen === "queue" && (
            <div className="p-5">
              <div className="flex items-center gap-3 mb-5">
                <button onClick={() => setScreen("player")} className="text-white/60 text-2xl">‹</button>
                <h2 className="text-xl font-bold">☰ Up Next</h2>
              </div>
              {queue.map((s, i) => (
                <div key={s.id + i}
                  className={`flex items-center gap-3 p-3 mb-2 rounded-xl cursor-pointer transition-all ${i === queueIdx ? "bg-violet-500/20 border border-violet-500/30" : "bg-white/5 hover:bg-white/10"}`}
                  onClick={() => { setQueueIdx(i); setIsPlaying(true); setTimeout(() => audioRef.current?.play().catch(() => {}), 100); }}>
                  <img src={s.cover} alt="" className="w-10 h-10 rounded-lg object-cover" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{s.title}</p>
                    <p className="text-xs text-white/40 truncate">{s.artist}</p>
                  </div>
                  {i === queueIdx && isPlaying && <div className="w-2 h-2 rounded-full bg-violet-400 animate-pulse" />}
                </div>
              ))}
            </div>
          )}

          {/* LYRICS */}
          {screen === "lyrics" && (
            <div className="p-5">
              <div className="flex items-center gap-3 mb-5">
                <button onClick={() => setScreen("player")} className="text-white/60 text-2xl">‹</button>
                <div>
                  <h2 className="text-lg font-bold">{currentSong?.title}</h2>
                  <p className="text-xs text-white/40">{currentSong?.artist}</p>
                </div>
              </div>
              <div className="bg-white/5 rounded-2xl p-5 border border-white/10">
                <pre className="whitespace-pre-wrap text-sm text-white/80 leading-7 font-light">{lyrics}</pre>
              </div>
            </div>
          )}

          {/* EQUALIZER */}
          {screen === "equalizer" && (
            <div className="p-5">
              <div className="flex items-center gap-3 mb-5">
                <button onClick={() => setScreen("player")} className="text-white/60 text-2xl">‹</button>
                <h2 className="text-xl font-bold">🎛 Equalizer</h2>
              </div>
              <div className="flex gap-2 flex-wrap mb-6">
                {Object.keys(EQ_PRESETS).map((p) => (
                  <button key={p} onClick={() => setEqPreset(p)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${eqPreset === p ? "bg-gradient-to-r from-violet-500 to-pink-500" : "bg-white/10 hover:bg-white/20"}`}>
                    {p}
                  </button>
                ))}
              </div>
              <div className="flex items-end justify-around h-40 bg-white/5 rounded-2xl p-4 border border-white/10">
                {["60Hz", "250Hz", "1kHz", "4kHz", "16kHz"].map((label, i) => {
                  const val = EQ_PRESETS[eqPreset][i];
                  const h = 50 + val * 5;
                  return (
                    <div key={label} className="flex flex-col items-center gap-2">
                      <div className="w-8 rounded-t-lg transition-all duration-500" style={{
                        height: `${h}px`,
                        background: `linear-gradient(to top, #7c3aed, #ec4899)`
                      }} />
                      <span className="text-xs text-white/40">{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

        </div>

        {/* ══ MINI PLAYER ══════════════════════════════════════════════════════ */}
        {currentSong && screen !== "player" && (
          <div
            className="fixed bottom-16 left-0 right-0 max-w-md mx-auto px-3 z-20 cursor-pointer"
            onClick={() => setScreen("player")}>
            <div className="bg-slate-800/90 backdrop-blur-xl border border-white/10 rounded-2xl p-3 flex items-center gap-3 shadow-2xl">
              <img src={currentSong.cover} alt="" className="w-10 h-10 rounded-xl object-cover flex-none" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{currentSong.title}</p>
                <p className="text-xs text-white/40 truncate">{currentSong.artist}</p>
              </div>
              <button onClick={(e) => { e.stopPropagation(); togglePlay(); }}
                className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500 to-pink-500 flex items-center justify-center text-sm">
                {isPlaying ? "⏸" : "▶"}
              </button>
              <button onClick={(e) => { e.stopPropagation(); handleNext(); }}
                className="text-white/60 hover:text-white text-lg">⏭</button>
            </div>
            {/* Mini progress */}
            <div className="h-0.5 bg-white/10 mt-1 rounded-full mx-3">
              <div className="h-full bg-gradient-to-r from-violet-500 to-pink-500 rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        {/* ══ BOTTOM NAV ═══════════════════════════════════════════════════════ */}
        <nav className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-slate-900/80 backdrop-blur-xl border-t border-white/10 flex z-30">
          {[
            { id: "home", icon: "🏠", label: "Home" },
            { id: "search", icon: "🔍", label: "Search" },
            { id: "library", icon: "📚", label: "Library" },
            { id: "player", icon: "🎵", label: "Player" },
          ].map(({ id, icon, label }) => (
            <button key={id} onClick={() => setScreen(id)}
              className={`flex-1 py-3 flex flex-col items-center gap-0.5 transition-all ${screen === id ? "text-violet-400" : "text-white/30 hover:text-white/60"}`}>
              <span className="text-xl">{icon}</span>
              <span className="text-[10px] font-medium">{label}</span>
            </button>
          ))}
        </nav>

        {/* ══ ADD TO PLAYLIST MODAL ════════════════════════════════════════════ */}
        {showAddToPlaylist && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-end" onClick={() => setShowAddToPlaylist(false)}>
            <div className="w-full max-w-md mx-auto bg-slate-900 rounded-t-3xl p-5 border-t border-white/10"
              onClick={(e) => e.stopPropagation()}>
              <h3 className="font-bold text-lg mb-4">Add to Playlist</h3>
              {playlists.map((pl) => (
                <button key={pl.id}
                  onClick={() => addToPlaylist(pl.id, currentSong)}
                  className="w-full text-left p-3 hover:bg-white/10 rounded-xl transition-colors flex items-center gap-3 mb-1">
                  <span className="text-2xl">📋</span>
                  <div>
                    <p className="font-medium text-sm">{pl.name}</p>
                    <p className="text-xs text-white/40">{pl.songs.length} songs</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

      </div>

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        input[type=range] { -webkit-appearance: none; background: rgba(255,255,255,0.1); border-radius: 9999px; height: 4px; }
        input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: #7c3aed; cursor: pointer; }
      `}</style>
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────
function SongRow({ song, onPlay, onFav, faved, isPlaying }) {
  return (
    <div className={`flex items-center gap-3 p-2.5 mb-1 rounded-2xl cursor-pointer transition-all group ${isPlaying ? "bg-violet-500/15 border border-violet-500/20" : "hover:bg-white/5"}`}
      onClick={onPlay}>
      <div className="relative flex-none">
        <img src={song.cover} alt="" className="w-12 h-12 rounded-xl object-cover" />
        {isPlaying && <div className="absolute inset-0 bg-violet-500/30 rounded-xl flex items-center justify-center text-sm">▶</div>}
      </div>
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-medium truncate ${isPlaying ? "text-violet-300" : ""}`}>{song.title}</p>
        <p className="text-xs text-white/40 truncate">{song.artist}</p>
      </div>
      <button onClick={(e) => { e.stopPropagation(); onFav(); }}
        className={`text-lg opacity-0 group-hover:opacity-100 transition-all ${faved ? "opacity-100 text-pink-400" : "text-white/30"}`}>
        {faved ? "♥" : "♡"}
      </button>
    </div>
  );
}

function AlbumCard({ song, onClick }) {
  return (
    <div className="flex-none w-28 cursor-pointer" onClick={onClick}>
      <img src={song.cover} alt="" className="w-28 h-28 rounded-2xl object-cover mb-2 hover:scale-105 transition-transform shadow-lg" />
      <p className="text-xs font-medium truncate">{song.title}</p>
      <p className="text-xs text-white/40 truncate">{song.artist}</p>
    </div>
  );
}

function SettingRow({ label, value, onToggle }) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-white/5">
      <span className="text-sm">{label}</span>
      <button onClick={onToggle}
        className={`w-11 h-6 rounded-full transition-all duration-300 relative ${value ? "bg-violet-500" : "bg-white/20"}`}>
        <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all duration-300 ${value ? "left-5.5" : "left-0.5"}`}
          style={{ left: value ? "22px" : "2px" }} />
      </button>
    </div>
  );
}
