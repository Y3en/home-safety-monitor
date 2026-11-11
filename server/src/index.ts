import path from 'node:path';
import dotenv from 'dotenv';
import { createApp } from './app';
import { PROJECT_ROOT, loadConfig } from './config';
import { Store } from './db';

// โหลด .env จาก root ของโปรเจกต์ (บน Cloud ใช้ environment variables ของแพลตฟอร์มแทน)
dotenv.config({ path: path.join(PROJECT_ROOT, '.env'), quiet: true });

const config = loadConfig();
const store = new Store(config.databasePath, config.deviceId);
const { app } = createApp({ config, store });

function prune(): void {
  if (config.retentionDays <= 0) return;
  const removed = store.pruneReadingsBefore(Date.now() - config.retentionDays * 86_400_000);
  if (removed > 0) console.log(`[retention] ลบ reading เก่ากว่า ${config.retentionDays} วัน: ${removed} แถว`);
}
prune();
const pruneTimer = setInterval(prune, 60 * 60 * 1000);
pruneTimer.unref();

const server = app.listen(config.port, config.host, () => {
  console.log(`Home Safety Monitor พร้อมที่ http://${config.host}:${config.port}`);
  console.log(`  โหมดข้อมูล : ${config.dataMode}${config.dataMode === 'simulation' ? ' (ข้อมูลจำลอง)' : ''}`);
  console.log(`  ฐานข้อมูล  : ${config.databasePath}`);
  console.log(`  device_id  : ${config.deviceId}`);
});

function shutdown(signal: string): void {
  console.log(`[${signal}] กำลังปิด...`);
  server.close(() => {
    store.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
