import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AttachmentBuilder } from 'discord.js';

const ASSETS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets');

export const DEFAULT_ASSET_BASE_URL = 'https://cdn.jsdelivr.net/gh/chim2le44/discord-cauca-bot@main/assets';

export const ASSET_NAMES = {
  IDLE_GIF: 'kafka_idle.gif',
  BITE_GIF: 'kafka_bite.gif',
  CATCH_GIF: 'kafka_catch.gif',
  RARE_GIF: 'kafka_rare.gif',
  IDLE_PNG: 'kafka_idle.png'
};

export function getAssetPath(name) {
  return path.join(ASSETS_DIR, name);
}

const ASSET_BUFFERS = new Map();

export function getAssetBaseUrl(envObj = process.env) {
  const raw = String(envObj?.ASSET_BASE_URL ?? '').trim();
  if (raw.toLowerCase() === 'local') return '';
  if (raw) return raw.replace(/\/+$/, '');
  return DEFAULT_ASSET_BASE_URL;
}

export function getAssetUrl(name, envObj = process.env) {
  const base = getAssetBaseUrl(envObj);
  return base ? `${base}/${name}` : `attachment://${name}`;
}

export function createAssetAttachment(name) {
  let buf = ASSET_BUFFERS.get(name);
  if (!buf) {
    buf = fs.readFileSync(getAssetPath(name));
    ASSET_BUFFERS.set(name, buf);
  }
  return {
    attachment: new AttachmentBuilder(buf, { name }),
    url: `attachment://${name}`
  };
}

export function getAssetFiles(name, envObj = process.env) {
  if (getAssetBaseUrl(envObj)) return [];
  return [createAssetAttachment(name).attachment];
}
