FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir flask requests imageio-ffmpeg curl-cffi && pip install --no-cache-dir -U yt-dlp
WORKDIR /app
COPY server.py /app/server.py
ENV HOST=0.0.0.0 PYTHONUNBUFFERED=1
CMD ["python", "server.py"]
