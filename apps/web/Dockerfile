FROM node:22-alpine AS build

WORKDIR /app

ARG VITE_API_URL
ARG PLAN_INITIAL_MONTHLY
ARG PLAN_INITIAL_ANNUAL
ARG PLAN_PROFESSIONAL_MONTHLY
ARG PLAN_PROFESSIONAL_ANNUAL
ARG PLAN_MULTI_BRANCH_MONTHLY
ARG PLAN_MULTI_BRANCH_ANNUAL
ARG VITE_META_PIXEL_ID
ARG VITE_APP_SHA

ENV VITE_META_PIXEL_ID=$VITE_META_PIXEL_ID
ENV VITE_APP_SHA=$VITE_APP_SHA
ENV VITE_API_URL=$VITE_API_URL
ENV PLAN_INITIAL_MONTHLY=$PLAN_INITIAL_MONTHLY
ENV PLAN_INITIAL_ANNUAL=$PLAN_INITIAL_ANNUAL
ENV PLAN_PROFESSIONAL_MONTHLY=$PLAN_PROFESSIONAL_MONTHLY
ENV PLAN_PROFESSIONAL_ANNUAL=$PLAN_PROFESSIONAL_ANNUAL
ENV PLAN_MULTI_BRANCH_MONTHLY=$PLAN_MULTI_BRANCH_MONTHLY
ENV PLAN_MULTI_BRANCH_ANNUAL=$PLAN_MULTI_BRANCH_ANNUAL

COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/landing/package.json apps/landing/package.json
COPY apps/mobile/package.json apps/mobile/package.json
COPY packages/api-client/package.json packages/api-client/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/ui-foundation/package.json packages/ui-foundation/package.json

RUN npm ci

COPY packages/shared packages/shared
COPY packages/api-client packages/api-client
COPY apps/web apps/web

RUN npm run build -w @barberos/shared
RUN npm run build -w @barberos/api-client
RUN npm run build -w @barberos/web

# Version endpoint estático para pinning de SHA (G2): /version.json servido por nginx.
RUN node -e "require('fs').writeFileSync('apps/web/dist/version.json', JSON.stringify({ sha: process.env.VITE_APP_SHA || null }))"

FROM nginx:1.27-alpine

COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80
