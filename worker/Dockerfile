FROM node:22-bookworm-slim AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci --legacy-peer-deps

COPY tsconfig.json ./
COPY src ./src
RUN npm run build
RUN npm prune --omit=dev --legacy-peer-deps

FROM node:22-bookworm-slim

# This value is supplied by the release image builder. The sentinel lets the
# worker distinguish a legacy image (no variable) from a newly built image
# whose release metadata was accidentally omitted.
ARG WORKER_BUILD_GIT_COMMIT=missing
LABEL org.opencontainers.image.revision=${WORKER_BUILD_GIT_COMMIT}

RUN apt-get update \
  && apt-get install -y ffmpeg libgomp1 ca-certificates fontconfig fonts-noto-cjk fonts-noto-color-emoji \
  && mkdir -p /usr/local/share/fonts/geist /usr/local/share/fonts/inter /usr/local/share/fonts/inter-tight /usr/local/share/fonts/arial /usr/local/share/fonts/avenir-next \
  && rm -rf /var/lib/apt/lists/*

COPY --from=build /app/node_modules/geist/dist/fonts/geist-sans/Geist-Regular.ttf /usr/local/share/fonts/geist/
COPY --from=build /app/node_modules/geist/dist/fonts/geist-sans/Geist-SemiBold.ttf /usr/local/share/fonts/geist/
COPY --from=build /app/node_modules/geist/dist/fonts/geist-sans/Geist-Bold.ttf /usr/local/share/fonts/geist/
COPY --from=build /app/node_modules/geist/dist/fonts/geist-sans/Geist-Black.ttf /usr/local/share/fonts/geist/
COPY --from=build /app/src/assets/fonts/InterTight-VariableFont_wght.ttf /usr/local/share/fonts/inter-tight/
COPY --from=build /app/src/assets/fonts/Inter-VariableFont_wght.ttf /usr/local/share/fonts/inter/
COPY --from=build /app/src/assets/fonts/61-ugc-inter.conf /etc/fonts/conf.d/61-ugc-inter.conf
COPY --from=build /app/src/assets/fonts/arial-bold.ttf /usr/local/share/fonts/arial/Arial-Bold.ttf
COPY --from=build /app/src/assets/fonts/arial-regular.ttf /usr/local/share/fonts/arial/Arial-Regular.ttf
COPY --from=build /app/src/assets/fonts/avenir-next-demi-bold.ttf /usr/local/share/fonts/avenir-next/Avenir-Next-Demi-Bold.ttf

RUN fc-cache -f \
  && fc-match -f '%{family}\n' 'Inter:style=Medium' | grep -Fx 'Inter Variable'

WORKDIR /app

ENV NODE_ENV=production
ENV WORKER_BUILD_GIT_COMMIT=${WORKER_BUILD_GIT_COMMIT}

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/assets ./assets
COPY package.json ./package.json

CMD ["node", "dist/index.js"]
