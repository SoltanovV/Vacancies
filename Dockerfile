FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm test

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/build ./build
COPY --from=build /app/public ./public
ENV DATA_DIR=/data PORT=3086 NODE_ENV=production
USER node
CMD ["node","build/http.mjs"]
