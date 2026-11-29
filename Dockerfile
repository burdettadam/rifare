FROM node:24.14.1-bookworm AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY apps/commerce-backend/ apps/commerce-backend/
COPY packages/ packages/
RUN npm run install:dependencies
RUN NODE_ENV=production \
    RIFARE_COMMERCE_PROFILE=staging-medusa \
    RIFARE_WEB_ORIGIN=https://build.rifare.example \
    DATABASE_URL=postgresql://build:unused@127.0.0.1:5432/build \
    JWT_SECRET=disposable-build-placeholder-jwt-only \
    COOKIE_SECRET=disposable-build-placeholder-cookie-only \
    npm run build
WORKDIR /src/apps/commerce-backend/.medusa/server
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24.14.1-bookworm AS runtime
WORKDIR /srv/rifare/server
COPY --from=build /src/apps/commerce-backend/.medusa/server/ ./
RUN install -d -m 0700 -o node -g node /tmp/rifare-config \
    && install -d -m 0755 -o node -g node /srv/rifare/server/static
ENV NODE_ENV=production \
    RIFARE_COMMERCE_PROFILE=staging-medusa \
    XDG_CONFIG_HOME=/tmp/rifare-config \
    LOG_LEVEL=info
USER node
CMD ["node", "run.mjs", "start"]
