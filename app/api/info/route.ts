import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export async function POST(req: NextRequest) {
  try {
    const { url } = await req.json();

    if (!url || typeof url !== "string") {
      return NextResponse.json({ error: "URL이 필요합니다" }, { status: 400 });
    }

    // Validate YouTube URL
    const ytRegex =
      /^(https?:\/\/)?(www\.)?(youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)/;
    if (!ytRegex.test(url)) {
      return NextResponse.json(
        { error: "유효한 YouTube URL이 아닙니다" },
        { status: 400 }
      );
    }

    const { stdout } = await execFileAsync("yt-dlp", [
      "--dump-json",
      "--no-warnings",
      "--no-playlist",
      url,
    ]);

    const info = JSON.parse(stdout);

    // Extract available formats
    const videoFormats: { id: string; label: string; ext: string }[] = [];
    const seen = new Set<string>();

    for (const f of info.formats || []) {
      if (f.vcodec !== "none" && f.acodec !== "none" && f.height) {
        const key = `${f.height}p`;
        if (!seen.has(key)) {
          seen.add(key);
          videoFormats.push({
            id: f.format_id,
            label: key,
            ext: f.ext || "mp4",
          });
        }
      }
    }

    // Sort by resolution descending
    videoFormats.sort(
      (a, b) => parseInt(b.label) - parseInt(a.label)
    );

    // Add best merged option at top
    videoFormats.unshift({ id: "best", label: "최고 화질", ext: "mp4" });

    return NextResponse.json({
      title: info.title,
      thumbnail: info.thumbnail,
      duration: info.duration,
      uploader: info.uploader,
      view_count: info.view_count,
      videoFormats,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "영상 정보를 가져올 수 없습니다";
    console.error("Info error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
