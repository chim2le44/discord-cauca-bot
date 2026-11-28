FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY assets ./assets

RUN mkdir -p /app/data && chown -R node:node /app/data

USER node

VOLUME ["/app/data"]

CMD ["node", "src/index.js"]
