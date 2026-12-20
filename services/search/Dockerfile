FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY search ./search
EXPOSE 5402
# SERVICE_TOKEN must be overridden outside local dev.
CMD ["uvicorn", "search.app:app", "--host", "0.0.0.0", "--port", "5402"]
