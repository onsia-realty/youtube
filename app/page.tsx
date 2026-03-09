"use client";

import { useState, FormEvent } from "react";

interface VideoInfo {
  title: string;
  thumbnail: string;
  duration: number;
  uploader: string;
  view_count: number;
  videoFormats: { id: string; label: string; ext: string }[];
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatViews(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M views`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K views`;
  return `${n} views`;
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [info, setInfo] = useState<VideoInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [format, setFormat] = useState<"mp4" | "mp3">("mp4");
  const [quality, setQuality] = useState("best");

  async function fetchInfo(e: FormEvent) {
    e.preventDefault();
    if (!url.trim()) return;

    setError("");
    setInfo(null);
    setLoading(true);

    try {
      const res = await fetch("/api/info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setInfo(data);
      setQuality("best");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "오류가 발생했습니다");
    } finally {
      setLoading(false);
    }
  }

  async function handleDownload() {
    if (!info) return;

    setDownloading(true);
    setProgress(0);
    setError("");

    // Simulate progress since yt-dlp doesn't stream progress easily via HTTP
    const progressInterval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 90) return prev;
        return prev + Math.random() * 8;
      });
    }, 500);

    try {
      const res = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url.trim(),
          format,
          quality: format === "mp4" ? quality : undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error);
      }

      setProgress(95);

      // Download the file
      const blob = await res.blob();
      setProgress(100);

      const ext = format === "mp3" ? "mp3" : "mp4";
      const filename = `${info.title.replace(/[<>:"/\\|?*]/g, "_")}.${ext}`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "다운로드에 실패했습니다");
    } finally {
      clearInterval(progressInterval);
      setDownloading(false);
      setProgress(0);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-xl space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-bold tracking-tight">
            <span className="text-[var(--accent)]">YouTube</span> Downloader
          </h1>
          <p className="text-[var(--text-secondary)] text-sm">
            영상 또는 오디오를 다운로드하세요
          </p>
        </div>

        {/* URL Input */}
        <form onSubmit={fetchInfo} className="glass p-5 space-y-4">
          <div className="flex gap-3">
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="YouTube URL을 입력하세요"
              className="input-glass flex-1"
              disabled={loading}
            />
            <button
              type="submit"
              disabled={loading || !url.trim()}
              className="btn-glow flex items-center gap-2 whitespace-nowrap"
            >
              {loading ? <span className="spinner" /> : null}
              {loading ? "분석 중..." : "검색"}
            </button>
          </div>
        </form>

        {/* Error */}
        {error && (
          <div className="glass p-4 border-[var(--danger)]! text-[var(--danger)] text-sm">
            {error}
          </div>
        )}

        {/* Video Info */}
        {info && (
          <div className="glass p-5 space-y-4">
            {/* Thumbnail */}
            <div className="thumbnail-container">
              <img src={info.thumbnail} alt={info.title} />
              <div className="absolute bottom-2 right-2 bg-black/80 text-white text-xs px-2 py-1 rounded">
                {formatDuration(info.duration)}
              </div>
            </div>

            {/* Title & Meta */}
            <div className="space-y-1">
              <h2 className="font-semibold text-lg leading-snug">
                {info.title}
              </h2>
              <p className="text-[var(--text-secondary)] text-sm">
                {info.uploader} · {formatViews(info.view_count)}
              </p>
            </div>

            {/* Format Selection */}
            <div className="space-y-3">
              <p className="text-sm text-[var(--text-secondary)]">포맷</p>
              <div className="flex gap-2">
                <button
                  onClick={() => setFormat("mp4")}
                  className={`format-option flex-1 ${format === "mp4" ? "active" : ""}`}
                >
                  MP4 (영상)
                </button>
                <button
                  onClick={() => setFormat("mp3")}
                  className={`format-option flex-1 ${format === "mp3" ? "active" : ""}`}
                >
                  MP3 (오디오)
                </button>
              </div>
            </div>

            {/* Quality Selection (MP4 only) */}
            {format === "mp4" && info.videoFormats.length > 0 && (
              <div className="space-y-3">
                <p className="text-sm text-[var(--text-secondary)]">화질</p>
                <div className="flex flex-wrap gap-2">
                  {info.videoFormats.map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setQuality(f.label === "최고 화질" ? "best" : f.label.replace("p", ""))}
                      className={`format-option ${
                        (f.label === "최고 화질" && quality === "best") ||
                        quality === f.label.replace("p", "")
                          ? "active"
                          : ""
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Download Button */}
            <button
              onClick={handleDownload}
              disabled={downloading}
              className="btn-glow w-full flex items-center justify-center gap-2 text-lg py-3"
            >
              {downloading ? (
                <>
                  <span className="spinner" />
                  다운로드 중...
                </>
              ) : (
                <>
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                  다운로드
                </>
              )}
            </button>

            {/* Progress Bar */}
            {downloading && (
              <div className="space-y-1">
                <div className="progress-bar">
                  <div
                    className="progress-fill"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-xs text-[var(--text-secondary)] text-right">
                  {Math.round(progress)}%
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
