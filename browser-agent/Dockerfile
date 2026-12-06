# The official Playwright image already contains Chromium and all of its
# system libraries, which makes the build fast and reliable.
FROM mcr.microsoft.com/playwright:v1.56.0-noble

ENV NODE_ENV=production \
    HEADLESS=true \
    PORT=8080

WORKDIR /app

# Copy manifests first so dependency layers are cached separately.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server.js ./
COPY src ./src
COPY public ./public

EXPOSE 8080

CMD ["node", "server.js"]
