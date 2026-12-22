# Hugging Face Spaces (Docker). face-recognition builds dlib, so it needs cmake + a compiler.
FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential cmake libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1000 user
WORKDIR /home/user/app

COPY req.txt .
RUN pip install --no-cache-dir -r req.txt

COPY --chown=user . .
USER user

ENV PORT=7860
EXPOSE 7860
CMD ["python", "app.py"]
