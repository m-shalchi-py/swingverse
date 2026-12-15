# Only needed if the host asks for a Dockerfile. No npm install: the server has no dependencies.
# If the host cannot pull from Docker Hub, change BASE to a local mirror of node:22-alpine.
ARG BASE=node:22-alpine
FROM ${BASE}
WORKDIR /app
COPY package.json server.js swingverse-scene.cjs ./
COPY public ./public
COPY origami-online ./origami-online
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
CMD ["node", "server.js"]
