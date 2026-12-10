FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
RUN mkdir .data && chown node:node .data
USER node
ENV TASK_MAP_HOST=0.0.0.0 TASK_MAP_PORT=4181 TASK_MAP_DATA_PATH=/app/.data/access.sqlite
EXPOSE 4181
CMD ["node", "src/server.mjs"]
