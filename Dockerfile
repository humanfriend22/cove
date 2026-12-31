FROM ghcr.io/jdx/mise:2026.12.23-debian AS build
WORKDIR /app
ENV CI=true
COPY mise.toml mise.lock ./
RUN mise trust && mise install --locked
COPY . .
RUN mise exec -- pnpm install --frozen-lockfile
RUN mise run build:ui ::: build:server
RUN mise exec -- pnpm prune --prod

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production COVE_DATA_DIR=/data
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/build build
COPY --from=build /app/data/migrations data/migrations
COPY --from=build /app/themes themes
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
CMD ["node", "build/server/cli.js", "serve"]
