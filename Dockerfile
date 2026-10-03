# Mbewu backend. Stores data in Postgres (see DATABASE_URL in .env.example), so there's
# no local data volume to manage and no native build step for this image.
FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY auth.js db.js quota.js server.js ./
COPY public ./public
COPY scripts ./scripts

USER node

# Heroku injects $PORT at runtime; server.js already reads it.
EXPOSE 3000

CMD ["node", "server.js"]
