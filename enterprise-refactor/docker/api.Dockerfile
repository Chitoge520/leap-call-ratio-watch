FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/market-core/package.json packages/market-core/package.json
COPY packages/ai-core/package.json packages/ai-core/package.json
RUN npm install

FROM deps AS build
COPY . .
RUN npm run build -w packages/shared
RUN npm run build -w packages/market-core
RUN npm run build -w packages/ai-core
RUN npm run build -w apps/api

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/packages ./packages
EXPOSE 4174
CMD ["node", "apps/api/dist/main.js"]
