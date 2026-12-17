FROM node:24-alpine
WORKDIR /app
COPY worker.mjs font.json ./
USER node
ENV WINC_HEARTBEAT=1
HEALTHCHECK --interval=5s --timeout=3s --retries=3 CMD ["node","-e","process.exit(Date.now()-Number(require('fs').readFileSync('/tmp/poll-ok','utf8')) < 660000 ? 0 : 1)"]
CMD ["node","worker.mjs"]
