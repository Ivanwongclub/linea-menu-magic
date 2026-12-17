FROM node:24-alpine
WORKDIR /app
COPY worker.mjs font.json ./
USER node
CMD ["node","worker.mjs"]
