# Stage 2 — application image.
# Build context is the repo root, so every path below is repo-relative:
#   docker build -t pharmacy-stock-tracker:stage2 -f stage2-containers/Dockerfile .
# docker-compose.yml uses the same context and Dockerfile.
FROM node:22-alpine
WORKDIR /app
COPY app/package.json app/package-lock.json ./
RUN npm ci --omit=dev
COPY app/ ./
EXPOSE 3000
CMD ["npm", "start"]
