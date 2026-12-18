# Build the static site.
FROM docker.io/library/node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Serve it with nginx, which also stands in for the Vite proxy to Stratz.
FROM docker.io/nginxinc/nginx-unprivileged:stable-alpine
# Pass the real token when the container starts (-e STRATZ_TOKEN=...); it is not part of the
# image. Left empty, /api/stratz answers 404 and the app falls back to OpenDota.
ENV STRATZ_TOKEN="" \
    NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY docker/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
