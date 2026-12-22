# Slim image for app.py only: mediapipe and YOLO from req.txt are not used by it,
# and dlib-bin is a prebuilt dlib so nothing has to compile on a small free-tier builder.
FROM python:3.11-slim

RUN useradd -m -u 1000 user
WORKDIR /home/user/app

RUN pip install --no-cache-dir \
        flask==3.0.3 flask-cors==4.0.1 numpy==1.26.4 scikit-learn==1.5.2 \
        opencv-python-headless==4.10.0.84 pillow==10.4.0 pymongo==4.8.0 \
        dlib-bin face_recognition_models \
    && pip install --no-cache-dir --no-deps face-recognition==1.3.0

COPY --chown=user app.py .
# app.py writes the trained KNN model into ./models at runtime
RUN mkdir models && chown user models
USER user

ENV PORT=7860
EXPOSE 7860
CMD ["python", "app.py"]
