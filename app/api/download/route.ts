import { NextRequest } from "next/server";
import { spawn } from "child_process";
import { stat, unlink, readdir } from "fs/promises";
import { createReadStream } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { randomUUID } from "crypto";

// Resolve ffmpeg-static binary path at runtime
function getFfmpegDir(): string {
  try {
    const ffmpegPath = require("ffmpeg-static") as string;
    return require("path").dirname(ffmpegPath);
  } catch {
    // Fallback: resolve from project root
    return join(process.cwd(), "node_modules", "ffmpeg-static");
  }
}

export async function POST(req: NextRequest) {
  const { url, format, quality } = await req.json();

  if (!url || !format) {
    return new Response(JSON.stringify({ error: "URL과 포맷이 필요합니다" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const id = randomUUID();
  const ext = format === "mp3" ? "mp3" : "mp4";
  const outPath = join(tmpdir(), `yt-${id}.${ext}`);
  const ffmpegDir = getFfmpegDir();

  const args: string[] = [
    "--no-playlist",
    "--no-warnings",
    "--ffmpeg-location",
    ffmpegDir,
  ];

  if (format === "mp3") {
    args.push("-x", "--audio-format", "mp3", "--audio-quality", "0");
  } else {
    if (quality && quality !== "best") {
      args.push(
        "-f",
        `bestvideo[height<=${parseInt(quality)}]+bestaudio/best[height<=${parseInt(quality)}]`,
        "--merge-output-format",
        "mp4"
      );
    } else {
      args.push("-f", "bestvideo+bestaudio/best", "--merge-output-format", "mp4");
    }
  }

  args.push("-o", outPath, url);

  console.log("[download] yt-dlp args:", args.join(" "));
  console.log("[download] ffmpeg dir:", ffmpegDir);

  try {
    // Run yt-dlp and wait for completion
    await new Promise<void>((resolve, reject) => {
      const proc = spawn("yt-dlp", args);

      let output = "";
      proc.stdout.on("data", (chunk) => {
        output += chunk.toString();
        console.log("[yt-dlp]", chunk.toString().trim());
      });
      proc.stderr.on("data", (chunk) => {
        output += chunk.toString();
        console.error("[yt-dlp err]", chunk.toString().trim());
      });

      proc.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(output || `yt-dlp exited with code ${code}`));
      });

      proc.on("error", (err) => {
        reject(new Error(`Failed to spawn yt-dlp: ${err.message}`));
      });
    });

    // Check if output file exists
    const fileStat = await stat(outPath);
    const contentType = format === "mp3" ? "audio/mpeg" : "video/mp4";

    // Stream file back
    const stream = createReadStream(outPath);

    const readable = new ReadableStream({
      start(controller) {
        stream.on("data", (chunk) => controller.enqueue(chunk));
        stream.on("end", () => {
          controller.close();
          unlink(outPath).catch(() => {});
        });
        stream.on("error", (err) => {
          controller.error(err);
          unlink(outPath).catch(() => {});
        });
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": contentType,
        "Content-Length": fileStat.size.toString(),
        "Content-Disposition": `attachment; filename="download.${ext}"`,
      },
    });
  } catch (err: unknown) {
    unlink(outPath).catch(() => {});

    const message =
      err instanceof Error ? err.message : "다운로드에 실패했습니다";
    console.error("[download] Error:", message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
