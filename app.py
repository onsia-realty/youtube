"""
YouTube 다운로더 - 완전한 버전
실행 방법:
1. pip install flask flask-cors yt-dlp
2. python app.py
3. 브라우저에서 http://localhost:5000 접속
"""

from flask import Flask, render_template_string, request, jsonify, send_file
from flask_cors import CORS
import yt_dlp
import os
import sys
import uuid
import json
import subprocess
import webbrowser
import threading
from datetime import datetime

app = Flask(__name__)
CORS(app)

# 다운로드 폴더 = 사용자 다운로드 폴더
DOWNLOAD_FOLDER = os.path.join(os.path.expanduser('~'), 'Downloads', 'YouTube')
os.makedirs(DOWNLOAD_FOLDER, exist_ok=True)

# ffmpeg 경로 자동 감지
def find_ffmpeg():
    """ffmpeg 경로를 자동으로 찾습니다"""
    # 1. 시스템 PATH에서 찾기
    try:
        result = subprocess.run(['ffmpeg', '-version'], capture_output=True, text=True)
        if result.returncode == 0:
            return None  # PATH에 있으면 별도 경로 불필요
    except FileNotFoundError:
        pass
    # 2. ffdl (ffmpeg-downloader)에서 찾기
    ffdl_path = os.path.join(os.path.expanduser('~'), 'AppData', 'Local', 'ffmpegio', 'ffmpeg-downloader', 'ffmpeg', 'bin')
    if os.path.exists(os.path.join(ffdl_path, 'ffmpeg.exe')):
        return ffdl_path
    # 3. imageio-ffmpeg에서 찾기 (ffprobe 없을 수 있음)
    try:
        import imageio_ffmpeg
        ffmpeg_path = imageio_ffmpeg.get_ffmpeg_exe()
        if os.path.exists(ffmpeg_path):
            return os.path.dirname(ffmpeg_path)
    except ImportError:
        pass
    # 4. ffmpeg-static (node_modules)에서 찾기
    node_ffmpeg = os.path.join(os.path.dirname(__file__), 'node_modules', 'ffmpeg-static', 'ffmpeg.exe')
    if os.path.exists(node_ffmpeg):
        return os.path.dirname(node_ffmpeg)
    return None

FFMPEG_DIR = find_ffmpeg()
print(f"[ffmpeg] 경로: {FFMPEG_DIR or 'system PATH'}")

# deno 경로를 PATH에 추가 (yt-dlp YouTube JS 챌린지 해결용)
def setup_deno_path():
    """deno를 PATH에 추가합니다 (yt-dlp가 YouTube 영상 접근에 필요)"""
    import glob
    deno_locations = [
        os.path.join(os.path.expanduser('~'), '.deno', 'bin'),
        os.path.join(os.path.expanduser('~'), 'AppData', 'Local', 'Programs', 'deno'),
    ]
    # winget으로 설치된 deno 찾기
    winget_base = os.path.join(os.path.expanduser('~'), 'AppData', 'Local', 'Microsoft', 'WinGet', 'Packages')
    deno_dirs = glob.glob(os.path.join(winget_base, 'DenoLand.Deno*'))
    deno_locations.extend(deno_dirs)

    for loc in deno_locations:
        deno_exe = os.path.join(loc, 'deno.exe')
        if os.path.exists(deno_exe):
            if loc not in os.environ.get('PATH', ''):
                os.environ['PATH'] = loc + os.pathsep + os.environ.get('PATH', '')
            print(f"[deno] 경로: {loc}")
            return True
    print("[deno] 미설치 - 일부 영상이 작동하지 않을 수 있습니다")
    return False

setup_deno_path()

# HTML 템플릿
HTML_TEMPLATE = """
<!DOCTYPE html>
<html lang="ko">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>YouTube Downloader</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <style>
        @keyframes spin {
            to { transform: rotate(360deg); }
        }
        .animate-spin {
            animation: spin 1s linear infinite;
        }
    </style>
</head>
<body class="min-h-screen bg-gradient-to-br from-red-50 via-white to-blue-50">
    <div class="container mx-auto px-4 py-12 max-w-4xl">
        <!-- 헤더 -->
        <div class="text-center mb-12">
            <h1 class="text-4xl font-bold text-gray-800 mb-4">
                🎬 YouTube Downloader
            </h1>
            <p class="text-gray-600">유튜브 영상을 빠르고 안전하게 다운로드하세요</p>
        </div>

        <!-- 메인 카드 -->
        <div class="bg-white rounded-2xl shadow-xl p-8 mb-6">
            <!-- URL 입력 -->
            <div class="mb-6">
                <label class="block text-sm font-medium text-gray-700 mb-2">
                    유튜브 URL
                </label>
                <input
                    type="text"
                    id="urlInput"
                    placeholder="https://www.youtube.com/watch?v=..."
                    class="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent outline-none"
                />
            </div>

            <!-- 포맷 및 화질 선택 -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-2">포맷</label>
                    <select id="formatSelect" class="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500">
                        <option value="mp4">MP4 (비디오)</option>
                        <option value="mp3">MP3 (오디오)</option>
                    </select>
                </div>
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-2">화질/음질</label>
                    <select id="qualitySelect" class="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500">
                        <option value="360">360p</option>
                        <option value="480">480p</option>
                        <option value="720" selected>720p HD</option>
                        <option value="1080">1080p Full HD</option>
                    </select>
                </div>
            </div>

            <!-- 다운로드 버튼 -->
            <button
                id="downloadBtn"
                onclick="startDownload()"
                class="w-full bg-gradient-to-r from-red-600 to-red-500 text-white py-4 rounded-lg font-semibold text-lg hover:from-red-700 hover:to-red-600 transition"
            >
                ⬇️ 다운로드
            </button>

            <!-- 상태 메시지 -->
            <div id="statusDiv" class="mt-4 hidden"></div>
        </div>

        <!-- 안내사항 -->
        <div class="bg-blue-50 border border-blue-200 rounded-lg p-6 text-sm text-gray-700">
            <h3 class="font-semibold text-blue-900 mb-2">⚠️ 사용 안내</h3>
            <ul class="space-y-1 ml-4">
                <li>• 저작권이 있는 콘텐츠는 개인 용도로만 사용하세요</li>
                <li>• 다운로드된 파일은 downloads 폴더에 저장됩니다</li>
                <li>• 이 도구는 교육 목적으로 제작되었습니다</li>
            </ul>
        </div>
    </div>

    <script>
        const formatSelect = document.getElementById('formatSelect');
        const qualitySelect = document.getElementById('qualitySelect');

        // 포맷 변경시 화질 옵션 업데이트
        formatSelect.addEventListener('change', function() {
            const isMP3 = this.value === 'mp3';
            qualitySelect.innerHTML = isMP3 ? `
                <option value="128">128kbps</option>
                <option value="192">192kbps</option>
                <option value="256">256kbps</option>
                <option value="320">320kbps</option>
            ` : `
                <option value="360">360p</option>
                <option value="480">480p</option>
                <option value="720">720p HD</option>
                <option value="1080">1080p Full HD</option>
            `;
        });

        async function startDownload() {
            const url = document.getElementById('urlInput').value.trim();
            const format = document.getElementById('formatSelect').value;
            const quality = document.getElementById('qualitySelect').value;
            const statusDiv = document.getElementById('statusDiv');
            const downloadBtn = document.getElementById('downloadBtn');

            if (!url) {
                showStatus('error', '❌ URL을 입력해주세요');
                return;
            }

            // 버튼 비활성화
            downloadBtn.disabled = true;
            downloadBtn.innerHTML = '<span class="animate-spin inline-block">⏳</span> 다운로드 중...';

            try {
                showStatus('loading', '🔄 다운로드 준비 중...');

                const response = await fetch('/api/download', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url, format, quality })
                });

                if (!response.ok) {
                    const error = await response.json();
                    throw new Error(error.error || '다운로드 실패');
                }

                // Blob으로 파일 받기
                const blob = await response.blob();
                const contentDisposition = response.headers.get('Content-Disposition');
                const filenameMatch = contentDisposition && contentDisposition.match(/filename="(.+)"/);
                const filename = filenameMatch ? filenameMatch[1] : `video.${format}`;

                // 파일 다운로드
                const downloadUrl = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = downloadUrl;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                window.URL.revokeObjectURL(downloadUrl);
                document.body.removeChild(a);

                showStatus('success', '✅ 다운로드 완료!');
            } catch (error) {
                showStatus('error', `❌ 오류: ${error.message}`);
            } finally {
                downloadBtn.disabled = false;
                downloadBtn.innerHTML = '⬇️ 다운로드';
            }
        }

        function showStatus(type, message) {
            const statusDiv = document.getElementById('statusDiv');
            statusDiv.className = 'mt-4 p-4 rounded-lg ';
            
            if (type === 'error') {
                statusDiv.className += 'bg-red-50 border border-red-200 text-red-700';
            } else if (type === 'success') {
                statusDiv.className += 'bg-green-50 border border-green-200 text-green-700';
            } else {
                statusDiv.className += 'bg-blue-50 border border-blue-200 text-blue-700';
            }
            
            statusDiv.textContent = message;
            statusDiv.classList.remove('hidden');
        }
    </script>
</body>
</html>
"""

@app.route('/')
def index():
    return render_template_string(HTML_TEMPLATE)

@app.route('/api/download', methods=['POST'])
def download_video():
    try:
        data = request.json
        url = data['url']
        format_type = data['format']
        quality = data['quality']

        # 고유 파일명 생성
        unique_id = str(uuid.uuid4())[:8]
        
        # yt-dlp 옵션 설정
        ydl_opts = {
            'format': 'bestaudio/best' if format_type == 'mp3' else f'bestvideo[height<={quality}]+bestaudio/best[height<={quality}]',
            'outtmpl': os.path.join(DOWNLOAD_FOLDER, f'%(title)s_{unique_id}.%(ext)s'),
            'quiet': False,
            'no_warnings': False,
            'merge_output_format': 'mp4',
            'remote_components': ['ejs:github'],
        }

        if FFMPEG_DIR:
            ydl_opts['ffmpeg_location'] = FFMPEG_DIR

        if format_type == 'mp3':
            ydl_opts['postprocessors'] = [{
                'key': 'FFmpegExtractAudio',
                'preferredcodec': 'mp3',
                'preferredquality': quality,
            }]

        # 다운로드 실행
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            filename = ydl.prepare_filename(info)
            
            # MP3 변환시 확장자 변경
            if format_type == 'mp3':
                base = os.path.splitext(filename)[0]
                filename = base + '.mp3'

        # 파일이 존재하는지 확인
        if not os.path.exists(filename):
            return jsonify({'error': '파일 다운로드 실패'}), 500

        # 파일 전송 후 삭제
        response = send_file(
            filename,
            as_attachment=True,
            download_name=os.path.basename(filename)
        )
        
        # 파일 전송 후 자동 삭제
        @response.call_on_close
        def cleanup():
            try:
                if os.path.exists(filename):
                    os.remove(filename)
            except:
                pass
        
        return response

    except Exception as e:
        print(f"에러 발생: {str(e)}")
        return jsonify({'error': str(e)}), 400

if __name__ == '__main__':
    port = 5000
    print("=" * 50)
    print("  YouTube Downloader 서버 시작!")
    print(f"  http://localhost:{port}")
    print(f"  다운로드 폴더: {DOWNLOAD_FOLDER}")
    print("  종료하려면 이 창을 닫으세요")
    print("=" * 50)

    # 1초 후 브라우저 자동 열기
    def open_browser():
        import time
        time.sleep(1)
        webbrowser.open(f'http://localhost:{port}')

    threading.Thread(target=open_browser, daemon=True).start()
    app.run(debug=False, port=port, host='127.0.0.1')
