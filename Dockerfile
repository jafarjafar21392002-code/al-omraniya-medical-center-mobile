FROM node:24-bookworm-slim AS build
# Use a read-only, whitelisted context and one throwaway build layer.
RUN --mount=type=bind,target=/src set -eu; \
    mkdir -p /tmp/build /out/backend /out/web; \
    cp -R /src/backend /src/web /src/mobile /tmp/build/; \
    cd /tmp/build; \
    npm ci --prefix backend --no-fund --no-audit; \
    npm ci --prefix web --no-fund --no-audit; \
    npm --prefix backend run build; \
    npm --prefix web run build; \
    npm prune --prefix backend --omit=dev --no-audit --no-fund; \
    cp -R backend/node_modules backend/dist /out/backend/; \
    cp -R web/dist /out/web/; \
    cp -R /src/database /out/
FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000
COPY --from=build /out/ /app/
WORKDIR /app
USER node
EXPOSE 4000
HEALTHCHECK --interval=20s --timeout=6s --start-period=25s CMD ["node","-e","fetch('http://127.0.0.1:4000/api/v1/health').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","backend/dist/server.js"]
