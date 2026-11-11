# Home Safety Monitor - production image (Render หรือ host ที่รัน Docker)
# ใช้ node:22-bookworm-slim (glibc) เพราะ better-sqlite3 มี prebuilt binary ให้ linux-x64
# จึงติดตั้งด้วย --ignore-scripts ได้ ไม่ต้องมี compiler/python ใน image
# (npm จะพยายามรัน node-gyp rebuild เองเมื่อเห็น binding.gyp ซึ่งไม่จำเป็นเพราะมี prebuilds)

# ---------- build stage ----------
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --ignore-scripts
COPY server server
COPY client client
RUN npm run build

# ---------- runtime stage ----------
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
# ติดตั้งเฉพาะ dependency ที่ server ใช้จริง
RUN npm ci --omit=dev --ignore-scripts -w server --include-workspace-root=false \
    && npm cache clean --force
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/client/dist client/dist

# ฐานข้อมูลอยู่ใน volume ที่ mount ที่ /data (ตั้ง DATABASE_PATH=/data/live.db)
# รันเป็น root เพื่อให้เขียน volume ได้โดยไม่ต้องจัดการสิทธิ์ไฟล์
RUN mkdir -p /data
EXPOSE 8080
CMD ["node", "server/dist/index.js"]
