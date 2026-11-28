"""Extrai uma estacao do YouTube Mix a partir de um video semente.

Entrada: videoId [limite]. Saida: JSON com tracks id, titulo e artista.
Use YTDLP_PATH quando o yt-dlp nao estiver no PATH.
"""
import json
import os
import re
import sys

yt_dlp_path = os.environ.get('YTDLP_PATH')
if yt_dlp_path:
    sys.path.insert(0, yt_dlp_path)
import yt_dlp  # noqa: E402

video_id = sys.argv[1] if len(sys.argv) > 1 else ''
limit = int(sys.argv[2]) if len(sys.argv) > 2 else 50

if not re.fullmatch(r'[A-Za-z0-9_-]{11}', video_id):
    print(json.dumps({'error': 'videoId invalido'}))
    sys.exit(1)

url = 'https://www.youtube.com/watch?v=' + video_id + '&list=RD' + video_id
options = {
    'quiet': True,
    'no_warnings': True,
    'skip_download': True,
    'extract_flat': 'in_playlist',
    'playlistend': limit + 5,
    'ignoreerrors': True,
}

with yt_dlp.YoutubeDL(options) as ydl:
    info = ydl.extract_info(url, download=False)

tracks = []
seen = set()
for entry in (info or {}).get('entries') or []:
    if not entry:
        continue
    track_id = entry.get('id')
    if not track_id or track_id in seen:
        continue
    seen.add(track_id)
    artist = (entry.get('channel') or entry.get('uploader')
              or entry.get('artist') or 'Desconhecido')
    tracks.append({
        'id': track_id,
        'title': entry.get('title') or 'Musica',
        'artist': artist,
    })
    if len(tracks) >= limit:
        break

print(json.dumps({'tracks': tracks}))
