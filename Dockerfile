FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY backend ./backend
COPY frontend ./frontend
USER node
ENV CONTAINER_MODE=1 PORT=3000
CMD ["node","backend/start.mjs"]
