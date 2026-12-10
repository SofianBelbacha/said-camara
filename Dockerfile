FROM node:22-alpine
ENV NODE_ENV=production DATA_DIR=/data TRUST_PROXY=1 PORT=8080
WORKDIR /app
COPY package.json server.js ./
COPY scripts ./scripts
COPY public ./public
RUN mkdir -p /data && chown -R node:node /data /app
USER node
EXPOSE 8080
CMD ["node", "server.js"]
