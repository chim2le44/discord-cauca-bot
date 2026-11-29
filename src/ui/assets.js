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
  IDLE_PNG: 'kafka_idle.png',
  HUNT_PREP_GIF: 'kafka_hunt_prep.gif',
  HUNT_ENCOUNTER_GIF: 'kafka_hunt_encounter.gif',
  HUNT_CATCH_GIF: 'kafka_hunt_catch.gif',
  HUNT_RARE_GIF: 'kafka_hunt_rare.gif',
  HUNT_ESCAPE_GIF: 'kafka_hunt_escape.gif'
};

export const PET_ASSET_NAMES = {
  pet_turtle_moss: 'pet_turtle_moss.png',
  pet_crab_ember: 'pet_crab_ember.png',
  pet_eel_spark: 'pet_eel_spark.png',
  pet_croc_mud: 'pet_croc_mud.png',
  pet_fox_river: 'pet_fox_river.png',
  pet_catfish_storm: 'pet_catfish_storm.png',
  pet_dolphin_tide: 'pet_dolphin_tide.png',
  pet_mantis_flame: 'pet_mantis_flame.png',
  pet_octopus_shade: 'pet_octopus_shade.png',
  pet_seahorse_volt: 'pet_seahorse_volt.png',
  pet_phoenix_coral: 'pet_phoenix_coral.png',
  pet_unicorn_sea: 'pet_unicorn_sea.png',
  pet_eel_abyss: 'pet_eel_abyss.png',
  pet_kraken_abyss: 'pet_kraken_abyss.png',
  pet_dragon_tide: 'pet_dragon_tide.png'
};

export function getPetAssetName(speciesId) {
  return PET_ASSET_NAMES[speciesId] || ASSET_NAMES.IDLE_PNG;
}

export function getHuntResultGifName(outcome) {
  if (!outcome?.caught) return ASSET_NAMES.HUNT_ESCAPE_GIF;
  const rarity = outcome.species?.rarity ?? outcome.pet?.rarity;
  if (rarity === 'legendary' || rarity === 'mythic') {
    return ASSET_NAMES.HUNT_RARE_GIF;
  }
  return ASSET_NAMES.HUNT_CATCH_GIF;
}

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

export function getUniqueAssetFiles(...args) {
  let names = args;
  let envObj = process.env;
  if (Array.isArray(args[0])) {
    names = args[0];
    if (args[1] && typeof args[1] === 'object') envObj = args[1];
  } else if (args.length > 0 && args[args.length - 1] && typeof args[args.length - 1] === 'object') {
    envObj = args[args.length - 1];
    names = args.slice(0, -1);
  }
  if (getAssetBaseUrl(envObj)) return [];
  const seen = new Set();
  const files = [];
  for (const name of names) {
    if (!name || seen.has(name)) continue;
    seen.add(name);
    files.push(createAssetAttachment(name).attachment);
  }
  return files;
}
