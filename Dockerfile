FROM node:24-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils && rm -rf /var/lib/apt/lists/*

FROM base AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm test

FROM base
WORKDIR /app
COPY --from=build /app/node_modules/nodemailer ./node_modules/nodemailer
COPY --from=build /app/build ./build
COPY --from=build /app/public ./public
ENV DATA_DIR=/data PORT=3086 NODE_ENV=production
USER node
CMD ["node","build/http.mjs"]
