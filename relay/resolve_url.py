"""Resolve o URL de audio definitivo de um video com yt-dlp.

A URL devolvida pela API interna do YouTube so serve o primeiro 1 MiB.
A URL do yt-dlp aceita range em qualquer offset, necessario para o Echo.
"""
import json
import os
import sys

yt_dlp_path = os.environ.get('YTDLP_PATH')
if yt_dlp_path:
    sys.path.insert(0, yt_dlp_path)
import yt_dlp  # noqa: E402

video_id = sys.argv[1]
options = {
    'quiet': True,
    'no_warnings': True,
    'skip_download': True,
    'format': 'bestaudio[ext=m4a]/bestaudio',
    'noplaylist': True,
}
with yt_dlp.YoutubeDL(options) as ydl:
    info = ydl.extract_info('https://www.youtube.com/watch?v=' + video_id, download=False)

print(json.dumps({
    'url': info.get('url'),
    'title': info.get('title') or 'Musica',
    'artist': info.get('uploader') or info.get('artist') or 'Desconhecido',
    'durationSeconds': info.get('duration'),
    'itag': info.get('format_id'),
}))
