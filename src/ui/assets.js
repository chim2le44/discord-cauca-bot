import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AttachmentBuilder } from 'discord.js';

const ASSETS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets');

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

const ASSET_BUFFERS = new Map(
  Object.values(ASSET_NAMES).map((name) => [name, fs.readFileSync(getAssetPath(name))])
);

export function createAssetAttachment(name) {
  return {
    attachment: new AttachmentBuilder(ASSET_BUFFERS.get(name) || getAssetPath(name), { name }),
    url: `attachment://${name}`
  };
}
