import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "YouTube Downloader",
  description: "Download YouTube videos and audio",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body>
        <div className="bg-gradient" />
        <main className="relative z-10">{children}</main>
      </body>
    </html>
  );
}
