# Stage 2: container image for the pharmacy web app
FROM node:22-alpine

WORKDIR /app

# Install dependencies first (this layer is cached when only the code changes)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy the application code
COPY server.js dataset.js ./
COPY public ./public
# the real product list (Kaggle dataset), imported into PostgreSQL on first start
COPY data ./data

# Do not run as root inside the container
USER node

EXPOSE 3000
CMD ["node", "server.js"]
