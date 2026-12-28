FROM node:24-bookworm-slim
WORKDIR /srv/blink
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && mkdir -p /data && chown node:node /data
COPY --chown=node:node public/ ./public/
COPY --chown=node:node server/ ./server/
ENV NODE_ENV=production DATA_DIR=/data PORT=4380
EXPOSE 4380
CMD ["node","server/container.js"]
