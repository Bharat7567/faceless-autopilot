# Faceless Video Automation — production image (Render free tier friendly).
FROM node:20-alpine

# System dependencies for the Python render pipeline (edge-tts + ffmpeg).
RUN apk add --no-cache python3 py3-pip ffmpeg \
    && python3 -m pip install --no-cache-dir --break-system-packages edge-tts requests

WORKDIR /app

# Install JS dependencies first for better layer caching.
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

# Copy the rest of the app (assets, source, etc.).
COPY . .

# Generate the Prisma client, sync the SQLite schema, and build the app.
ENV DATABASE_URL="file:./prisma/dev.db"
RUN npx prisma generate \
    && npx prisma db push --accept-data-loss \
    && npm run build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["npm", "start"]
