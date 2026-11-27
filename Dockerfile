FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY assets ./assets

VOLUME ["/app/data"]

CMD ["node", "src/index.js"]
